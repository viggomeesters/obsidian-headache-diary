import { Modal, Notice, Setting, type App } from "obsidian";
import { dateKey, shiftDate } from "./diary.ts";
import { checkPeriod } from "./export.ts";
import type HeadacheDiary from "./main.ts";

/** Asks for a period and writes the export as new files in the vault. */
export class ExportModal extends Modal {
	private end = dateKey(new Date());
	private start = shiftDate(this.end, -89);
	private busy = false;

	constructor(
		app: App,
		private readonly plugin: HeadacheDiary,
	) {
		super(app);
	}

	onOpen(): void {
		this.setTitle("Export diary for a period");
		const { contentEl } = this;
		contentEl.createEl("p", {
			cls: "hd-muted",
			text: "Writes a summary note and a spreadsheet file (CSV) with one row per day to the exports folder of the diary. Existing files are never overwritten.",
		});
		new Setting(contentEl).setName("From").addText((text) => {
			text.inputEl.type = "date";
			text.setValue(this.start).onChange((value) => (this.start = value));
		});
		new Setting(contentEl).setName("To").addText((text) => {
			text.inputEl.type = "date";
			text.setValue(this.end).onChange((value) => (this.end = value));
		});
		new Setting(contentEl).addButton((button) =>
			button
				.setButtonText("Export")
				.setCta()
				.onClick(async () => {
					if (this.busy) return;
					this.busy = true;
					button.setDisabled(true);
					try {
						await this.export();
					} finally {
						this.busy = false;
						button.setDisabled(false);
					}
				}),
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async export(): Promise<void> {
		const check = checkPeriod(this.start, this.end, dateKey(new Date()));
		if (!check.ok) return void new Notice(check.message);
		try {
			const path = await this.plugin.exportPeriod(this.start, this.end);
			new Notice(`Exported ${check.days} days to ${path}.`);
			this.close();
		} catch (error) {
			console.error("Headache diary: could not export", error);
			new Notice("Headache diary: could not write the export.");
		}
	}
}
