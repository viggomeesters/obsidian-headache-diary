import {
	ItemView,
	MarkdownRenderChild,
	setIcon,
	type WorkspaceLeaf,
} from "obsidian";
import {
	dateKey,
	isDateKey,
	STATUS_INFO,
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
	episodes,
	summarizeEpisodes,
	triggerStats,
	yearSummary,
	sameDayLastYear,
} from "./stats.ts";
import { renderNote } from "./quick-log.ts";
import { describeChange, regimenOn, type RegimenChange } from "./preventive.ts";
import { parseSections, pickedSections, SECTIONS, type Section } from "./dashboard-sections.ts";

export const DASHBOARD_VIEW = "headache-diary-dashboard";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SVG = "http://www.w3.org/2000/svg";
/** The ICHD-3 reference for triptans: medication overuse from 10 days a month. */
const TRIPTAN_REFERENCE = 10;

type GridKey = "headache" | "severe" | "nonSevere" | "medication" | "triptan";

interface GridRow {
	label: string;
	summary: MonthSummary;
	/** The period to compare with, or null for no change column. */
	previous: MonthSummary | null;
	/** What `previous` is, for screen readers. */
	compare: string;
	/** Show the headache days per month (years). */
	perMonth?: boolean;
}

interface State {
	month: string;
	year: number;
	range: 12 | 24;
	/** The day shown in the day panel under the calendar. */
	selected: string;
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
		/** The header with Log today; the tab always shows it, a code block unless it picks sections. */
		private readonly withHeader = !embedded,
	) {
		const today = dateKey(new Date());
		this.state = {
			month: monthOf(today),
			year: Number(today.slice(0, 4)),
			range: 12,
			selected: today,
		};
	}

	/** Preventive medication changes, read once per render. */
	private preventive: RegimenChange[] = [];

	/** What the month cards compare with, for screen readers. */
	private comparedWith = "the previous month";

	/** The day the dashboard was drawn for; a new day redraws it. */
	private shownDay = "";
	private clock: number | null = null;
	/** Redraws when the width changes enough to rescale the chart. */
	private resize: ResizeObserver | null = null;
	private drawnWidth = 0;
	private resizeFrame: number | null = null;

	start(): void {
		this.unsubscribe = this.plugin.onDiaryChange(() => this.render());
		this.clock = window.setInterval(() => {
			if (dateKey(new Date()) !== this.shownDay) this.render();
		}, 60_000);
		this.resize = new ResizeObserver(() => {
			if (this.resizeFrame !== null) return;
			this.resizeFrame = this.root.win.requestAnimationFrame(() => {
				this.resizeFrame = null;
				const width = this.root.clientWidth;
				if (width > 0 && Math.abs(width - this.drawnWidth) >= 40) this.render();
			});
		});
		this.resize.observe(this.root);
		this.render();
	}

	stop(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
		if (this.clock !== null) window.clearInterval(this.clock);
		this.clock = null;
		this.resize?.disconnect();
		this.resize = null;
		if (this.resizeFrame !== null) this.root.win.cancelAnimationFrame(this.resizeFrame);
		this.resizeFrame = null;
	}

	render(): void {
		const diary = this.plugin.loadDiary();
		this.preventive = this.plugin.loadPreventive();
		const today = dateKey(new Date());
		if (this.state.selected > today) this.state.selected = today;
		this.shownDay = today;
		const { root } = this;
		const scroll = root.scrollTop;
		const focused = focusKey(root);
		root.empty();
		root.addClass("hd-dashboard");
		root.toggleClass("is-embedded", this.embedded);
		if (this.withHeader) this.header(root, diary, today);
		for (const section of this.sections) {
			if (section === "calendar") this.calendar(root, diary, today);
			if (section === "months") this.months(root, diary, today);
			if (section === "grid") this.grid(root, diary, today);
			if (section === "years") this.years(root, diary, today);
			if (section === "stats") this.stats(root, diary, today);
			if (section === "patterns") this.patterns(root, diary, today);
			if (section === "year") this.year(root, diary, today);
		}
		root.scrollTop = scroll;
		this.drawnWidth = root.clientWidth;
		if (focused) restoreFocus(root, focused);
	}

	// --- Header ---

	private header(root: HTMLElement, diary: Diary, today: string): void {
		const head = root.createDiv({ cls: "hd-head" });
		// In a note the note's own title already names the diary.
		if (!this.embedded) {
			const title = head.createDiv({ cls: "hd-title" });
			setIcon(title.createSpan({ cls: "hd-title-icon" }), "brain");
			title.createSpan({ text: "Headache diary" });
		}
		const actions = head.createDiv({ cls: "hd-head-actions" });
		const summary = monthSummary(diary, monthOf(today), today);
		actions.createSpan({
			cls: "hd-pill",
			text: `${summary.logged}/${summary.elapsed} logged`,
		});
		const log = actions.createEl("button", { cls: "hd-log-today mod-cta" });
		setIcon(log.createSpan({ cls: "hd-log-icon", attr: { "aria-hidden": "true" } }), "plus");
		log.createSpan({ text: "Log today" });
		log.addEventListener("click", () => this.plugin.openQuickLog(dateKey(new Date())));
		this.iconButton(
			actions,
			"table",
			"Open the overview base",
			() => void this.plugin.openOverview(),
		);
		this.iconButton(actions, "pill-bottle", "Record a preventive medication change", () => this.plugin.openPreventive());
		const regimen = regimenOn(this.preventive, today);
		if (regimen.length) {
			const line = root.createDiv({ cls: "hd-regimen" });
			setIcon(line.createSpan({ cls: "hd-regimen-icon", attr: { "aria-hidden": "true" } }), "pill-bottle");
			line.createSpan({ text: `Preventive: ${regimen.map((c) => `${describeChange(c)} since ${longDate(c.date)}`).join(" · ")}` });
		}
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
					...(date === this.state.selected ? ["is-selected"] : []),
					...(isHeadache(status) ? ["is-headache"] : []),
				],
				attr: {
					"aria-label": `${longDate(date)}: ${label(diary, date)}${day?.medication ? ", medication taken" : ""}${day?.notes ? `, ${day.notes} ${day.notes === 1 ? "note" : "notes"}` : ""}`,
				},
			});
			cell.disabled = future;
			cell.createDiv({
				cls: "hd-month-number",
				text: String(Number(date.slice(8))),
			});
			const marks = cell.createDiv({ cls: "hd-month-marks" });
			this.dot(marks, diary, date, today);
			if (day?.medication) this.mark(marks, "pill");
			if (day?.notes) this.mark(marks, "message-square");
			if (this.preventive.some((c) => c.date === date)) this.mark(marks, "pill-bottle", "hd-mark-preventive");
			cell.setAttr("aria-pressed", String(date === this.state.selected));
			if (!future)
				cell.addEventListener("click", () => {
					this.state.selected = date;
					this.render();
				});
			cell.addEventListener("dblclick", () => {
				if (!future) this.plugin.openQuickLog(date);
			});
		}

		const s = monthSummary(diary, this.state.month, today);
		const legend = card.createDiv({ cls: "hd-legend" });
		const monthHasReported = monthDays(this.state.month).some((d) => diary.get(d)?.status === "reported");
		for (const status of ["none", "pain", "severe", "tension", ...(monthHasReported ? (["reported"] as const) : []), "unknown"] as const) {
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
		this.dayPanel(card, diary, today);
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
		// Draw at the card's own width (300 to 640), so text keeps its size in narrow panels.
		const style = getComputedStyle(card);
		const shown =
			card.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
		const width = shown > 0 ? Math.round(Math.min(640, Math.max(300, shown))) : 640;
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
			if (m.headache && step >= 18)
				svgEl(svg, "text", {
					x: x + barWidth / 2,
					y: nonSevereTop - 4,
					class: "hd-chart-value",
					"text-anchor": "middle",
				}).textContent = String(m.headache);
			// Every month label where it fits, else every second or third, ending on the latest.
			const every = step >= 26 ? 1 : step >= 14 ? 2 : 3;
			const showLabel = (series.length - 1 - i) % every === 0;
			if (showLabel)
				svgEl(svg, "text", {
					x: x + barWidth / 2,
					y: height - 8,
					class: "hd-chart-axis",
					"text-anchor": "middle",
				}).textContent = shortMonth(m.month);
		});
		for (const c of this.preventive) {
			const i = series.findIndex((m) => m.month === monthOf(c.date));
			if (i === -1) continue;
			const x = pad.left + i * step + step / 2;
			const line = svgEl(svg, "line", { x1: x, x2: x, y1: pad.top - 4, y2: y(0), class: "hd-chart-marker" });
			svgEl(line, "title", {}).textContent = `${longDate(c.date)}: ${describeChange(c)}`;
			svgEl(svg, "circle", { cx: x, cy: pad.top - 4, r: 3, class: "hd-chart-marker-dot" });
		}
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

	/** The selected day: status, medication, triggers, preventive changes and notes. */
	private dayPanel(card: HTMLElement, diary: Diary, today: string): void {
		const date = this.state.selected;
		if (monthOf(date) !== this.state.month) return;
		const day = diary.get(date);
		const status = day?.status ?? "unknown";
		const panel = card.createDiv({ cls: ["hd-day-panel", `hd-tone-${toneOf(status)}`] });
		const top = panel.createDiv({ cls: "hd-row" });
		const title = top.createDiv({ cls: "hd-day-title" });
		this.dot(title, diary, date, today);
		title.createSpan({ cls: "hd-card-title", text: date === today ? `Today · ${longDate(date)}` : longDate(date) });
		title.createSpan({ cls: "hd-muted", text: STATUS_INFO[status].label });
		const edit = top.createEl("button", { cls: "hd-text-button", text: date === today && status === "unknown" ? "Log this day" : "Edit day" });
		edit.addEventListener("click", () => this.plugin.openQuickLog(date));

		const facts: string[] = [];
		const fm = day;
		if (fm?.medication) facts.push("Medication taken");
		const changes = this.preventive.filter((c) => c.date === date).map(describeChange);
		if (changes.length) facts.push(...changes);
		if (fm?.triggers.length) facts.push(`Possible triggers: ${fm.triggers.join(", ")}`);
		if (facts.length) panel.createDiv({ cls: "hd-muted", text: facts.join(" · ") });

		const notes = panel.createDiv({ cls: "hd-notes" });
		void this.plugin
			.readDayNotes(date)
			.then((list) => {
				if (!list.length) notes.createDiv({ cls: "hd-muted", text: "No notes. Add one with Edit day." });
				for (const note of list) renderNote(notes, note);
			})
			.catch(() => notes.createDiv({ cls: "hd-muted", text: "The notes of this day could not be read." }));
	}

	// --- Month and year grids ---

	private grid(root: HTMLElement, diary: Diary, today: string): void {
		const wrap = root.createDiv({ cls: "hd-section" });
		const head = wrap.createDiv({ cls: "hd-row" });
		head.createDiv({ cls: "hd-section-title", text: "Month by month" });
		head.createDiv({ cls: "hd-muted", text: "Days, with the change against the month before" });
		const series = monthSeries(diary, monthOf(today), this.state.range + 1, today);
		const rows: GridRow[] = [];
		for (let i = series.length - 1; i >= 1; i--) {
			const m = series[i];
			const running = m.month === monthOf(today);
			rows.push({
				label: `${shortMonth(m.month)} ${m.month.slice(0, 4)}${running ? " *" : ""}`,
				summary: m,
				previous: running ? null : series[i - 1],
				compare: "the month before",
			});
		}
		const card = this.card(wrap, "hd-table-card");
		this.periodTable(card, "Month", rows);
		card.createDiv({ cls: "hd-muted", text: "* Month so far; its change is in the month cards above." });
	}

	private years(root: HTMLElement, diary: Diary, today: string): void {
		const first = Number((firstDate(diary) ?? today).slice(0, 4));
		const current = Number(today.slice(0, 4));
		const wrap = root.createDiv({ cls: "hd-section" });
		const head = wrap.createDiv({ cls: "hd-row" });
		head.createDiv({ cls: "hd-section-title", text: "Year by year" });
		head.createDiv({ cls: "hd-muted", text: "This year is compared with the same days last year" });
		const rows: GridRow[] = [];
		for (let year = current; year >= Math.min(first, current); year--) {
			const running = year === current;
			const summary = yearSummary(diary, year, today);
			// The running year against the same period a year earlier; a past year against the whole year before.
			const previous = year > first ? yearSummary(diary, year - 1, running ? sameDayLastYear(today) : today) : null;
			rows.push({
				label: running ? `${year} so far` : String(year),
				summary,
				previous,
				compare: running ? "the same days last year" : "the year before",
				perMonth: true,
			});
		}
		const card = this.card(wrap, "hd-table-card");
		this.periodTable(card, "Year", rows);
	}

	/**
	 * A table of periods. One neutral scale per column (darker is more days) and the
	 * change as quiet text, so the colours never compete with the diary colours.
	 */
	private periodTable(card: HTMLElement, first: string, rows: GridRow[]): void {
		const columns: [GridKey, string][] = [
			["headache", "Headache"],
			["severe", "Severe"],
			["nonSevere", "Not severe"],
			["medication", "Medication"],
			["triptan", "Triptan"],
		];
		const perMonth = rows.some((r) => r.perMonth);
		const max = new Map(columns.map(([key]) => [key, Math.max(1, ...rows.map((r) => r.summary[key]))]));
		const table = card.createEl("table", { cls: "hd-month-table", attr: { "aria-label": `${first} by ${first.toLowerCase()}` } });
		const headRow = table.createTHead().insertRow();
		headRow.createEl("th", { text: first });
		headRow.createEl("th", { text: "Logged" });
		for (const [, title] of columns) headRow.createEl("th", { text: title });
		if (perMonth) headRow.createEl("th", { text: "Headache a month" });
		const body = table.createTBody();
		for (const row of rows) {
			const tr = body.insertRow();
			const s = row.summary;
			tr.createEl("th", { text: row.label, attr: { scope: "row" } });
			tr.createEl("td", { cls: "hd-muted", text: `${s.logged}/${s.elapsed}` });
			// Only compare periods logged about equally well: unlogged days are unknown, not zero.
			const prev = row.previous && comparable(s, row.previous) ? row.previous : null;
			for (const [key, title] of columns) {
				const value = s[key];
				const cell = tr.createEl("td", { cls: "hd-grid-cell" });
				cell.setCssProps({ "--hd-strength": String(value / (max.get(key) ?? 1)) });
				cell.createSpan({ cls: "hd-grid-value", text: String(value) });
				if (prev) this.change(cell, value - prev[key], `${title} ${signed(value - prev[key], 0)} compared with ${row.compare}`);
			}
			if (perMonth) {
				// Per logged day, scaled to a month, so a partly logged year is not pulled down.
				tr.createEl("td", { cls: "hd-grid-plain", text: s.logged >= 30 ? ((s.headache / s.logged) * 30.44).toFixed(1) : "—" });
			}
		}
	}

	private change(cell: HTMLElement, delta: number, label: string): void {
		const change = cell.createSpan({
			cls: ["hd-change", delta > 0 ? "is-up" : delta < 0 ? "is-down" : "is-same"],
			attr: { role: "img", "aria-label": label },
		});
		// Only the arrow carries the colour; the number stays readable in every theme.
		change.createSpan({ cls: "hd-change-arrow", text: delta === 0 ? "=" : delta > 0 ? "▲" : "▼" });
		if (delta !== 0) change.createSpan({ text: ` ${Math.abs(delta)}` });
	}

	// --- Patterns: triggers and episodes ---

	private patterns(root: HTMLElement, diary: Diary, today: string): void {
		const from = addMonths(monthOf(today), -this.state.range + 1) + "-01";
		const wrap = root.createDiv({ cls: "hd-section" });
		const head = wrap.createDiv({ cls: "hd-row" });
		head.createDiv({ cls: "hd-section-title", text: "Patterns" });
		head.createDiv({ cls: "hd-muted", text: `Last ${this.state.range} months` });
		const cards = wrap.createDiv({ cls: "hd-two" });

		// An episode that began before the period counts with its full length.
		const ep = summarizeEpisodes(episodes(diary, "0000-01-01", today).filter((e) => e.end >= from));
		const epCard = this.card(cards, "hd-episodes");
		epCard.createDiv({ cls: "hd-card-title", text: "Episodes" });
		epCard.createDiv({ cls: "hd-muted", text: "Headache days in a row count as one episode." });
		const epFacts = epCard.createDiv({ cls: "hd-episode-facts" });
		this.fact(epFacts, "activity", String(ep.count), "Episodes");
		this.fact(epFacts, "timer", ep.averageLength === null ? "—" : ep.averageLength.toFixed(1), "Days on average");
		this.fact(epFacts, "layers", String(ep.multiDay), "Two days or more");
		if (ep.longest) {
			const l = ep.longest;
			epCard.createDiv({ cls: "hd-muted", text: `Longest: ${l.length} ${l.length === 1 ? "day" : "days"}, ${longDate(l.start)}${l.length > 1 ? ` – ${longDate(l.end)}` : ""}${l.severe ? ", with a severe day" : ""}.` });
		}

		const trigCard = this.card(cards, "hd-triggers");
		trigCard.createDiv({ cls: "hd-card-title", text: "Possible triggers" });
		const stats = triggerStats(diary, from, today).slice(0, 6);
		if (!stats.length) {
			trigCard.createDiv({ cls: "hd-muted", text: "No triggers logged in this period." });
			return;
		}
		trigCard.createDiv({ cls: "hd-muted", text: "Share of headache days that list the trigger." });
		const list = trigCard.createDiv({ cls: "hd-weekdays" });
		for (const t of stats) {
			const row = list.createDiv({ cls: "hd-weekday-row hd-trigger-row" });
			row.setAttrs({ role: "img", "aria-label": `${t.name}: on ${t.headacheDays} headache days; headache on ${pct(t.rateWith)} of days with it${t.rateWithout === null ? "" : ` and ${pct(t.rateWithout)} without`}` });
			row.createSpan({ cls: "hd-weekday-name", text: t.name });
			const bar = row.createDiv({ cls: "hd-weekday-bar" });
			bar.createDiv({ cls: "hd-weekday-fill" }).setCssProps({ "--hd-fill": pct(t.shareOfHeadache) });
			row.createSpan({ cls: "hd-weekday-value", text: pct(t.shareOfHeadache) });
		}
		const top = stats[0];
		if (top.rateWithout !== null) {
			trigCard.createDiv({ cls: "hd-muted", text: `On days with ${top.name}: headache ${pct(top.rateWith)} of the time, against ${pct(top.rateWithout)} on other logged days.` });
		}
	}

	// --- Pieces ---

	private mark(parent: HTMLElement, icon: string, cls = ""): void {
		setIcon(parent.createSpan({ cls: ["hd-mark", ...(cls ? [cls] : [])], attr: { "aria-hidden": "true" } }), icon);
	}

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
		// Without a valid choice of sections the block is the whole dashboard, header included.
		const picked = pickedSections(source);
		this.dashboard = new Dashboard(plugin, el, picked ?? parseSections(source), true, picked === null);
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
	if (status === "reported") return "pain";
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

/** Two periods are comparable when their share of logged days differs by less than a fifth. */
function comparable(a: MonthSummary, b: MonthSummary): boolean {
	if (!a.elapsed || !b.elapsed || !b.logged) return false;
	const ca = a.logged / a.elapsed;
	const cb = b.logged / b.elapsed;
	return Math.min(ca, cb) >= 0.8 * Math.max(ca, cb);
}

function pct(value: number): string {
	return `${Math.round(value * 100)}%`;
}

function signed(value: number, digits: number): string {
	const text = Math.abs(value).toFixed(digits);
	return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

/** A focusable element: every HTML and SVG element can take focus. */
type Focusable = Element & HTMLOrSVGElement;

/** Where the focused control is: its tag, label and which of the controls with that label it is. */
interface FocusKey {
	tag: string;
	label: string;
	index: number;
}

/** The focused control inside `root`, to find it again after a redraw. */
function focusKey(root: HTMLElement): FocusKey | null {
	const el = root.ownerDocument.activeElement;
	if (!el || el === root || !root.contains(el)) return null;
	const label = controlLabel(el);
	const index = sameControls(root, el.tagName, label).indexOf(el);
	return { tag: el.tagName, label, index: Math.max(0, index) };
}

function controlLabel(el: Element): string {
	return el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
}

function sameControls(root: HTMLElement, tag: string, label: string): Element[] {
	return Array.from(root.getElementsByTagName(tag)).filter(
		(el) => controlLabel(el) === label,
	);
}

function restoreFocus(root: HTMLElement, key: FocusKey): void {
	const all = sameControls(root, key.tag, key.label);
	let match = (all[key.index] ?? all[0]) as Focusable | undefined;
	// An arrow at the end of its range is disabled now: stay in its group.
	if (match?.matches(":disabled")) {
		const group = match.parentElement;
		match = group?.querySelector("button:not(:disabled)") ?? undefined;
	}
	match?.focus({ preventScroll: true });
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
