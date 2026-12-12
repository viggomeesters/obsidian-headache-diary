// The dashboard's numbers, free of Obsidian. Every count is a number of days.
// A day without a valid pain entry is "not logged": it never counts as pain-free.
import {
	dayStatus,
	KEYS,
	readList,
	type DayStatus,
	type Frontmatter,
	type Medication,
	type MedicationClass,
} from "./diary.ts";
import { medicationClasses } from "./overview.ts";

export interface DayRecord {
	date: string;
	status: DayStatus;
	/** Medication taken (medication_status: taken, or medication listed). */
	medication: boolean;
	classes: MedicationClass[];
	triggers: string[];
	/** Number of notes in the day's Notes section. */
	notes: number;
}

/** All day records by date (YYYY-MM-DD). */
export type Diary = Map<string, DayRecord>;

export function toRecord(date: string, fm: Frontmatter, medications: Medication[], notes = 0): DayRecord {
	const listed = readList(fm, KEYS.medication).length > 0;
	return {
		date,
		status: dayStatus(fm),
		medication: fm[KEYS.medicationStatus] === "taken" || listed,
		classes: medicationClasses(fm, medications),
		triggers: readList(fm, KEYS.triggers),
		notes,
	};
}

export const isHeadache = (status: DayStatus): boolean =>
	status === "pain" || status === "severe" || status === "tension" || status === "reported";
export const isLogged = (status: DayStatus): boolean => status !== "unknown";

// --- Dates, all in UTC so that daylight saving never shifts a day. ---

function utc(date: string): number {
	const [y, m, d] = date.split("-").map(Number);
	return Date.UTC(y, m - 1, d);
}

function key(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

const DAY = 86_400_000;

export function addDays(date: string, days: number): string {
	return key(utc(date) + days * DAY);
}

export function daysBetween(from: string, to: string): number {
	return Math.round((utc(to) - utc(from)) / DAY);
}

/** Monday = 0 … Sunday = 6. */
export function weekday(date: string): number {
	return (new Date(utc(date)).getUTCDay() + 6) % 7;
}

export function monthOf(date: string): string {
	return date.slice(0, 7);
}

export function addMonths(month: string, months: number): string {
	const [y, m] = month.split("-").map(Number);
	const index = y * 12 + (m - 1) + months;
	return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function daysInMonth(month: string): number {
	const [y, m] = month.split("-").map(Number);
	return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthDays(month: string): string[] {
	return Array.from(
		{ length: daysInMonth(month) },
		(_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
	);
}

// --- Month summaries ---

export interface MonthSummary {
	month: string;
	/** Days of the month up to and including today. */
	elapsed: number;
	logged: number;
	painFree: number;
	headache: number;
	severe: number;
	/** Headache days that were not severe: pain present and tension. */
	nonSevere: number;
	tension: number;
	medication: number;
	triptan: number;
	analgesic: number;
}

export function monthSummary(
	diary: Diary,
	month: string,
	today: string,
): MonthSummary {
	const summary: MonthSummary = {
		month,
		elapsed: 0,
		logged: 0,
		painFree: 0,
		headache: 0,
		severe: 0,
		nonSevere: 0,
		tension: 0,
		medication: 0,
		triptan: 0,
		analgesic: 0,
	};
	for (const date of monthDays(month)) {
		if (date > today) break;
		summary.elapsed++;
		const day = diary.get(date);
		if (!day) continue;
		if (isLogged(day.status)) summary.logged++;
		if (day.status === "none") summary.painFree++;
		if (isHeadache(day.status)) summary.headache++;
		if (day.status === "severe") summary.severe++;
		else if (isHeadache(day.status)) summary.nonSevere++;
		if (day.status === "tension") summary.tension++;
		if (day.medication) summary.medication++;
		if (day.classes.includes("triptan")) summary.triptan++;
		if (day.classes.includes("simple-analgesic")) summary.analgesic++;
	}
	return summary;
}

/** `count` months ending with `last`, oldest first. */
export function monthSeries(
	diary: Diary,
	last: string,
	count: number,
	today: string,
): MonthSummary[] {
	return Array.from({ length: count }, (_, i) =>
		monthSummary(diary, addMonths(last, i - count + 1), today),
	);
}

// --- Streaks and recency ---

/** Days since the most recent headache day up to today; null when there is none. */
export function daysSinceHeadache(diary: Diary, today: string): number | null {
	let latest: string | null = null;
	for (const day of diary.values()) {
		if (
			day.date <= today &&
			isHeadache(day.status) &&
			(!latest || day.date > latest)
		)
			latest = day.date;
	}
	return latest ? daysBetween(latest, today) : null;
}

export interface Streaks {
	/** Consecutive pain-free days ending today, or yesterday while today is not logged yet. */
	current: number;
	longest: number;
	longestEnd: string | null;
}

/** Runs of logged pain-free days; a day that is not logged ends a run. */
export function painFreeStreaks(diary: Diary, today: string): Streaks {
	const dates = [...diary.values()]
		.filter((d) => d.status === "none" && d.date <= today)
		.map((d) => d.date)
		.sort();
	let longest = 0;
	let longestEnd: string | null = null;
	let run = 0;
	let previous: string | null = null;
	for (const date of dates) {
		run = previous && daysBetween(previous, date) === 1 ? run + 1 : 1;
		if (run > longest) {
			longest = run;
			longestEnd = date;
		}
		previous = date;
	}
	let current = 0;
	let cursor =
		diary.get(today)?.status === "none"
			? today
			: isLogged(diary.get(today)?.status ?? "unknown")
				? null
				: addDays(today, -1);
	while (cursor && diary.get(cursor)?.status === "none") {
		current++;
		cursor = addDays(cursor, -1);
	}
	return { current, longest, longestEnd };
}

// --- Weekdays and trend ---

export interface WeekdayShare {
	/** Monday = 0 … Sunday = 6. */
	weekday: number;
	logged: number;
	headache: number;
	/** headache / logged, or null when nothing was logged on that weekday. */
	share: number | null;
}

export function weekdayShares(
	diary: Diary,
	from: string,
	to: string,
): WeekdayShare[] {
	const rows: WeekdayShare[] = Array.from({ length: 7 }, (_, weekdayIndex) => ({
		weekday: weekdayIndex,
		logged: 0,
		headache: 0,
		share: null,
	}));
	for (const day of diary.values()) {
		if (day.date < from || day.date > to || !isLogged(day.status)) continue;
		const row = rows[weekday(day.date)];
		row.logged++;
		if (isHeadache(day.status)) row.headache++;
	}
	for (const row of rows)
		row.share = row.logged ? row.headache / row.logged : null;
	return rows;
}

export interface Trend {
	/** Average headache days per month over the full months in the series. */
	average: number | null;
	/** Average of the last three full months minus the three before; null without six full months. */
	change: number | null;
	last3: number | null;
}

/**
 * Full months only: the running month would pull every average down. The two
 * three-month windows are the calendar months right before the running month;
 * a window with a month that has nothing logged gives no comparison.
 */
export function trend(series: MonthSummary[], today: string): Trend {
	const full = series.filter((m) => addMonths(m.month, 1) <= monthOf(today));
	const logged = full.filter((m) => m.logged > 0);
	const avg = (list: MonthSummary[]) => (list.length ? list.reduce((sum, m) => sum + m.headache, 0) / list.length : null);
	const window = (list: MonthSummary[]) => (list.length === 3 && list.every((m) => m.logged > 0) ? avg(list) : null);
	const last3 = window(full.slice(-3));
	const before = full.length >= 6 ? window(full.slice(-6, -3)) : null;
	return {
		average: avg(logged),
		last3,
		change: last3 !== null && before !== null ? last3 - before : null,
	};
}

/** The first date in the diary, for the year picker. */
export function firstDate(diary: Diary): string | null {
	let first: string | null = null;
	for (const date of diary.keys()) if (!first || date < first) first = date;
	return first;
}

// --- Triggers ---

export interface TriggerStat {
	name: string;
	/** Logged days that list the trigger. */
	days: number;
	/** Of those, days with a headache. */
	headacheDays: number;
	/** Share of all headache days in the period that list the trigger. */
	shareOfHeadache: number;
	/** Headache rate on logged days with the trigger, and without it. */
	rateWith: number;
	rateWithout: number | null;
}

/** Triggers on logged days in the period, most frequent on headache days first. */
export function triggerStats(diary: Diary, from: string, to: string): TriggerStat[] {
	const days = [...diary.values()].filter((d) => d.date >= from && d.date <= to && isLogged(d.status));
	const headacheTotal = days.filter((d) => isHeadache(d.status)).length;
	const names = new Map<string, string>();
	for (const day of days) for (const t of day.triggers) if (!names.has(t.trim().toLowerCase())) names.set(t.trim().toLowerCase(), t.trim());
	const stats: TriggerStat[] = [];
	for (const [key, name] of names) {
		const has = (d: DayRecord) => d.triggers.some((t) => t.trim().toLowerCase() === key);
		const withT = days.filter(has);
		const without = days.filter((d) => !has(d));
		const headacheWith = withT.filter((d) => isHeadache(d.status)).length;
		stats.push({
			name,
			days: withT.length,
			headacheDays: headacheWith,
			shareOfHeadache: headacheTotal ? headacheWith / headacheTotal : 0,
			rateWith: withT.length ? headacheWith / withT.length : 0,
			rateWithout: without.length ? without.filter((d) => isHeadache(d.status)).length / without.length : null,
		});
	}
	return stats.sort((a, b) => b.headacheDays - a.headacheDays || b.days - a.days || a.name.localeCompare(b.name));
}

// --- Episodes ---

export interface Episode {
	start: string;
	end: string;
	/** Days in a row with a headache. */
	length: number;
	severe: boolean;
}

/** Consecutive headache days form one episode; a day without a headache or not logged ends it. */
export function episodes(diary: Diary, from: string, to: string): Episode[] {
	const dates = [...diary.values()]
		.filter((d) => d.date >= from && d.date <= to && isHeadache(d.status))
		.sort((a, b) => a.date.localeCompare(b.date));
	const list: Episode[] = [];
	for (const day of dates) {
		const last = list[list.length - 1];
		if (last && daysBetween(last.end, day.date) === 1) {
			last.end = day.date;
			last.length++;
			last.severe ||= day.status === "severe";
		} else list.push({ start: day.date, end: day.date, length: 1, severe: day.status === "severe" });
	}
	return list;
}

export interface EpisodeSummary {
	count: number;
	averageLength: number | null;
	longest: Episode | null;
	/** Episodes of two days or more. */
	multiDay: number;
}

export function summarizeEpisodes(list: Episode[]): EpisodeSummary {
	if (!list.length) return { count: 0, averageLength: null, longest: null, multiDay: 0 };
	const longest = list.reduce((a, b) => (b.length > a.length ? b : a));
	return {
		count: list.length,
		averageLength: list.reduce((n, e) => n + e.length, 0) / list.length,
		longest,
		multiDay: list.filter((e) => e.length > 1).length,
	};
}

// --- Years ---

/** A whole year (or the part up to `until`) summed like a month; `month` holds the year. */
export function yearSummary(diary: Diary, year: number, until: string): MonthSummary {
	const label = String(year).padStart(4, "0");
	const total = monthSummary(diary, `${label}-01`, until);
	total.month = label;
	for (let m = 2; m <= 12; m++) {
		const s = monthSummary(diary, `${label}-${String(m).padStart(2, "0")}`, until);
		for (const key of ["elapsed", "logged", "painFree", "headache", "severe", "nonSevere", "tension", "medication", "triptan", "analgesic"] as const) {
			total[key] += s[key];
		}
	}
	return total;
}

/** The same calendar day one year earlier; 29 February becomes 28 February. */
export function sameDayLastYear(date: string): string {
	const [y, m, d] = date.split("-");
	const year = String(Number(y) - 1).padStart(4, "0");
	const day = m === "02" && d === "29" ? "28" : d;
	return `${year}-${m}-${day}`;
}
