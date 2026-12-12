import { Modal, Notice, Setting, type App } from "obsidian";
import { dateKey, isDateKey } from "./diary.ts";
import type HeadacheDiary from "./main.ts";
import { CHANGES, describeChange, regimenOn, type Change } from "./preventive.ts";

const CHANGE_LABELS: Record<Change, string> = { start: "Start", dose: "Dose change", stop: "Stop" };

/** Records a start, dose change or stop of a preventive medication on a date. */
export class PreventiveModal extends Modal {
	private date = dateKey(new Date());
	private change: Change = "start";
	private medication = "";
	private dose = "";

	constructor(
		app: App,
		private readonly plugin: HeadacheDiary,
	) {
		super(app);
	}

	onOpen(): void {
		this.setTitle("Preventive medication");
		const { contentEl } = this;
		const changes = this.plugin.loadPreventive();
		const current = regimenOn(changes, this.date);
		contentEl.createEl("p", {
			cls: "hd-muted",
			text: current.length ? `Now: ${current.map(describeChange).join(", ")}.` : "No preventive medication recorded yet.",
		});

		new Setting(contentEl).setName("Date").addText((text) => {
			text.inputEl.type = "date";
			text.setValue(this.date).onChange((value) => (this.date = value));
		});
		new Setting(contentEl).setName("Change").addDropdown((dropdown) => {
			for (const change of CHANGES) dropdown.addOption(change, CHANGE_LABELS[change]);
			dropdown.setValue(this.change).onChange((value) => (this.change = CHANGES.find((c) => c === value) ?? "start"));
		});
		new Setting(contentEl).setName("Medication").addText((text) =>
			text
				.setPlaceholder("Name")
				.setValue(this.medication)
				.onChange((value) => (this.medication = value)),
		);
		new Setting(contentEl)
			.setName("Dose")
			.setDesc("For a start or a dose change, for example 50 mg.")
			.addText((text) => text.setPlaceholder("50 mg").setValue(this.dose).onChange((value) => (this.dose = value)));
		new Setting(contentEl).addButton((button) =>
			button
				.setButtonText("Save")
				.setCta()
				.onClick(() => void this.save()),
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async save(): Promise<void> {
		const medication = this.medication.trim();
		const dose = this.dose.trim();
		if (!isDateKey(this.date) || this.date > dateKey(new Date())) return void new Notice("Choose a date up to today.");
		if (!medication) return void new Notice("Enter the medication.");
		if (this.change !== "stop" && !dose) return void new Notice("Enter the dose for a start or a dose change.");
		try {
			await this.plugin.addPreventiveChange({ date: this.date, change: this.change, medication, dose });
			new Notice(`Saved: ${describeChange({ date: this.date, change: this.change, medication, dose })} on ${this.date}.`);
			this.close();
		} catch (error) {
			new Notice(error instanceof Error ? error.message : "Could not save the change.");
		}
	}
}
