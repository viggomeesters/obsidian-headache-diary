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
	describeUriLog,
	normalizeSettings,
	parseUri,
	type DiarySettings,
	type Frontmatter,
} from "./diary.ts";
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
			result = { ...fm };
		});
		return result;
	}

	private async createDay(date: string): Promise<TFile> {
		const folder = normalizePath(this.settings.folder);
		if (folder && folder !== "/" && !this.app.vault.getAbstractFileByPath(folder)) {
			try {
				await this.app.vault.createFolder(folder);
			} catch (error) {
				// Created meanwhile (sync, another device) is fine; anything else is not.
				if (!this.app.vault.getAbstractFileByPath(folder)) throw error;
			}
		}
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
