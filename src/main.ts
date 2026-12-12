import {
	Notice,
	normalizePath,
	Plugin,
	TFile,
	type ObsidianProtocolData,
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
} from "./diary.ts";
import { basePath, overviewBase, syncMedicationClasses } from "./overview.ts";
import { QuickLogModal } from "./quick-log.ts";
import { DiarySettingTab } from "./settings.ts";

export const URI_ACTION = "headache-diary";

export default class HeadacheDiary extends Plugin {
	settings: DiarySettings = normalizeSettings(undefined);

	async onload(): Promise<void> {
		this.settings = normalizeSettings(await this.loadData());

		this.addRibbonIcon("brain", "Log headache", () => this.openQuickLog());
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

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	openQuickLog(date = dateKey(new Date())): void {
		new QuickLogModal(this.app, this, date).open();
	}

	/** The note for `date`, or null when the day has not been logged. */
	dayFile(date: string): TFile | null {
		const file = this.app.vault.getAbstractFileByPath(
			normalizePath(dayPath(this.settings.folder, date)),
		);
		return file instanceof TFile ? file : null;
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
				await this.ensureFolder();
				file = await this.app.vault.create(path, overviewBase(normalizePath(this.settings.folder)));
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
		const folder = normalizePath(this.settings.folder);
		const days = this.app.vault
			.getMarkdownFiles()
			.filter((file) => file.parent?.path === folder && isDateKey(file.basename));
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
		await this.ensureFolder();
		try {
			return await this.app.vault.create(normalizePath(dayPath(this.settings.folder, date)), `---\ndate: ${date}\n---\n`);
		} catch (error) {
			const existing = this.dayFile(date);
			if (existing) return existing;
			throw error;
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
