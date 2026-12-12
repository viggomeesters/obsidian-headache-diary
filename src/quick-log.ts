import { Modal, Notice, type App } from "obsidian";
import {
	dateKey,
	hasItem,
	KEYS,
	readList,
	setNoMedication,
	clearNoMedication,
	clearStatus,
	dayStatus,
	setStatus,
	STATUS_INFO,
	STATUSES,
	shiftDate,
	toggleMedication,
	toggleTrigger,
	type Frontmatter,
	matchMedication,
} from "./diary.ts";
import type HeadacheDiary from "./main.ts";
import { choiceTile } from "./tiles.ts";
import type { DayNote } from "./notes.ts";

/** Big buttons that save on every tap; nothing to confirm. */
export class QuickLogModal extends Modal {
	private day: Frontmatter = {};
	/** Text typed but not yet added; survives redraws after a tap. */
	private draft = "";
	/** True while a note is being saved, so a second press cannot add it twice. */
	private savingNote = false;

	constructor(
		app: App,
		private readonly plugin: HeadacheDiary,
		private date: string,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("hd-modal");
		this.load();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private load(): void {
		this.day = this.plugin.readDay(this.date);
		this.render();
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();
		this.setTitle(this.title());

		const nav = contentEl.createDiv({ cls: "hd-nav" });
		this.navButton(nav, "Previous day", "←", () => this.move(-1));
		nav.createSpan({ cls: "hd-nav-date", text: this.date });
		const next = this.navButton(nav, "Next day", "→", () => this.move(1));
		next.disabled = this.date >= dateKey(new Date());

		const date = this.date;
		this.section("Pain");
		const pains = contentEl.createDiv({ cls: "hd-grid" });
		const current = dayStatus(this.day);
		for (const status of STATUSES) {
			const info = STATUS_INFO[status];
			choiceTile(pains, info.label, current === status, `hd-tone-${status}`, info.icon, () =>
				this.save(date, (fm) => (current === status ? clearStatus(fm, date) : setStatus(fm, date, status))),
			);
		}

		this.section("Medication");
		const meds = contentEl.createDiv({ cls: "hd-grid" });
		const taken = readList(this.day, KEYS.medication);
		const noneSelected = this.day[KEYS.medicationStatus] === "none";
		const none = choiceTile(meds, "None", noneSelected, "hd-tone-none", "ban", () =>
			this.save(date, (fm) => (noneSelected ? clearNoMedication(fm, date) : setNoMedication(fm, date))),
		);
		// "None" never wipes medication already listed: deselect those first.
		none.disabled = taken.length > 0;
		const settings = this.plugin.settings.medications;
		for (const med of settings) {
			const mine = taken.filter((item) => matchMedication(item, settings) === med);
			const on = mine.length > 0;
			// Show a dose written with the name ("Rizatriptan · 5mg"), so it is not hidden.
			const doses = mine.map((item) => item.trim().slice(med.name.trim().length).trim()).filter(Boolean);
			const text = doses.length ? `${med.name} · ${doses.join(", ")}` : med.name;
			choiceTile(meds, text, on, "hd-tone-none", "pill", () =>
				this.save(date, (fm) => toggleMedication(fm, date, med.name, !on, settings)),
			);
		}
		this.extras(
			taken.filter((item) => !matchMedication(item, settings)),
			[],
		);

		this.section("Possible triggers");
		const triggers = contentEl.createDiv({ cls: "hd-grid" });
		const marked = readList(this.day, KEYS.triggers);
		for (const name of this.plugin.settings.triggers) {
			const on = hasItem(marked, name);
			choiceTile(triggers, name, on, "hd-tone-tension", triggerIcon(name), () =>
				this.save(date, (fm) => toggleTrigger(fm, date, name, !on)),
			);
		}
		this.extras(marked, this.plugin.settings.triggers);

		this.section("Notes");
		this.notes(contentEl, date);

		const footer = contentEl.createDiv({ cls: "hd-footer" });
		const open = footer.createEl("button", { text: "Open note" });
		open.disabled = !this.plugin.dayFile(this.date);
		open.addEventListener("click", () => {
			const file = this.plugin.dayFile(this.date);
			if (!file) return;
			this.close();
			void this.app.workspace.getLeaf(false).openFile(file);
		});
		footer
			.createEl("button", { text: "Done", cls: "mod-cta" })
			.addEventListener("click", () => this.close());
	}

	private title(): string {
		const today = dateKey(new Date());
		if (this.date === today) return "Today";
		if (this.date === shiftDate(today, -1)) return "Yesterday";
		return this.date;
	}

	private section(text: string): void {
		this.contentEl.createDiv({ cls: "hd-section", text });
	}

	/** Values in the note that are not in the settings, shown so they are not lost from sight. */
	private extras(values: string[], known: string[]): void {
		const other = values.filter((value) => !hasItem(known, value));
		if (other.length)
			this.contentEl.createDiv({
				cls: "hd-extra",
				text: `Also noted: ${other.join(", ")}`,
			});
	}

	private navButton(
		parent: HTMLElement,
		label: string,
		text: string,
		onClick: () => void,
	): HTMLButtonElement {
		const button = parent.createEl("button", {
			cls: "hd-nav-button",
			text,
			attr: { "aria-label": label },
		});
		button.addEventListener("click", onClick);
		return button;
	}

	private move(days: number): void {
		const target = shiftDate(this.date, days);
		if (target > dateKey(new Date())) return;
		this.date = target;
		this.load();
	}

	private save(date: string, change: (fm: Frontmatter) => void): void {
		void this.persist(date, change);
	}

	/** Taps queue in the plugin, so none is lost while an earlier one is saving. */
	private async persist(date: string, change: (fm: Frontmatter) => void): Promise<void> {
		let saved: Frontmatter | null = null;
		try {
			saved = await this.plugin.updateDay(date, change);
		} catch (error) {
			console.error("Headache diary: could not save", error);
			new Notice(`Could not save ${date}. Nothing was changed.`);
		}
		if (date !== this.date) return;
		this.day = saved ?? this.plugin.readDay(date);
		this.render();
	}

	/** The day's notes and a field to add one; a failed save keeps the text. */
	private notes(parent: HTMLElement, date: string): void {
		const list = parent.createDiv({ cls: "hd-notes" });
		void this.plugin
			.readDayNotes(date)
			.then((notes) => {
				if (date !== this.date) return;
				if (!notes.length) list.createDiv({ cls: "hd-muted", text: "No notes yet." });
				for (const note of notes) renderNote(list, note);
			})
			.catch(() => list.createDiv({ cls: "hd-muted", text: "The notes of this day could not be read." }));
		const field = parent.createEl("textarea", {
			cls: "hd-note-input",
			attr: { rows: "2", placeholder: "What happened? (time and pain are added)", "aria-label": "New note" },
		});
		field.value = this.draft;
		field.addEventListener("input", () => (this.draft = field.value));
		const add = parent.createEl("button", { cls: "hd-note-add", text: "Add note" });
		const submit = async () => {
			const text = field.value.trim();
			if (!text || this.savingNote) return;
			this.savingNote = true;
			add.disabled = true;
			try {
				await this.plugin.addDayNote(date, text);
				this.draft = "";
				this.savingNote = false;
				if (date === this.date) this.render();
			} catch (error) {
				console.error("Headache diary: could not add the note", error);
				new Notice(`Could not add the note to ${date}. Your text is kept.`);
				this.savingNote = false;
				add.disabled = false;
			}
		};
		add.addEventListener("click", () => void submit());
		field.addEventListener("keydown", (event) => {
			if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				void submit();
			}
		});
	}
}

const TRIGGER_ICONS: [string[], string][] = [
	[["stress"], "zap"],
	[["sleep", "slaap"], "moon"],
	[["food", "eten", "voedsel"], "utensils"],
	[["illness", "ziekte", "griep"], "thermometer"],
	[["dehydration", "uitdroging"], "droplet"],
	[["weather", "weer"], "cloud"],
	[["alcohol"], "wine"],
	[["screen", "scherm"], "monitor"],
];

function triggerIcon(name: string): string {
	const key = name.trim().toLowerCase();
	return TRIGGER_ICONS.find(([names]) => names.includes(key))?.[1] ?? "tag";
}

export function renderNote(parent: HTMLElement, note: DayNote): void {
	const row = parent.createDiv({ cls: "hd-note" });
	row.createSpan({ cls: "hd-note-meta", text: [note.time ?? "Earlier", note.status].filter(Boolean).join(" · ") });
	row.createSpan({ cls: "hd-note-text", text: note.text });
}
