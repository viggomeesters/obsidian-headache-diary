import { Modal, Notice, setIcon, type App } from "obsidian";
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
} from "./diary.ts";
import type HeadacheDiary from "./main.ts";

/** Big buttons that save on every tap; nothing to confirm. */
export class QuickLogModal extends Modal {
	private day: Frontmatter = {};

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
			this.choice(pains, info.label, current === status, `hd-tone-${status}`, info.icon, () =>
				this.save(date, (fm) => (current === status ? clearStatus(fm, date) : setStatus(fm, date, status))),
			);
		}

		this.section("Medication");
		const meds = contentEl.createDiv({ cls: "hd-grid" });
		const taken = readList(this.day, KEYS.medication);
		const noneSelected = this.day[KEYS.medicationStatus] === "none";
		const none = this.choice(meds, "None", noneSelected, "hd-tone-none", "ban", () =>
			this.save(date, (fm) => (noneSelected ? clearNoMedication(fm, date) : setNoMedication(fm, date))),
		);
		// "None" never wipes medication already listed: deselect those first.
		none.disabled = taken.length > 0;
		for (const med of this.plugin.settings.medications) {
			const on = hasItem(taken, med.name);
			this.choice(meds, med.name, on, "hd-tone-none", "pill", () =>
				this.save(date, (fm) => toggleMedication(fm, date, med.name, !on)),
			);
		}
		this.extras(
			taken,
			this.plugin.settings.medications.map((m) => m.name),
		);

		this.section("Possible triggers");
		const triggers = contentEl.createDiv({ cls: "hd-grid" });
		const marked = readList(this.day, KEYS.triggers);
		for (const name of this.plugin.settings.triggers) {
			const on = hasItem(marked, name);
			this.choice(triggers, name, on, "hd-tone-tension", triggerIcon(name), () =>
				this.save(date, (fm) => toggleTrigger(fm, date, name, !on)),
			);
		}
		this.extras(marked, this.plugin.settings.triggers);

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

	/** A tile with an icon above its label, tinted in its tone; selected adds a ring. */
	private choice(
		parent: HTMLElement,
		text: string,
		selected: boolean,
		tone: string,
		icon: string,
		onClick: () => void,
	): HTMLButtonElement {
		const button = parent.createEl("button", {
			cls: ["hd-choice", tone, ...(selected ? ["is-selected"] : [])],
			attr: { "aria-pressed": String(selected) },
		});
		setIcon(button.createSpan({ cls: "hd-choice-icon", attr: { "aria-hidden": "true" } }), icon);
		button.createSpan({ cls: "hd-choice-label", text });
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
