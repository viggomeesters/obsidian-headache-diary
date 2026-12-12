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
}

/** All day records by date (YYYY-MM-DD). */
export type Diary = Map<string, DayRecord>;

export function toRecord(
	date: string,
	fm: Frontmatter,
	medications: Medication[],
): DayRecord {
	const listed = readList(fm, KEYS.medication).length > 0;
	return {
		date,
		status: dayStatus(fm),
		medication: fm[KEYS.medicationStatus] === "taken" || listed,
		classes: medicationClasses(fm, medications),
	};
}

export const isHeadache = (status: DayStatus): boolean =>
	status === "pain" || status === "severe" || status === "tension";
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
