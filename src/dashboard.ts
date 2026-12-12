import {
	ItemView,
	MarkdownRenderChild,
	setIcon,
	type WorkspaceLeaf,
} from "obsidian";
import {
	clearStatus,
	dateKey,
	dayStatus,
	isDateKey,
	setStatus,
	STATUS_INFO,
	STATUSES,
	type DayStatus,
} from "./diary.ts";
import type HeadacheDiary from "./main.ts";
import {
	addDays,
	addMonths,
	daysInMonth,
	daysSinceHeadache,
	firstDate,
	isHeadache,
	monthDays,
	monthOf,
	monthSeries,
	monthSummary,
	painFreeStreaks,
	trend,
	weekday,
	weekdayShares,
	type Diary,
	type MonthSummary,
} from "./stats.ts";
import { choiceTile } from "./tiles.ts";
import { parseSections, SECTIONS, type Section } from "./dashboard-sections.ts";

export const DASHBOARD_VIEW = "headache-diary-dashboard";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SVG = "http://www.w3.org/2000/svg";
/** The ICHD-3 reference for triptans: medication overuse from 10 days a month. */
const TRIPTAN_REFERENCE = 10;

interface State {
	month: string;
	year: number;
	range: 12 | 24;
}

/**
 * Draws the dashboard into `root`. Holds its own month, year and range, and
 * redraws itself when the diary changes. Used by the view and the code block.
 */
export class Dashboard {
	private state: State;
	private unsubscribe: (() => void) | null = null;

	constructor(
		private readonly plugin: HeadacheDiary,
		private readonly root: HTMLElement,
		private readonly sections: readonly Section[],
		private readonly embedded: boolean,
	) {
		const today = dateKey(new Date());
		this.state = {
			month: monthOf(today),
			year: Number(today.slice(0, 4)),
			range: 12,
		};
	}

	/** What the month cards compare with, for screen readers. */
	private comparedWith = "the previous month";

	/** The day the dashboard was drawn for; a new day redraws it. */
	private shownDay = "";
	private clock: number | null = null;

	start(): void {
		this.unsubscribe = this.plugin.onDiaryChange(() => this.render());
		this.clock = window.setInterval(() => {
			if (dateKey(new Date()) !== this.shownDay) this.render();
		}, 60_000);
		this.render();
	}

	stop(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
		if (this.clock !== null) window.clearInterval(this.clock);
		this.clock = null;
	}

	/** True when the drawn day is still today; otherwise redraws and returns false. */
	private stillToday(): boolean {
		if (dateKey(new Date()) === this.shownDay) return true;
		this.render();
		return false;
	}

	render(): void {
		const diary = this.plugin.loadDiary();
		const today = dateKey(new Date());
		this.shownDay = today;
		const { root } = this;
		const scroll = root.scrollTop;
		root.empty();
		root.addClass("hd-dashboard");
		root.toggleClass("is-embedded", this.embedded);
		if (!this.embedded) this.header(root, diary, today);
		for (const section of this.sections) {
			if (section === "today") this.today(root, diary, today);
			if (section === "calendar") this.calendar(root, diary, today);
			if (section === "months") this.months(root, diary, today);
			if (section === "stats") this.stats(root, diary, today);
			if (section === "year") this.year(root, diary, today);
		}
		root.scrollTop = scroll;
	}

	// --- Header ---

	private header(root: HTMLElement, diary: Diary, today: string): void {
		const head = root.createDiv({ cls: "hd-head" });
		const title = head.createDiv({ cls: "hd-title" });
		setIcon(title.createSpan({ cls: "hd-title-icon" }), "brain");
		title.createSpan({ text: "Headache diary" });
		const actions = head.createDiv({ cls: "hd-head-actions" });
		const summary = monthSummary(diary, monthOf(today), today);
		actions.createSpan({
			cls: "hd-pill",
			text: `${summary.logged}/${summary.elapsed} logged`,
		});
		this.iconButton(
			actions,
			"table",
			"Open the overview base",
			() => void this.plugin.openOverview(),
		);
	}

	// --- Today ---

	private today(root: HTMLElement, diary: Diary, today: string): void {
		const card = this.card(root, "hd-today");
		const top = card.createDiv({ cls: "hd-row" });
		top.createDiv({ cls: "hd-card-title", text: `Today · ${longDate(today)}` });
		const status = diary.get(today)?.status ?? "unknown";
		top.createDiv({ cls: "hd-muted", text: STATUS_INFO[status].label });

		const tiles = card.createDiv({ cls: "hd-grid" });
		for (const choice of STATUSES) {
			const info = STATUS_INFO[choice];
			choiceTile(
				tiles,
				info.label,
				status === choice,
				`hd-tone-${choice}`,
				info.icon,
				() => {
					// After midnight the tiles would write to yesterday: redraw instead.
					if (!this.stillToday()) return;
					void this.plugin
						.updateDay(today, (fm) =>
							dayStatus(fm) === choice
								? clearStatus(fm, today)
								: setStatus(fm, today, choice),
						)
						.catch((error) =>
							console.error("Headache diary: could not save", error),
						);
				},
			);
		}

		const week = card.createDiv({ cls: "hd-week" });
		for (let back = 6; back >= 0; back--) {
			const date = addDays(today, -back);
			const cell = week.createEl("button", {
				cls: "hd-week-day",
				attr: { "aria-label": `${longDate(date)}: ${label(diary, date)}` },
			});
			cell.createDiv({ cls: "hd-week-name", text: WEEKDAYS[weekday(date)] });
			this.dot(cell, diary, date, today);
			cell.addEventListener("click", () => this.plugin.openQuickLog(date));
		}
		const more = card.createDiv({ cls: "hd-row hd-footnote" });
		more.createSpan({
			cls: "hd-muted",
			text: "Medication and triggers are in the full log.",
		});
		const open = more.createEl("button", {
			cls: "hd-link",
			text: "Log details",
		});
		open.addEventListener("click", () => {
			if (this.stillToday()) this.plugin.openQuickLog(today);
		});
	}

	// --- Month calendar ---

	private calendar(root: HTMLElement, diary: Diary, today: string): void {
		const card = this.card(root, "hd-calendar");
		const nav = card.createDiv({ cls: "hd-row" });
		nav.createDiv({
			cls: "hd-card-title hd-month-title",
			text: monthName(this.state.month),
		});
		const buttons = nav.createDiv({ cls: "hd-nav-group" });
		const todayButton = buttons.createEl("button", {
			cls: "hd-text-button",
			text: "Today",
		});
		todayButton.addEventListener("click", () => this.setMonth(monthOf(today)));
		this.iconButton(buttons, "chevron-left", "Previous month", () =>
			this.setMonth(addMonths(this.state.month, -1)),
		);
		const next = this.iconButton(buttons, "chevron-right", "Next month", () =>
			this.setMonth(addMonths(this.state.month, 1)),
		);
		next.disabled = this.state.month >= monthOf(today);

		const grid = card.createDiv({ cls: "hd-month-grid" });
		for (const name of WEEKDAYS)
			grid.createDiv({ cls: "hd-month-weekday", text: name });
		const days = monthDays(this.state.month);
		for (let i = 0; i < weekday(days[0]); i++)
			grid.createDiv({ cls: "hd-month-blank" });
		for (const date of days) {
			const future = date > today;
			const day = diary.get(date);
			const status = day?.status ?? "unknown";
			const cell = grid.createEl("button", {
				cls: [
					"hd-month-day",
					`hd-tone-${toneOf(status)}`,
					...(date === today ? ["is-today"] : []),
					...(isHeadache(status) ? ["is-headache"] : []),
				],
				attr: {
					"aria-label": `${longDate(date)}: ${label(diary, date)}${day?.medication ? ", medication taken" : ""}`,
				},
			});
			cell.disabled = future;
			cell.createDiv({
				cls: "hd-month-number",
				text: String(Number(date.slice(8))),
			});
			const marks = cell.createDiv({ cls: "hd-month-marks" });
			this.dot(marks, diary, date, today);
			if (day?.medication)
				setIcon(
					marks.createSpan({
						cls: "hd-pill-icon",
						attr: { "aria-hidden": "true" },
					}),
					"pill",
				);
			if (!future)
				cell.addEventListener("click", () => this.plugin.openQuickLog(date));
		}

		const s = monthSummary(diary, this.state.month, today);
		const legend = card.createDiv({ cls: "hd-legend" });
		for (const status of [
			"none",
			"pain",
			"severe",
			"tension",
			"unknown",
		] as const) {
			const item = legend.createSpan({ cls: "hd-legend-item" });
			item.createSpan({
				cls: [
					"hd-dot",
					`hd-tone-${toneOf(status)}`,
					...(status === "unknown" ? ["is-unknown"] : []),
				],
			});
			item.createSpan({ text: STATUS_INFO[status].label });
		}
		const facts = card.createDiv({ cls: "hd-calendar-facts" });
		this.fact(facts, "calendar-check", `${s.logged}/${s.elapsed}`, "Logged");
		this.fact(facts, "circle-dot", String(s.headache), "Headache");
		this.fact(facts, "pill", String(s.medication), "Medication");
	}

	// --- Month cards ---

	private months(root: HTMLElement, diary: Diary, today: string): void {
		const month = this.state.month;
		const current = monthSummary(diary, month, today);
		const prevMonth = addMonths(month, -1);
		const running = month === monthOf(today);
		// A running month is compared with the same days of the month before, not the whole month.
		const cutoffDay = Math.min(current.elapsed, daysInMonth(prevMonth));
		const cutoff = running ? `${prevMonth}-${String(cutoffDay).padStart(2, "0")}` : today;
		const previous = monthSummary(diary, prevMonth, cutoff);
		const prevName = monthName(prevMonth).split(" ")[0];
		this.comparedWith = running ? `1–${cutoffDay} ${prevName}` : prevName;
		const wrap = root.createDiv({ cls: "hd-section" });
		const head = wrap.createDiv({ cls: "hd-row" });
		head.createDiv({
			cls: "hd-section-title",
			text: running ? `${monthName(month).split(" ")[0]} so far` : `${monthName(month)}`,
		});
		head.createDiv({
			cls: "hd-muted",
			text: running ? `Compared with 1–${cutoffDay} ${prevName}` : `Compared with ${prevName}`,
		});
		const cards = wrap.createDiv({ cls: "hd-cards" });

		this.metric(
			cards,
			"Headache days",
			current.headache,
			previous.headache,
			"hd-tone-pain",
			`${current.logged} logged`,
		);
		this.metric(
			cards,
			"Severe days",
			current.severe,
			previous.severe,
			"hd-tone-severe",
			`${current.nonSevere} not severe`,
		);
		this.metric(
			cards,
			"Medication days",
			current.medication,
			previous.medication,
			"hd-tone-none",
			`${current.analgesic} pain reliever`,
		);
		const triptan = this.metric(
			cards,
			"Triptan days",
			current.triptan,
			previous.triptan,
			"hd-tone-tension",
			`Reference: ${TRIPTAN_REFERENCE} a month`,
		);
		const meter = triptan.createDiv({
			cls: "hd-meter",
			attr: { "aria-hidden": "true" },
		});
		meter
			.createDiv({ cls: "hd-meter-fill" })
			.setCssProps({
				"--hd-fill": `${Math.min(100, (current.triptan / TRIPTAN_REFERENCE) * 100)}%`,
			});

		const since = daysSinceHeadache(diary, today);
		const streaks = painFreeStreaks(diary, today);
		const plain = (title: string, value: string, note: string) => {
			const card = cards.createDiv({ cls: "hd-metric hd-tone-none" });
			card.createDiv({ cls: "hd-metric-label", text: title });
			card.createDiv({ cls: "hd-metric-value", text: value });
			card.createDiv({ cls: "hd-muted", text: note });
		};
		plain(
			"Since last headache",
			since === null ? "—" : `${since} ${since === 1 ? "day" : "days"}`,
			since === null
				? "No headache logged yet"
				: since === 0
					? "Today"
					: `Last: ${longDate(addDays(today, -since))}`,
		);
		plain(
			"Pain-free streak",
			`${streaks.current} ${streaks.current === 1 ? "day" : "days"}`,
			streaks.longest
				? `Longest: ${streaks.longest} ${streaks.longest === 1 ? "day" : "days"}`
				: "Logged pain-free days in a row",
		);
	}

	// --- Statistics ---

	private stats(root: HTMLElement, diary: Diary, today: string): void {
		const wrap = root.createDiv({ cls: "hd-section" });
		const head = wrap.createDiv({ cls: "hd-row" });
		head.createDiv({ cls: "hd-section-title", text: "Statistics" });
		const toggle = head.createDiv({ cls: "hd-segmented" });
		for (const range of [12, 24] as const) {
			const button = toggle.createEl("button", {
				text: `${range} months`,
				cls: this.state.range === range ? "is-active" : "",
				attr: { "aria-pressed": String(this.state.range === range) },
			});
			button.addEventListener("click", () => {
				this.state.range = range;
				this.render();
			});
		}

		const series = monthSeries(diary, monthOf(today), this.state.range, today);
		const t = trend(series, today);
		const card = this.card(wrap, "hd-chart-card");
		const top = card.createDiv({ cls: "hd-row" });
		top.createDiv({ cls: "hd-card-title", text: "Headache days per month" });
		const legend = top.createDiv({ cls: "hd-legend" });
		for (const [tone, text] of [
			["severe", "Severe"],
			["pain", "Not severe"],
		] as const) {
			const item = legend.createSpan({ cls: "hd-legend-item" });
			item.createSpan({ cls: ["hd-dot", `hd-tone-${tone}`] });
			item.createSpan({ text });
		}
		this.barChart(card, series, t.average);
		const facts = card.createDiv({ cls: "hd-trend" });
		facts.createSpan({
			text:
				t.average === null
					? "Average: needs a full month"
					: `Average ${t.average.toFixed(1)} headache days a month`,
		});
		if (t.last3 !== null) {
			const change =
				t.change === null
					? ""
					: ` (${signed(t.change, 1)} vs the three months before)`;
			facts.createSpan({
				text: `Last three months ${t.last3.toFixed(1)} a month${change}`,
			});
		}

		const from = addMonths(monthOf(today), -this.state.range + 1) + "-01";
		this.weekdays(wrap, diary, from, today);
	}

	private barChart(
		card: HTMLElement,
		series: MonthSummary[],
		average: number | null,
	): void {
		const width = 640;
		const height = 180;
		const pad = { top: 12, bottom: 26, left: 26, right: 8 };
		const max = Math.max(
			4,
			...series.map((m) => m.headache),
			Math.ceil(average ?? 0),
		);
		const step = (width - pad.left - pad.right) / series.length;
		const barWidth = Math.max(6, step * 0.62);
		const y = (value: number) =>
			pad.top + (height - pad.top - pad.bottom) * (1 - value / max);

		const svg = svgEl(card, "svg", {
			viewBox: `0 0 ${width} ${height}`,
			class: "hd-chart",
			role: "img",
		});
		svgEl(svg, "title", {}).textContent = series
			.map(
				(m) =>
					`${monthName(m.month)}: ${m.headache} headache days, ${m.severe} severe`,
			)
			.join("; ");
		for (const tick of [0, Math.round(max / 2), max]) {
			svgEl(svg, "line", {
				x1: pad.left,
				x2: width - pad.right,
				y1: y(tick),
				y2: y(tick),
				class: "hd-chart-grid",
			});
			svgEl(svg, "text", {
				x: pad.left - 6,
				y: y(tick) + 4,
				class: "hd-chart-axis",
				"text-anchor": "end",
			}).textContent = String(tick);
		}
		series.forEach((m, i) => {
			const x = pad.left + i * step + (step - barWidth) / 2;
			const nonSevereTop = y(m.nonSevere + m.severe);
			const severeTop = y(m.severe);
			svgEl(svg, "rect", {
				x,
				y: severeTop,
				width: barWidth,
				height: y(0) - severeTop,
				rx: 3,
				class: "hd-bar hd-tone-severe",
			});
			svgEl(svg, "rect", {
				x,
				y: nonSevereTop,
				width: barWidth,
				height: severeTop - nonSevereTop,
				rx: 3,
				class: "hd-bar hd-tone-pain",
			});
			if (m.headache)
				svgEl(svg, "text", {
					x: x + barWidth / 2,
					y: nonSevereTop - 4,
					class: "hd-chart-value",
					"text-anchor": "middle",
				}).textContent = String(m.headache);
			const showLabel = series.length <= 12 || i % 2 === series.length % 2;
			if (showLabel)
				svgEl(svg, "text", {
					x: x + barWidth / 2,
					y: height - 8,
					class: "hd-chart-axis",
					"text-anchor": "middle",
				}).textContent = shortMonth(m.month);
		});
		if (average !== null) {
			svgEl(svg, "line", {
				x1: pad.left,
				x2: width - pad.right,
				y1: y(average),
				y2: y(average),
				class: "hd-chart-average",
			});
		}
	}

	private weekdays(
		wrap: HTMLElement,
		diary: Diary,
		from: string,
		today: string,
	): void {
		const card = this.card(wrap, "hd-weekday-card");
		card.createDiv({ cls: "hd-card-title", text: "Headache by weekday" });
		const shares = weekdayShares(diary, from, today);
		const top = Math.max(...shares.map((s) => s.share ?? 0));
		const list = card.createDiv({ cls: "hd-weekdays" });
		for (const s of shares) {
			const row = list.createDiv({
				cls: [
					"hd-weekday-row",
					...(s.share !== null && s.share === top && top > 0 ? ["is-top"] : []),
				],
			});
			row.createSpan({ cls: "hd-weekday-name", text: WEEKDAYS[s.weekday] });
			const bar = row.createDiv({ cls: "hd-weekday-bar" });
			bar
				.createDiv({ cls: "hd-weekday-fill" })
				.setCssProps({ "--hd-fill": `${Math.round((s.share ?? 0) * 100)}%` });
			row.createSpan({
				cls: "hd-weekday-value",
				text: s.share === null ? "—" : `${Math.round(s.share * 100)}%`,
			});
			row.setAttrs({ role: "img" });
			row.setAttr(
				"aria-label",
				`${WEEKDAYS[s.weekday]}: headache on ${s.headache} of ${s.logged} logged days`,
			);
		}
		const best = shares.find((s) => s.share === top && top > 0);
		if (best) {
			card.createDiv({
				cls: "hd-muted",
				text: `Most often on ${fullWeekday(best.weekday)}: ${best.headache} of ${best.logged} logged ${fullWeekday(best.weekday)}s.`,
			});
		}
	}

	// --- Year grid ---

	private year(root: HTMLElement, diary: Diary, today: string): void {
		const wrap = root.createDiv({ cls: "hd-section" });
		const head = wrap.createDiv({ cls: "hd-row" });
		head.createDiv({
			cls: "hd-section-title",
			text: `Year ${this.state.year}`,
		});
		const nav = head.createDiv({ cls: "hd-nav-group" });
		const first = Number((firstDate(diary) ?? today).slice(0, 4));
		const prev = this.iconButton(nav, "chevron-left", "Previous year", () =>
			this.setYear(this.state.year - 1),
		);
		prev.disabled = this.state.year <= first;
		const next = this.iconButton(nav, "chevron-right", "Next year", () =>
			this.setYear(this.state.year + 1),
		);
		next.disabled = this.state.year >= Number(today.slice(0, 4));

		const card = this.card(wrap, "hd-year-card");
		const grid = card.createDiv({ cls: "hd-year-grid" });
		grid.createDiv();
		for (let day = 1; day <= 31; day++)
			grid.createDiv({
				cls: "hd-year-daynum",
				text: day % 5 === 0 || day === 1 ? String(day) : "",
			});
		for (let m = 1; m <= 12; m++) {
			const month = `${this.state.year}-${String(m).padStart(2, "0")}`;
			const s = monthSummary(diary, month, today);
			grid.createDiv({
				cls: "hd-year-month",
				text: shortMonth(month),
				attr: { title: `${s.headache} headache days` },
			});
			for (let day = 1; day <= 31; day++) {
				const slot = grid.createDiv({ cls: "hd-year-slot" });
				if (day > daysInMonth(month)) continue;
				const date = `${month}-${String(day).padStart(2, "0")}`;
				const dot = this.dot(slot, diary, date, today);
				dot.setAttr("title", `${longDate(date)}: ${label(diary, date)}`);
			}
		}
		const total = card.createDiv({ cls: "hd-muted" });
		const months = Array.from({ length: 12 }, (_, i) =>
			monthSummary(
				diary,
				`${this.state.year}-${String(i + 1).padStart(2, "0")}`,
				today,
			),
		);
		const sum = (key: "headache" | "severe" | "logged") =>
			months.reduce((n, m) => n + m[key], 0);
		total.setText(
			`${sum("headache")} headache days (${sum("severe")} severe) on ${sum("logged")} logged days.`,
		);
	}

	// --- Pieces ---

	private card(parent: HTMLElement, cls: string): HTMLElement {
		return parent.createDiv({ cls: ["hd-card", cls] });
	}

	private dot(
		parent: HTMLElement,
		diary: Diary,
		date: string,
		today: string,
	): HTMLElement {
		const status = diary.get(date)?.status ?? "unknown";
		return parent.createSpan({
			cls: [
				"hd-dot",
				`hd-tone-${toneOf(status)}`,
				...(status === "unknown" ? ["is-unknown"] : []),
				...(date > today ? ["is-future"] : []),
			],
		});
	}

	private metric(
		parent: HTMLElement,
		title: string,
		value: number,
		previous: number,
		tone: string,
		note: string,
	): HTMLElement {
		const card = parent.createDiv({ cls: ["hd-metric", tone] });
		card.createDiv({ cls: "hd-metric-label", text: title });
		const line = card.createDiv({ cls: "hd-metric-line" });
		line.createSpan({ cls: "hd-metric-value", text: String(value) });
		const delta = value - previous;
		line.createSpan({
			cls: [
				"hd-delta",
				delta > 0 ? "is-up" : delta < 0 ? "is-down" : "is-same",
			],
			text: delta === 0 ? "±0" : signed(delta, 0),
			attr: {
				role: "img",
				"aria-label": `${signed(delta, 0)} compared with ${this.comparedWith}`,
			},
		});
		card.createDiv({ cls: "hd-muted", text: note });
		return card;
	}

	private fact(
		parent: HTMLElement,
		icon: string,
		value: string,
		text: string,
	): void {
		const fact = parent.createDiv({ cls: "hd-fact" });
		setIcon(
			fact.createSpan({ cls: "hd-fact-icon", attr: { "aria-hidden": "true" } }),
			icon,
		);
		const body = fact.createDiv();
		body.createDiv({ cls: "hd-fact-value", text: value });
		body.createDiv({ cls: "hd-muted", text });
	}

	private iconButton(
		parent: HTMLElement,
		icon: string,
		labelText: string,
		onClick: () => void,
	): HTMLButtonElement {
		const button = parent.createEl("button", {
			cls: "clickable-icon hd-icon-button",
			attr: { "aria-label": labelText },
		});
		setIcon(button, icon);
		button.addEventListener("click", onClick);
		return button;
	}

	private setMonth(month: string): void {
		this.state.month = month;
		this.render();
	}

	private setYear(year: number): void {
		this.state.year = year;
		this.render();
	}
}

export class DashboardView extends ItemView {
	private dashboard: Dashboard | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: HeadacheDiary,
	) {
		super(leaf);
	}

	getViewType(): string {
		return DASHBOARD_VIEW;
	}

	getDisplayText(): string {
		return "Headache diary";
	}

	getIcon(): string {
		return "brain";
	}

	async onOpen(): Promise<void> {
		this.dashboard = new Dashboard(
			this.plugin,
			this.contentEl,
			SECTIONS,
			false,
		);
		this.dashboard.start();
	}

	async onClose(): Promise<void> {
		this.dashboard?.stop();
	}
}

/** A `headache-diary` code block; `show: today, months` picks sections, in that order. */
export class DashboardBlock extends MarkdownRenderChild {
	private dashboard: Dashboard;

	constructor(plugin: HeadacheDiary, el: HTMLElement, source: string) {
		super(el);
		this.dashboard = new Dashboard(plugin, el, parseSections(source), true);
	}

	onload(): void {
		this.dashboard.start();
	}

	onunload(): void {
		this.dashboard.stop();
	}
}

// --- Formatting ---

function toneOf(status: DayStatus): string {
	return status === "unknown" ? "unknown" : status;
}

function label(diary: Diary, date: string): string {
	return STATUS_INFO[diary.get(date)?.status ?? "unknown"].label;
}

function asDate(date: string): Date {
	const [y, m, d] = date.split("-").map(Number);
	return new Date(y, m - 1, d, 12);
}

function longDate(date: string): string {
	if (!isDateKey(date)) return date;
	return asDate(date).toLocaleDateString("en-GB", {
		weekday: "short",
		day: "numeric",
		month: "short",
	});
}

function monthName(month: string): string {
	return asDate(`${month}-01`).toLocaleDateString("en-GB", {
		month: "long",
		year: "numeric",
	});
}

function shortMonth(month: string): string {
	return asDate(`${month}-01`).toLocaleDateString("en-GB", { month: "short" });
}

function fullWeekday(index: number): string {
	return [
		"Monday",
		"Tuesday",
		"Wednesday",
		"Thursday",
		"Friday",
		"Saturday",
		"Sunday",
	][index];
}

function signed(value: number, digits: number): string {
	const text = Math.abs(value).toFixed(digits);
	return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
	parent: Element,
	tag: K,
	attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
	const el = parent.ownerDocument.createElementNS(SVG, tag);
	for (const [name, value] of Object.entries(attrs))
		el.setAttribute(name, String(value));
	parent.appendChild(el);
	return el;
}
