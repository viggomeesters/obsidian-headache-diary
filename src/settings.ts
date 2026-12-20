import {
	PluginSettingTab,
	requireApiVersion,
	Setting,
	type App,
	type SettingDefinitionItem,
} from "obsidian";
import {
	cleanFolder,
	DAY_LAYOUTS,
	DEFAULT_SETTINGS,
	MEDICATION_CLASS_LABELS,
	MEDICATION_CLASSES,
	uniqueNames,
	type Medication,
	type MedicationClass,
	parseProperties,
} from "./diary.ts";
import type HeadacheDiary from "./main.ts";
import { cleanEventName } from "./events.ts";

const LAYOUT_DESC =
	"Plain notes are YYYY-MM-DD.md in the folder above. Bubble Vault events are one package per day (YYYYMMDD-headache-day) in a dossier, made by Bubble Vault when it is installed. Automatic uses events when Bubble Vault is installed or the vault has a Bubble Vault profile. Existing notes move only with the command Move day notes into Bubble Vault events.";
const EVENT_FOLDER_DESC = "The dossier the day events go in. Empty: with Bubble Vault installed, the first day makes a Headache diary dossier and fills it in here; without it, the folder above.";
const EVENT_NAME_DESC = "The name after the date: 20261213-headache-day. Lowercase letters, digits and dashes.";
const FOLDER_DESC =
	"Each day is one note in this folder, named YYYY-MM-DD. Existing notes are not moved when you change it.";
const MEDICATION_DESC =
	"The choices in the quick log. The class is used to count medication days per month.";
const PROPS_DESC =
	"One key: value per line (letters, digits, - and _ in the key), added as text to every day and preventive note the plugin writes, when the note does not have it yet. For vault rules, for example area: health. Event notes always get type: event and their own category; those two keys are not taken from here. Leave empty if you do not need it.";
const TRIGGERS_DESC = "Comma-separated, in the order shown in the quick log.";

/**
 * Obsidian 1.13 and later render the tab from getSettingDefinitions(), which
 * also puts every setting in the settings search; older versions call display().
 * Both build each row with the same code.
 */
export class DiarySettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: HeadacheDiary,
	) {
		super(app, plugin);
	}

	/** The name → class map when the tab was drawn, to see on close whether a class changed. */
	private shownClasses = "";

	private classMap(): string {
		return JSON.stringify(
			this.plugin.settings.medications.map((m) => [m.name.trim().toLowerCase(), m.class]).sort(),
		);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		this.shownClasses ||= this.classMap();
		const medications = this.plugin.settings.medications;
		return [
			{ name: "Folder", desc: FOLDER_DESC, render: (s) => this.folderRow(s) },
			{
				type: "group",
				heading: "Medication",
				items: [
					{
						name: "Medication",
						searchable: false,
						render: (s) => void s.setName("").setDesc(MEDICATION_DESC),
					},
					...medications.map((med) => ({
						name: med.name || "New medication",
						aliases: ["medication"],
						render: (s: Setting) => this.medicationRow(s, med),
					})),
					{ name: "Add medication", render: (s) => this.addMedicationRow(s) },
				],
			},
			{
				type: "group",
				heading: "Possible triggers",
				items: [
					{
						name: "Triggers",
						desc: TRIGGERS_DESC,
						render: (s) => this.triggersRow(s),
					},
				],
			},
			{
				type: "group",
				heading: "Vault",
				items: [
					{ name: "Properties for diary notes", desc: PROPS_DESC, render: (s) => this.propertiesRow(s) },
					{ name: "Note format", desc: LAYOUT_DESC, render: (s) => this.layoutRow(s) },
					{ name: "Event folder", desc: EVENT_FOLDER_DESC, render: (s) => this.eventFolderRow(s) },
					{ name: "Event name", desc: EVENT_NAME_DESC, render: (s) => this.eventNameRow(s) },
				],
			},
		];
	}

	/** Before Obsidian 1.13 only: Obsidian calls this to draw the tab when it opens. */
	display(): void {
		this.draw();
	}

	/** The whole tab, row by row, for Obsidian before 1.13. */
	private draw(): void {
		this.shownClasses ||= this.classMap();
		const el = this.containerEl;
		el.empty();
		this.folderRow(new Setting(el).setName("Folder").setDesc(FOLDER_DESC));
		new Setting(el).setName("Medication").setDesc(MEDICATION_DESC).setHeading();
		this.plugin.settings.medications.forEach((med) =>
			this.medicationRow(new Setting(el), med),
		);
		this.addMedicationRow(new Setting(el));
		new Setting(el).setName("Possible triggers").setHeading();
		this.triggersRow(
			new Setting(el).setName("Triggers").setDesc(TRIGGERS_DESC),
		);
		new Setting(el).setName("Vault").setHeading();
		this.propertiesRow(
			new Setting(el).setName("Properties for diary notes").setDesc(PROPS_DESC),
		);
		this.layoutRow(new Setting(el).setName("Note format").setDesc(LAYOUT_DESC));
		this.eventFolderRow(new Setting(el).setName("Event folder").setDesc(EVENT_FOLDER_DESC));
		this.eventNameRow(new Setting(el).setName("Event name").setDesc(EVENT_NAME_DESC));
	}

	private layoutRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addDropdown((dropdown) =>
			dropdown
				.addOptions({ auto: "Automatic", plain: "Plain notes", events: "Bubble Vault" })
				.setValue(settings.layout)
				.onChange(async (value) => {
					settings.layout = DAY_LAYOUTS.find((l) => l === value) ?? "auto";
					await this.plugin.saveSettings();
				}),
		);
	}

	private eventFolderRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addText((text) =>
			text
				.setPlaceholder(settings.folder)
				.setValue(settings.eventFolder)
				.onChange(async (value) => {
					settings.eventFolder = cleanFolder(value);
					await this.plugin.saveSettings();
				}),
		);
	}

	private eventNameRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addText((text) =>
			text
				.setPlaceholder(DEFAULT_SETTINGS.eventName)
				.setValue(settings.eventName)
				.onChange(async (value) => {
					settings.eventName = cleanEventName(value);
					await this.plugin.saveSettings();
				}),
		);
	}

	hide(): void {
		const shown = this.shownClasses;
		this.shownClasses = "";
		// Drop rows left empty so the quick log never shows a blank button.
		const settings = this.plugin.settings;
		const kept = settings.medications.filter((m) => m.name);
		if (kept.length !== settings.medications.length) {
			settings.medications = kept;
			void this.plugin.saveSettings();
		}
		// Only when a medication's class changed: keep the counts in the overview right.
		if (shown && this.classMap() !== shown) {
			void this.plugin
				.updateMedicationClasses()
				.catch((error) => console.error("Headache diary: could not update medication classes", error));
		}
	}

	/**
	 * Obsidian draws a tab from getSettingDefinitions() from 1.13.0 on. The
	 * version stays a string literal here: the community review only accepts
	 * that form as a guard for update(). Older versions are redrawn with
	 * draw(): display() is deprecated since 1.13.0, so the plugin only
	 * implements it for Obsidian to call and never calls it itself.
	 */
	private redraw(): void {
		if (requireApiVersion("1.13.0")) {
			this.update();
		} else {
			this.draw();
		}
	}

	private folderRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addText((text) =>
			text
				.setPlaceholder(DEFAULT_SETTINGS.folder)
				.setValue(settings.folder)
				.onChange(async (value) => {
					settings.folder = cleanFolder(value) || DEFAULT_SETTINGS.folder;
					await this.plugin.saveSettings();
				}),
		);
	}

	private medicationRow(s: Setting, med: Medication): void {
		s.setName("")
			.addText((text) =>
				text
					.setPlaceholder("Name and strength")
					.setValue(med.name)
					.onChange(async (value) => {
						med.name = value.trim();
						await this.plugin.saveSettings();
					}),
			)
			.addDropdown((dropdown) => {
				for (const cls of MEDICATION_CLASSES)
					dropdown.addOption(cls, MEDICATION_CLASS_LABELS[cls]);
				dropdown.setValue(med.class).onChange(async (value) => {
					med.class =
						MEDICATION_CLASSES.find((c) => c === value) ??
						("other" satisfies MedicationClass);
					await this.plugin.saveSettings();
				});
			})
			.addExtraButton((button) =>
				button
					.setIcon("trash")
					.setTooltip("Remove")
					.onClick(async () => {
						const at = this.plugin.settings.medications.indexOf(med);
						if (at >= 0) this.plugin.settings.medications.splice(at, 1);
						await this.plugin.saveSettings();
						this.redraw();
					}),
			);
	}

	private addMedicationRow(s: Setting): void {
		s.setName("").addButton((button) =>
			button.setButtonText("Add medication").onClick(async () => {
				this.plugin.settings.medications.push({ name: "", class: "other" });
				await this.plugin.saveSettings();
				this.redraw();
			}),
		);
	}

	private triggersRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addTextArea((text) =>
			text.setValue(settings.triggers.join(", ")).onChange(async (value) => {
				settings.triggers = uniqueNames(value.split(","));
				await this.plugin.saveSettings();
			}),
		);
	}

	private propertiesRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addTextArea((text) =>
			text
				.setPlaceholder("area: health\nowner: me")
				.setValue(Object.entries(settings.extraProperties).map(([k, v]) => `${k}: ${v}`).join("\n"))
				.onChange(async (value) => {
					settings.extraProperties = parseProperties(value);
					await this.plugin.saveSettings();
				}),
		);
	}
}
