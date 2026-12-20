import {
	FileSystemAdapter,
	Notice,
	normalizePath,
	Plugin,
	TFile,
	type ObsidianProtocolData,
	getFrontMatterInfo,
	parseYaml,
} from "obsidian";
import {
	applyUriLog,
	dateKey,
	dayPath,
	isDateKey,
	describeUriLog,
	normalizeSettings,
	parseUri,
	type DiarySettings,
	type Frontmatter,
	applyExtraProperties,
	derivedProperties,
	EVENT_OWNED_KEYS,
} from "./diary.ts";
import { basePath, overviewBase, syncMedicationClasses } from "./overview.ts";
import { DASHBOARD_VIEW, DashboardBlock, DashboardView } from "./dashboard.ts";
import { PreventiveModal } from "./preventive-modal.ts";
import { ExportModal } from "./export-modal.ts";
import { exportBase, exportCsv, exportDays, exportMarkdown, freeBase } from "./export.ts";
import { QuickLogModal } from "./quick-log.ts";
import { toRecord, type Diary } from "./stats.ts";
import { clockTime, readNotes, type DayNote } from "./notes.ts";
import { addBubble, DEFAULT_STYLE, PROFILE_PATH, SOURCE, styleFromProfile, type ActivityStyle } from "./activity.ts";
import { bubbleNotes, registrationText } from "./registration.ts";
import { migrateDay } from "./migrate.ts";
import {
	applyEventProperties,
	eventDate,
	eventFolderPath,
	eventHeader,
	eventPath,
	hasEventHeader,
	insertHeader,
	markPending,
	markProcessed,
} from "./events.ts";
import { describeChange, PREVENTIVE_FOLDER, REGIMEN_CATEGORY, REGIMEN_NAME, regimenFromEvent, regimenNote, regimenTitle, toChange, type RegimenChange } from "./preventive.ts";
import { DiarySettingTab } from "./settings.ts";
import { type ApiValue, type BubbleVaultApi, dayRequest, sendable, isWikiNote, usableApi, WIKI_TITLE } from "./bubblevault.ts";

export const URI_ACTION = "headache-diary";

/** The properties of a note's text; empty when it has none or they do not parse to an object. */
function frontmatterOf(content: string): Frontmatter {
	const info = getFrontMatterInfo(content);
	const parsed: unknown = info.exists ? parseYaml(info.frontmatter) : null;
	return parsed && typeof parsed === "object" ? { ...(parsed as Frontmatter) } : {};
}

export default class HeadacheDiary extends Plugin {
	settings: DiarySettings = normalizeSettings(undefined);

	async onload(): Promise<void> {
		this.settings = normalizeSettings(await this.loadData());
		await this.loadStyle();

		this.registerView(DASHBOARD_VIEW, (leaf) => new DashboardView(leaf, this));
		this.registerMarkdownCodeBlockProcessor("headache-diary", (source, el, ctx) => {
			ctx.addChild(new DashboardBlock(this, el, source));
		});
		this.addRibbonIcon("brain", "Open headache diary", () => void this.openDashboard());
		this.addCommand({
			id: "preventive-change",
			name: "Record a preventive medication change",
			callback: () => this.openPreventive(),
		});
		this.addCommand({
			id: "export-period",
			name: "Export diary for a period",
			callback: () => new ExportModal(this.app, this).open(),
		});
		this.addCommand({
			id: "open-dashboard",
			name: "Open dashboard",
			callback: () => void this.openDashboard(),
		});
		this.watchDiary();
		this.addCommand({
			id: "quick-log",
			name: "Log today",
			callback: () => this.openQuickLog(),
		});
		this.addCommand({
			id: "create-overview",
			name: "Open overview",
			callback: () => void this.openOverview(),
		});
		this.addCommand({
			id: "move-notes-to-activity",
			name: "Move day notes to the Activity format",
			callback: () => void this.reportMigration(),
		});
		this.addCommand({
			id: "move-days-to-events",
			name: "Move day notes into Bubble Vault events",
			callback: () => void this.reportMoveToEvents(),
		});
		this.addCommand({
			id: "update-medication-classes",
			name: "Update medication classes in all days",
			callback: () => void this.reportClassUpdate(),
		});
		this.registerObsidianProtocolHandler(
			URI_ACTION,
			(params) => void this.handleUri(params),
		);
		this.addSettingTab(new DiarySettingTab(this.app, this));
	}

	openPreventive(): void {
		new PreventiveModal(this.app, this).open();
	}

	/** Opens the dashboard, reusing an open one. */
	async openDashboard(): Promise<void> {
		const { workspace } = this.app;
		const leaf = workspace.getLeavesOfType(DASHBOARD_VIEW)[0] ?? workspace.getLeaf("tab");
		await leaf.setViewState({ type: DASHBOARD_VIEW, active: true });
		await workspace.revealLeaf(leaf);
	}

	/** Every day note in the diary folder, read from the metadata cache. */
	loadDiary(): Diary {
		const diary: Diary = new Map();
		for (const [date, file] of this.dayFiles()) {
			const fm: Frontmatter = { ...(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}) };
			diary.set(date, toRecord(date, fm, this.settings.medications, this.noteCount(file)));
		}
		return diary;
	}

	/**
	 * Writes the export of a period as two new files, a Markdown summary and a
	 * CSV, and opens the summary. Never overwrites: a taken name gets a number.
	 * Returns the path of the summary.
	 */
	async exportPeriod(start: string, end: string): Promise<string> {
		const notes = new Map<string, Frontmatter>();
		for (const [date, file] of this.dayFiles()) {
			if (date < start || date > end) continue;
			notes.set(date, { ...(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}) });
		}
		const days = exportDays(start, end, notes, this.settings.medications);
		const base = freeBase(normalizePath(exportBase(this.settings.folder, start, end)), (path) => this.app.vault.getAbstractFileByPath(path) !== null);
		const folder = base.slice(0, base.lastIndexOf("/"));
		await this.ensureFolder();
		if (folder && !this.app.vault.getAbstractFileByPath(folder)) {
			try {
				await this.app.vault.createFolder(folder);
			} catch (error) {
				// Created meanwhile (sync, another device) is fine; anything else is not.
				if (!this.app.vault.getAbstractFileByPath(folder)) throw error;
			}
		}
		const csvName = `${base.slice(base.lastIndexOf("/") + 1)}.csv`;
		await this.app.vault.create(`${base}.csv`, exportCsv(days));
		const summary = await this.app.vault.create(`${base}.md`, exportMarkdown(days, dateKey(new Date()), csvName, derivedProperties(this.settings.extraProperties)));
		await this.app.workspace.getLeaf("tab").openFile(summary);
		return summary.path;
	}

	/** Bubble Vault's plugin API when Bubble Vault is installed and enabled, else null. */
	bubbleVault(): BubbleVaultApi | null {
		// `app.plugins` is not in the typed API; Bubble Vault documents `getPlugin("bubble-vault").api`.
		const plugins = (this.app as unknown as { plugins?: { getPlugin?: (id: string) => unknown } }).plugins;
		return usableApi(plugins?.getPlugin?.("bubble-vault"));
	}

	/**
	 * The API to make day events with: Bubble Vault's, unless the event folder is
	 * empty while the diary folder already holds day events. Those users keep the
	 * plugin's own writer until they choose a dossier, so their days stay together.
	 */
	private eventApi(): BubbleVaultApi | null {
		const api = this.bubbleVault();
		if (!api || this.settings.eventFolder.trim()) return api;
		const folder = normalizePath(this.settings.folder);
		const legacy = this.app.vault
			.getMarkdownFiles()
			.some((f) => eventDate(folder, this.settings.eventName, f.path) !== null);
		return legacy ? null : api;
	}

	/** True when new days are Bubble Vault events: chosen, or automatic with Bubble Vault installed or a Bubble Vault profile in the vault. */
	usesEvents(): boolean {
		return (
			this.settings.layout === "events" ||
			(this.settings.layout === "auto" && (this.bubbleVault() !== null || this.style.profile))
		);
	}

	/** The folder that holds the day events. */
	eventFolder(): string {
		return normalizePath(this.settings.eventFolder || this.settings.folder);
	}

	/** True when `path` is a day event, in the event folder or (made before it was set) the diary folder. */
	isEvent(path: string): boolean {
		const date = this.dateOf(path);
		return date !== null && !(path.endsWith(`/${date}.md`) || path === `${date}.md`);
	}

	/** The date of a day note at `path`, plain or event, or null. */
	dateOf(path: string): string | null {
		const folder = normalizePath(this.settings.folder);
		const slash = path.lastIndexOf("/");
		const parent = slash === -1 ? "" : path.slice(0, slash);
		const name = path.slice(slash + 1).replace(/\.md$/, "");
		if (parent === (folder === "/" ? "" : folder) && path.endsWith(".md") && isDateKey(name)) return name;
		// Events made before the event folder was set stay in the diary folder.
		return (
			eventDate(this.eventFolder(), this.settings.eventName, path) ??
			(this.eventFolder() !== folder ? eventDate(folder, this.settings.eventName, path) : null)
		);
	}

	/** Every day note by date; when a day has both forms, the event wins. */
	dayFiles(): Map<string, TFile> {
		const days = new Map<string, TFile>();
		for (const file of this.app.vault.getMarkdownFiles()) {
			const date = this.dateOf(file.path);
			if (!date) continue;
			const known = days.get(date);
			if (!known || known.parent?.path === normalizePath(this.settings.folder)) days.set(date, file);
		}
		return days;
	}

	/**
	 * Notes of a day, counted from the metadata cache without reading the file:
	 * items of an old Notes list, plus bubbles with text beyond the summary line.
	 * A summary-only bubble spans four lines (title, summary, blank, footer).
	 */
	private noteCount(file: TFile): number {
		const cache = this.app.metadataCache.getFileCache(file);
		const headings = cache?.headings ?? [];
		const range = (name: string): [number, number] | null => {
			const index = headings.findIndex((h) => h.level === 2 && h.heading.trim() === name);
			if (index === -1) return null;
			const next = headings.slice(index + 1).find((h) => h.level <= 2);
			return [headings[index].position.start.line, next ? next.position.start.line : Number.POSITIVE_INFINITY];
		};
		const inside = (r: [number, number] | null, line: number) => r !== null && line > r[0] && line < r[1];
		const notes = range("Notes");
		const activity = range(this.style.heading);
		// Top-level items only (a negative parent), the same rule as readNotes().
		const items = (cache?.listItems ?? []).filter((item) => item.parent < 0 && inside(notes, item.position.start.line)).length;
		if (!activity) return items;
		const exact = this.bubbleCounts.get(file.path);
		if (exact && exact.mtime === file.stat.mtime) return items + exact.count;
		this.countBubbles();
		// Until the note is read: a bubble longer than a summary-only one holds a note.
		const bubbles = (cache?.sections ?? []).filter(
			(s) => s.type === "callout" && inside(activity, s.position.start.line) && s.position.end.line - s.position.start.line >= 5,
		).length;
		return items + bubbles;
	}

	/** Bubbles with a note per day note, read from the file; keyed by path and checked against mtime. */
	private bubbleCounts = new Map<string, { mtime: number; count: number }>();
	private counting: Promise<void> | null = null;

	/** Reads the day notes whose count is missing or stale, then redraws once if a count changed. */
	private countBubbles(): void {
		if (this.counting) return;
		this.counting = (async () => {
			let changed = false;
			for (const [date, file] of this.dayFiles()) {
				const known = this.bubbleCounts.get(file.path);
				if (known && known.mtime === file.stat.mtime) continue;
				try {
					// The mtime before the read: a change during the read is counted again later.
					const mtime = file.stat.mtime;
					const content = await this.app.vault.cachedRead(file);
					const count = bubbleNotes(this.style, content, date).filter((n) => n.text).length;
					this.bubbleCounts.set(file.path, { mtime, count });
					changed = true;
				} catch {
					// Unreadable now: the estimate stays until the next redraw.
				}
			}
			this.counting = null;
			if (changed) this.notifyDiary();
		})();
	}

	/** How bubbles look: the vault's Bubble Vault profile, or Bubble Vault's defaults. */
	style: ActivityStyle = DEFAULT_STYLE;

	private async loadStyle(): Promise<ActivityStyle> {
		let toml: string | null = null;
		try {
			if (await this.app.vault.adapter.exists(PROFILE_PATH)) toml = await this.app.vault.adapter.read(PROFILE_PATH);
		} catch (error) {
			console.error("Headache diary: could not read the Bubble Vault profile", error);
		}
		this.style = styleFromProfile(toml);
		return this.style;
	}

	/** The day's notes and registrations, oldest first: an old Notes list, then the Activity bubbles. */
	async readDayNotes(date: string): Promise<DayNote[]> {
		const file = this.dayFile(date);
		if (!file) return [];
		const content = await this.app.vault.cachedRead(file);
		return [...readNotes(content), ...bubbleNotes(this.style, content, date)];
	}

	/**
	 * Adds a registration to the day: one Activity bubble with the time, the
	 * day as it stands in the file (pain, medication, triggers) and the note.
	 * Other text stays as it is.
	 */
	addRegistration(date: string, note: string, source = SOURCE): Promise<void> {
		const run = this.writes.then(async () => {
			const style = await this.loadStyle();
			const file = this.dayFile(date) ?? (await this.createDay(date));
			const now = new Date();
			const api = this.bubbleVault();
			let added = false;
			if (api && eventDate(this.eventFolder(), this.settings.eventName, file.path) !== null) {
				try {
					const fm = frontmatterOf(await this.app.vault.read(file));
					await api.addBubble({ note: file.path, text: registrationText(fm, note), at: `${dateKey(now)}T${clockTime(now)}`, source });
					added = true;
				} catch (error) {
					// The entry is never lost: it is written the plugin's own way instead.
					console.error("Headache diary: Bubble Vault could not add the entry", error);
				}
			}
			if (!added) {
				await this.app.vault.process(file, (content) => {
					// The day as written in this very file, not a cache that may lag a tap just before.
					const fm = frontmatterOf(content);
					return addBubble(style, content, { date: dateKey(now), time: clockTime(now), text: registrationText(fm, note), source });
				});
			}
			// A typed note has to go into the dossier wiki: the day event is open again.
			if (note.trim() && this.isEvent(file.path))
				await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => markPending(fm));
		});
		this.writes = run.catch(() => undefined);
		return run;
	}

	/** Moves every day note to the Activity format; returns how many changed and which were left alone. */
	migrateAll(): Promise<{ changed: number; skipped: string[] }> {
		const run = this.writes.then(async () => {
			const style = await this.loadStyle();
			let changed = 0;
			const skipped: string[] = [];
			for (const [date, file] of this.dayFiles()) {
				let reason = "";
				try {
					await this.app.vault.process(file, (content) => {
						const info = getFrontMatterInfo(content);
						const parsed: unknown = info.exists ? parseYaml(info.frontmatter) : null;
						const fm: Frontmatter = parsed && typeof parsed === "object" ? { ...(parsed as Frontmatter) } : {};
						const result = migrateDay(style, content, date, fm);
						if (result.kind === "done") return result.content;
						reason = result.reason;
						return content;
					});
				} catch (error) {
					// One note that cannot be read or moved never stops the others; it stays as it was.
					reason = error instanceof Error ? error.message : String(error);
				}
				if (!reason) changed++;
				else if (reason !== "already has Activity" && reason !== "nothing logged") skipped.push(`${date}: ${reason}`);
			}
			return { changed, skipped };
		});
		this.writes = run.catch(() => undefined);
		return run;
	}

	private async reportMigration(): Promise<void> {
		try {
			const { changed, skipped } = await this.migrateAll();
			if (skipped.length) console.warn("Headache diary: day notes left as they were", skipped);
			new Notice(`Moved ${changed} day notes to Activity.${skipped.length ? ` ${skipped.length} left as they were; see the console.` : ""}`);
		} catch (error) {
			console.error("Headache diary: could not move every day note", error);
			new Notice("Headache diary: could not move every day note. Notes already moved stay moved.");
		}
	}

	private preventiveFolder(): string {
		return normalizePath(`${this.settings.folder}/${PREVENTIVE_FOLDER}`);
	}

	/** The package folder holding the regimen events: the dossier of the day events. */
	private regimenPath(date: string): string {
		return normalizePath(eventPath(this.eventFolder(), date, REGIMEN_NAME));
	}

	/** True when `path` is the note of a regimen event in the dossier (by its place; the category confirms it). */
	private isRegimenPath(path: string): boolean {
		return eventDate(this.eventFolder(), REGIMEN_NAME, path) !== null;
	}

	/** Preventive medication changes, oldest first: events (by category) and the loose notes of earlier versions. */
	loadPreventive(): RegimenChange[] {
		const legacy = this.preventiveFolder();
		const seen = new Set<string>();
		const changes: RegimenChange[] = [];
		for (const file of this.app.vault.getMarkdownFiles()) {
			const fm = { ...(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}) };
			const change = fm.category === REGIMEN_CATEGORY ? regimenFromEvent(fm) : file.parent?.path === legacy ? toChange(file.basename, fm) : null;
			if (!change) continue;
			const key = `${change.date}|${change.medication.toLowerCase()}|${change.change}`;
			if (seen.has(key)) continue;
			seen.add(key);
			changes.push(change);
		}
		return changes.sort((a, b) => a.date.localeCompare(b.date));
	}

	/** Saves a change as a regimen event; one change per date, never overwriting. */
	async addPreventiveChange(change: RegimenChange): Promise<void> {
		if (this.app.vault.getAbstractFileByPath(this.regimenPath(change.date)) || this.loadPreventive().some((c) => c.date === change.date))
			throw new Error(`There is already a change on ${change.date}. Edit it instead.`);
		const status = this.eventStatus();
		const api = this.usesEvents() ? this.eventApi() : null;
		if (api) {
			try {
				await this.createApiRegimen(api, change);
				return;
			} catch (error) {
				console.error("Headache diary: Bubble Vault could not make the regimen event", error);
				new Notice(`Headache diary: Bubble Vault could not make the regimen event (${error instanceof Error ? error.message : String(error)}). Written without it.`);
			}
		}
		// The event folder may have changed while the API made its dossier: work it out again.
		const folder = this.eventFolder();
		const path = this.regimenPath(change.date);
		if (this.app.vault.getAbstractFileByPath(path)) return;
		const pkg = normalizePath(eventFolderPath(folder, change.date, REGIMEN_NAME));
		await this.makeFolder(pkg);
		await this.app.vault.create(path, regimenNote(change, this.style, folder, pkg, this.basePath(), status, dateKey(new Date()), this.settings.extraProperties));
	}

	/** A regimen change made by Bubble Vault's API, with the change as text under `##`. */
	private async createApiRegimen(api: BubbleVaultApi, change: RegimenChange): Promise<void> {
		const frontmatter: Record<string, ApiValue> = { category: REGIMEN_CATEGORY, date: change.date, change: change.change, medication: change.medication };
		if (change.dose) frontmatter.dose = change.dose;
		for (const [key, value] of Object.entries(this.settings.extraProperties)) if (sendable(key) && !["category", "date", "change", "medication", "dose"].includes(key.toLowerCase())) frontmatter[key] = value;
		const parent = await this.eventWiki(api);
		const path = await api.createEvent({ date: change.date, title: regimenTitle(change.date), parent, name: REGIMEN_NAME, frontmatter, source: SOURCE, wiki: false });
		const file = this.app.vault.getFileByPath(path);
		if (!file) throw new Error(`${path} was not created`);
		await this.app.vault.process(file, (content) => `${content.replace(/\s*$/, "")}\n\n## Change\n\n${describeChange(change)}\n`);
	}

	private diaryListeners = new Set<() => void>();
	private diaryTimer: number | null = null;

	/** Calls `listener` (debounced) whenever a day note changes; returns an unsubscribe. */
	onDiaryChange(listener: () => void): () => void {
		this.diaryListeners.add(listener);
		return () => this.diaryListeners.delete(listener);
	}

	/** Debounced, so a burst of writes redraws once. */
	private notifyDiary(): void {
		if (this.diaryTimer !== null) window.clearTimeout(this.diaryTimer);
		this.diaryTimer = window.setTimeout(() => {
			this.diaryTimer = null;
			for (const listener of this.diaryListeners) listener();
		}, 150);
	}

	private watchDiary(): void {
		const isDay = (path: string) => {
			const name = path.split("/").pop() ?? "";
			const parent = path.slice(0, path.lastIndexOf("/"));
			return this.dateOf(path) !== null || this.isRegimenPath(path) || eventDate(normalizePath(this.settings.folder), REGIMEN_NAME, path) !== null || (parent === this.preventiveFolder() && isDateKey(name.replace(/\.md$/, "")));
		};
		const notify = (path: string) => {
			if (isDay(path)) this.notifyDiary();
		};
		this.registerEvent(
			this.app.metadataCache.on("changed", (file, _data, cache) => {
				notify(file.path);
				if (cache.frontmatter?.category === REGIMEN_CATEGORY) this.notifyDiary();
			}),
		);
		this.registerEvent(this.app.vault.on("delete", (file) => notify(file.path)));
		this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
			notify(file.path);
			notify(oldPath);
		}));
	}

	onunload(): void {
		if (this.diaryTimer !== null) window.clearTimeout(this.diaryTimer);
		this.diaryTimer = null;
		this.diaryListeners.clear();
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		// Folder or medication classes may have changed: redraw open dashboards.
		this.notifyDiary();
	}

	openQuickLog(date = dateKey(new Date())): void {
		new QuickLogModal(this.app, this, date).open();
	}

	/** The note for `date`, or null when the day has not been logged. */
	dayFile(date: string): TFile | null {
		const paths = [eventPath(this.eventFolder(), date, this.settings.eventName), dayPath(this.settings.folder, date)];
		// Events made before the event folder was set stay in the diary folder.
		if (this.eventFolder() !== normalizePath(this.settings.folder))
			paths.push(eventPath(this.settings.folder, date, this.settings.eventName));
		for (const path of paths) {
			const file = this.app.vault.getAbstractFileByPath(normalizePath(path));
			if (file instanceof TFile) return file;
		}
		return null;
	}

	/** A copy of the day's properties; empty when the day has no note yet. */
	readDay(date: string): Frontmatter {
		const file = this.dayFile(date);
		const fm = file
			? this.app.metadataCache.getFileCache(file)?.frontmatter
			: undefined;
		return fm ? { ...fm } : {};
	}

	/** Writes run one after the other, so a fast tap or a second link never loses another. */
	private writes: Promise<unknown> = Promise.resolve();

	/** Changes the day's properties, creating the note (and folder) when needed. */
	updateDay(date: string, change: (fm: Frontmatter) => void): Promise<Frontmatter> {
		const run = this.writes.then(() => this.write(date, change));
		this.writes = run.catch(() => undefined);
		return run;
	}

	private async write(date: string, change: (fm: Frontmatter) => void): Promise<Frontmatter> {
		const file = this.dayFile(date) ?? (await this.createDay(date));
		let result: Frontmatter = {};
		await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
			change(fm);
			syncMedicationClasses(fm, this.settings.medications);
			const event = this.isEvent(file.path);
			applyExtraProperties(fm, this.settings.extraProperties, event ? EVENT_OWNED_KEYS : []);
			// A day event is always type event, whatever the note had.
			if (event) fm.type = "event";
			result = { ...fm };
		});
		return result;
	}

	/** Opens the overview base, creating it (never overwriting) when it is missing. */
	async openOverview(): Promise<void> {
		const path = normalizePath(basePath(this.settings.folder));
		let file = this.app.vault.getAbstractFileByPath(path);
		if (!file) {
			try {
				// The overview filters on the event folder: settle the dossier first.
				const api = this.usesEvents() ? this.eventApi() : null;
				if (api) await this.eventWiki(api);
				await this.ensureFolder();
				file = await this.app.vault.create(path, overviewBase(normalizePath(this.settings.folder), this.usesEvents() ? { folder: this.eventFolder(), name: this.settings.eventName } : undefined));
				new Notice(`Created ${path}`);
			} catch (error) {
				console.error("Headache diary: could not create the overview", error);
				new Notice(`Headache diary: could not create ${path}.`);
				return;
			}
		}
		if (file instanceof TFile) await this.app.workspace.getLeaf(false).openFile(file);
		else new Notice(`Headache diary: ${path} is a folder, not a base.`);
	}

	/**
	 * Brings `medication_class` in line with the settings in every day note,
	 * for example after a medication changed class. Writes only notes that change.
	 */
	updateMedicationClasses(): Promise<number> {
		// One run at a time: a second request waits for the first and then rechecks.
		const run = this.classUpdate.then(() => this.syncAllClasses());
		this.classUpdate = run.catch(() => 0);
		return run;
	}

	private classUpdate: Promise<number> = Promise.resolve(0);

	private async syncAllClasses(): Promise<number> {
		const days = [...this.dayFiles().values()];
		let changed = 0;
		for (const file of days) {
			const cached: Frontmatter = { ...(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}) };
			if (!syncMedicationClasses(cached, this.settings.medications)) continue;
			// Same queue as the quick log; a note deleted or renamed meanwhile is skipped, never recreated.
			const run = this.writes.then(async () => {
				if (this.app.vault.getAbstractFileByPath(file.path) !== file) return false;
				let did = false;
				await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
					did = syncMedicationClasses(fm, this.settings.medications);
				});
				return did;
			});
			this.writes = run.catch(() => undefined);
			if (await run) changed++;
		}
		return changed;
	}

	/** Settings synced from another device may change classes: bring the days in line. */
	async onExternalSettingsChange(): Promise<void> {
		this.settings = normalizeSettings(await this.loadData());
		await this.updateMedicationClasses();
	}

	private async reportClassUpdate(): Promise<void> {
		try {
			const changed = await this.updateMedicationClasses();
			new Notice(changed ? `Updated the medication class in ${changed} day notes.` : "All day notes are up to date.");
		} catch (error) {
			console.error("Headache diary: could not update medication classes", error);
			new Notice("Headache diary: could not update every day note. Nothing else was changed.");
		}
	}

	private async ensureFolder(): Promise<void> {
		const folder = normalizePath(this.settings.folder);
		if (folder && folder !== "/" && !this.app.vault.getAbstractFileByPath(folder)) {
			try {
				await this.app.vault.createFolder(folder);
			} catch (error) {
				// Created meanwhile (sync, another device) is fine; anything else is not.
				if (!this.app.vault.getAbstractFileByPath(folder)) throw error;
			}
		}
	}

	private async createDay(date: string): Promise<TFile> {
		if (this.usesEvents()) {
			const api = this.eventApi();
			if (api) {
				try {
					return await this.createApiEvent(api, date);
				} catch (error) {
					// The day is never lost: it is written the plugin's own way instead.
					console.error("Headache diary: Bubble Vault could not make the day event", error);
					new Notice(`Headache diary: Bubble Vault could not make the day event (${error instanceof Error ? error.message : String(error)}). Written without it.`);
				}
			}
			return this.createEvent(date);
		}
		await this.ensureFolder();
		try {
			return await this.app.vault.create(normalizePath(dayPath(this.settings.folder, date)), `---\ndate: ${date}\n---\n`);
		} catch (error) {
			const existing = this.dayFile(date);
			if (existing) return existing;
			throw error;
		}
	}

	/** Creates a folder and its parents; one created meanwhile (sync, another device) is fine. */
	private async makeFolder(path: string): Promise<void> {
		const folder = normalizePath(path);
		if (!folder || folder === "/" || this.app.vault.getAbstractFileByPath(folder)) return;
		const parent = folder.includes("/") ? folder.slice(0, folder.lastIndexOf("/")) : "";
		if (parent) await this.makeFolder(parent);
		try {
			await this.app.vault.createFolder(folder);
		} catch (error) {
			if (!this.app.vault.getAbstractFileByPath(folder)) throw error;
		}
	}

	/** The vault's folder on disk, for the Finder button; null on mobile. */
	private basePath(): string | null {
		const adapter = this.app.vault.adapter;
		return adapter instanceof FileSystemAdapter ? adapter.getBasePath() : null;
	}

	/** The status embed under the owner: from the profile, else Bubble Vault's status base when the vault has it. */
	private eventStatus(): string {
		if (this.style.eventStatus) return this.style.eventStatus;
		const has = this.app.vault.getFiles().some((f) => f.name === "vault-event-status.base");
		return has ? "vault-event-status.base#Wiki status" : "";
	}

	/** The dossier the day events go in: the event folder, or a new "Headache diary" dossier that becomes the event folder. */
	private async eventWiki(api: BubbleVaultApi): Promise<string> {
		if (this.settings.eventFolder.trim()) return this.eventFolder();
		// A Headache diary dossier made before (another device, an earlier setup) is used again.
		const known = this.app.vault.getMarkdownFiles().find((f) => isWikiNote(f.path));
		const note = known ? known.path : await api.createWiki({ title: WIKI_TITLE });
		this.settings.eventFolder = note.slice(0, note.lastIndexOf("/"));
		await this.saveSettings();
		return this.eventFolder();
	}

	/** A new day as an event package made by Bubble Vault, outside the wiki processing until a note is typed. */
	private async createApiEvent(api: BubbleVaultApi, date: string): Promise<TFile> {
		const parent = await this.eventWiki(api);
		const path = await api.createEvent(
			dayRequest(date, parent, this.settings.eventName, this.settings.extraProperties, SOURCE),
		);
		const file = this.app.vault.getFileByPath(path);
		if (!file) throw new Error(`${path} was not created`);
		return file;
	}

	/** A new day as a Bubble Vault event package, processed until a note is typed. */
	private async createEvent(date: string): Promise<TFile> {
		const folder = this.eventFolder();
		const pkg = normalizePath(eventFolderPath(folder, date, this.settings.eventName));
		await this.makeFolder(pkg);
		const header = eventHeader(this.style, folder, pkg, date, this.basePath(), this.eventStatus());
		let file: TFile;
		try {
			file = await this.app.vault.create(normalizePath(eventPath(folder, date, this.settings.eventName)), insertHeader(`---\ndate: ${date}\n---\n`, header));
		} catch (error) {
			const existing = this.dayFile(date);
			if (existing) return existing;
			throw error;
		}
		await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
			applyExtraProperties(fm, this.settings.extraProperties, EVENT_OWNED_KEYS);
			applyEventProperties(fm, this.style, date);
			markProcessed(fm, folder, dateKey(new Date()));
		});
		return file;
	}

	/**
	 * Moves every plain day note into its event package: the Activity format
	 * first, then the package, the event properties, the navigation and owner
	 * block, and the processing status (open when the day has a typed note).
	 * Obsidian updates links to the moved notes. Other text stays as it is.
	 */
	moveToEvents(): Promise<{ moved: number; skipped: string[] }> {
		const run = this.writes.then(async () => {
			const style = await this.loadStyle();
			const folder = this.eventFolder();
			const plain = normalizePath(this.settings.folder);
			const base = this.basePath();
			const status = this.eventStatus();
			const today = dateKey(new Date());
			let moved = 0;
			const skipped: string[] = [];
			const days = this.app.vault.getMarkdownFiles().filter((f) => f.parent?.path === plain && isDateKey(f.basename));
			for (const file of days) {
				const date = file.basename;
				const target = normalizePath(eventPath(folder, date, this.settings.eventName));
				try {
					if (this.app.vault.getAbstractFileByPath(target)) {
						skipped.push(`${date}: ${target} already exists`);
						continue;
					}
					const pkg = normalizePath(eventFolderPath(folder, date, this.settings.eventName));
					let hasText = false;
					await this.app.vault.process(file, (content) => {
						const info = getFrontMatterInfo(content);
						const parsed: unknown = info.exists ? parseYaml(info.frontmatter) : null;
						const fm: Frontmatter = parsed && typeof parsed === "object" ? { ...(parsed as Frontmatter) } : {};
						const result = migrateDay(style, content, date, fm);
						let out = result.kind === "done" ? result.content : content;
						hasText = readNotes(out).length > 0 || bubbleNotes(style, out, date).some((n) => n.text);
						if (!hasEventHeader(out)) out = insertHeader(out, eventHeader(style, folder, pkg, date, base, status));
						return out;
					});
					// Properties before the move: an interrupted run leaves a plain note that the next run finishes.
					await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
						applyExtraProperties(fm, this.settings.extraProperties, EVENT_OWNED_KEYS);
						applyEventProperties(fm, style, date);
						if (hasText) markPending(fm);
						else markProcessed(fm, folder, today);
					});
					await this.makeFolder(pkg);
					await this.app.fileManager.renameFile(file, target);
					moved++;
				} catch (error) {
					// One note that cannot be moved never stops the others.
					skipped.push(`${date}: ${error instanceof Error ? error.message : String(error)}`);
				}
			}
			return { moved, skipped };
		});
		this.writes = run.catch(() => undefined);
		return run;
	}

	private async reportMoveToEvents(): Promise<void> {
		try {
			const { moved, skipped } = await this.moveToEvents();
			if (skipped.length) console.warn("Headache diary: day notes not moved", skipped);
			new Notice(`Moved ${moved} day notes into events.${skipped.length ? ` ${skipped.length} not moved; see the console.` : ""}`);
		} catch (error) {
			console.error("Headache diary: could not move the day notes", error);
			new Notice("Headache diary: could not move every day note. Notes already moved stay moved.");
		}
	}

	private async handleUri(params: ObsidianProtocolData): Promise<void> {
		const result = parseUri(params, dateKey(new Date()));
		if (result.kind === "error") {
			new Notice(`Headache diary: ${result.message}`);
			return;
		}
		if (result.kind === "open") {
			this.openQuickLog(result.date);
			return;
		}
		try {
			await this.updateDay(result.log.date, (fm) =>
				applyUriLog(fm, result.log),
			);
			await this.addRegistration(result.log.date, "", `${SOURCE} link`);
			new Notice(
				`Logged for ${result.log.date}: ${describeUriLog(result.log)}`,
			);
		} catch (error) {
			console.error("Headache diary: could not save", error);
			new Notice(
				`Headache diary: could not save ${result.log.date}. Nothing was changed.`,
			);
		}
	}
}
