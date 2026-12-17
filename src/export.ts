// The diary export for a doctor visit, free of Obsidian: a Markdown summary
// and a CSV with one row per day. A day without a pain entry is exported as
// unknown, never as pain-free; medication is counted in days, never in doses.
import {
	cleanFolder,
	dayStatus,
	isDateKey,
	KEYS,
	MEDICATION_CLASS_LABELS,
	MEDICATION_CLASSES,
	isPain,
	readList,
	STATUS_INFO,
	type DayStatus,
	type Frontmatter,
	type Medication,
	type MedicationClass,
} from "./diary.ts";
import { medicationClasses } from "./overview.ts";
import { addDays, daysBetween, daysInMonth, isHeadache, isLogged, monthOf } from "./stats.ts";

export const EXPORT_FOLDER = "exports";
/** A period longer than ten years is almost certainly a typo. */
export const MAX_EXPORT_DAYS = 3660;

/** The `acute_effect` values from the design; anything else is exported as written. */
export const ACUTE_EFFECT_LABELS: Record<string, string> = {
	"stayed-away": "Stayed away",
	"came-back": "Came back",
	"did-not-ease": "Did not ease",
	unknown: "Unknown",
};

/** ICHD-3 reference thresholds for medication overuse, in days per month. */
export const ICHD3_DAYS_PER_MONTH: Partial<Record<MedicationClass, number>> = {
	triptan: 10,
	"simple-analgesic": 15,
};

export interface ExportDay {
	date: string;
	/** True when the day has a pain entry (or a headache without a level). */
	logged: boolean;
	status: DayStatus;
	/** none, mild, moderate, severe, or unknown. */
	pain: string;
	/** taken, none, or unknown: unreported medication is never "none". */
	medicationStatus: "taken" | "none" | "unknown";
	medication: string[];
	classes: MedicationClass[];
	/** The acute effect as written, or unknown. */
	acuteEffect: string;
	triggers: string[];
}

export type PeriodCheck = { ok: true; days: number } | { ok: false; message: string };

/** Validates a period; both ends are included. */
export function checkPeriod(start: string, end: string, today: string): PeriodCheck {
	if (!isDateKey(start)) return { ok: false, message: "Choose a start date." };
	if (!isDateKey(end)) return { ok: false, message: "Choose an end date." };
	if (start > end) return { ok: false, message: "The start date is after the end date." };
	if (end > today) return { ok: false, message: "Choose an end date up to today." };
	const days = daysBetween(start, end) + 1;
	if (days > MAX_EXPORT_DAYS) return { ok: false, message: "Choose a period of at most ten years." };
	return { ok: true, days };
}

/** One day of the export; `fm` is undefined when the day has no note. */
export function exportDay(date: string, fm: Frontmatter | undefined, medications: Medication[]): ExportDay {
	const data = fm ?? {};
	const status = dayStatus(data);
	const pain = data[KEYS.pain];
	const medication = readList(data, KEYS.medication);
	const reported = data[KEYS.medicationStatus];
	const medicationStatus = medication.length || reported === "taken" ? "taken" : reported === "none" ? "none" : "unknown";
	const effect = data.acute_effect;
	return {
		date,
		logged: isLogged(status),
		status,
		pain: isPain(pain) ? pain : "unknown",
		medicationStatus,
		medication,
		classes: medicationClasses(data, medications),
		acuteEffect: typeof effect === "string" && effect.trim() ? effect.trim() : "unknown",
		triggers: readList(data, KEYS.triggers),
	};
}

/** Every day from `start` to `end`, both included. */
export function exportDays(
	start: string,
	end: string,
	notes: Map<string, Frontmatter>,
	medications: Medication[],
): ExportDay[] {
	const days: ExportDay[] = [];
	for (let date = start; date <= end; date = addDays(date, 1)) days.push(exportDay(date, notes.get(date), medications));
	return days;
}

export const CSV_COLUMNS = [
	"date",
	"logged",
	"status",
	"pain",
	"medication_status",
	"medication",
	"medication_classes",
	"acute_effect",
	"triggers",
] as const;

/**
 * A CSV cell: quoted when needed, and text that a spreadsheet would run as a
 * formula (=, +, -, @) gets a leading apostrophe.
 */
export function csvCell(value: string): string {
	const safe = /^\s*[=+\-@]/.test(value) || /^[\t\r]/.test(value) ? `'${value}` : value;
	return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * The CSV, one row per day, with CRLF line endings as RFC 4180 asks and a
 * byte order mark so spreadsheets read accented names as UTF-8.
 * The effect of acute medication is empty on days without medication taken.
 */
export function exportCsv(days: ExportDay[]): string {
	const rows = days.map((day) => [
		day.date,
		day.logged ? "yes" : "no",
		STATUS_INFO[day.status].label,
		day.pain,
		day.medicationStatus,
		day.medication.join("; "),
		day.classes.join("; "),
		day.medicationStatus === "taken" ? day.acuteEffect : "",
		day.triggers.join("; "),
	]);
	return "\ufeff" + [[...CSV_COLUMNS], ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export interface MonthMedication {
	month: string;
	/** Days of this month inside the period. */
	days: number;
	/** True when the period covers the whole month. */
	whole: boolean;
	logged: number;
	/** Days with any medication taken. */
	medication: number;
	byClass: Record<MedicationClass, number>;
}

export interface ExportSummary {
	start: string;
	end: string;
	days: number;
	logged: number;
	unknown: number;
	painFree: number;
	headache: number;
	severe: number;
	tension: number;
	/** Headache without a pain level. */
	reported: number;
	medication: number;
	noMedication: number;
	medicationUnknown: number;
	byClass: Record<MedicationClass, number>;
	months: MonthMedication[];
	/** Days per trigger, most frequent first. */
	triggers: [string, number][];
	/** Days per acute effect, on days with medication. */
	acuteEffects: [string, number][];
}

const zeroClasses = (): Record<MedicationClass, number> => ({ triptan: 0, "simple-analgesic": 0, other: 0 });

export function summarize(days: ExportDay[]): ExportSummary {
	const summary: ExportSummary = {
		start: days[0]?.date ?? "",
		end: days[days.length - 1]?.date ?? "",
		days: days.length,
		logged: 0,
		unknown: 0,
		painFree: 0,
		headache: 0,
		severe: 0,
		tension: 0,
		reported: 0,
		medication: 0,
		noMedication: 0,
		medicationUnknown: 0,
		byClass: zeroClasses(),
		months: [],
		triggers: [],
		acuteEffects: [],
	};
	const months = new Map<string, MonthMedication>();
	const triggers = new Map<string, { name: string; days: number }>();
	const effects = new Map<string, number>();
	for (const day of days) {
		if (day.logged) summary.logged++;
		else summary.unknown++;
		if (day.status === "none") summary.painFree++;
		if (isHeadache(day.status)) summary.headache++;
		if (day.status === "severe") summary.severe++;
		if (day.status === "tension") summary.tension++;
		if (day.status === "reported") summary.reported++;
		if (day.medicationStatus === "taken") summary.medication++;
		else if (day.medicationStatus === "none") summary.noMedication++;
		else summary.medicationUnknown++;
		for (const cls of day.classes) summary.byClass[cls]++;

		const key = monthOf(day.date);
		let month = months.get(key);
		if (!month) {
			month = { month: key, days: 0, whole: false, logged: 0, medication: 0, byClass: zeroClasses() };
			months.set(key, month);
		}
		month.days++;
		if (day.logged) month.logged++;
		if (day.medicationStatus === "taken") month.medication++;
		for (const cls of day.classes) month.byClass[cls]++;

		const seen = new Set<string>();
		for (const raw of day.triggers) {
			const name = raw.trim();
			const key = name.toLowerCase();
			if (seen.has(key)) continue;
			seen.add(key);
			const entry = triggers.get(key) ?? { name, days: 0 };
			entry.days++;
			triggers.set(key, entry);
		}
		if (day.medicationStatus === "taken") effects.set(day.acuteEffect, (effects.get(day.acuteEffect) ?? 0) + 1);
	}
	for (const month of months.values()) month.whole = month.days === daysInMonth(month.month);
	summary.months = [...months.values()];
	summary.triggers = [...triggers.values()]
		.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name))
		.map((t) => [t.name, t.days]);
	summary.acuteEffects = [...effects.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	return summary;
}

/**
 * Text for a Markdown table cell: escaped so names never become tags, links,
 * embeds or formatting in a file meant to be shared.
 */
function cell(value: string): string {
	return value.replace(/\s*[\r\n]+\s*/g, " ").replace(/[\\|[\]#!*_`<>~=$%^]/g, "\\$&") || "—";
}

function table(head: string[], rows: string[][]): string[] {
	return [
		`| ${head.join(" | ")} |`,
		`| ${head.map(() => "---").join(" | ")} |`,
		...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
	];
}

const effectLabel = (value: string): string => ACUTE_EFFECT_LABELS[value] ?? value;

/** The Markdown summary: counts, medication days per class and month, and the days one by one. */
export function exportMarkdown(days: ExportDay[], created: string, csvName: string, extra: Record<string, string> = {}): string {
	const s = summarize(days);
	const props = Object.entries(extra).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
	const lines: string[] = [
		...(props.length ? ["---", ...props, "---", ""] : []),
		`# Headache diary ${s.start} to ${s.end}`,
		"",
		`Exported on ${created} from the Headache Diary plugin. One row per day is in [[${csvName}]].`,
		"",
		"A day without a pain entry is **not logged**: it is unknown, not pain-free. Medication is counted in days, not doses; a day without a medication entry is unknown, not a day without medication.",
		"",
		"## Days",
		"",
		...table(
			["", "Days"],
			[
				["Days in the period", String(s.days)],
				["Logged", String(s.logged)],
				["Not logged (unknown)", String(s.unknown)],
				["No pain", String(s.painFree)],
				["Headache", String(s.headache)],
				["– of which severe", String(s.severe)],
				["– of which tension", String(s.tension)],
				["– of which level unknown", String(s.reported)],
			],
		),
		"",
		"## Medication",
		"",
		...table(
			["", "Days"],
			[
				["Medication taken", String(s.medication)],
				["No medication", String(s.noMedication)],
				["Not reported (unknown)", String(s.medicationUnknown)],
				...MEDICATION_CLASSES.map((cls) => [MEDICATION_CLASS_LABELS[cls], String(s.byClass[cls])]),
			],
		),
		"",
		"### Medication days per month",
		"",
		...table(
			["Month", "Days in period", "Logged", "Medication", ...MEDICATION_CLASSES.map((cls) => MEDICATION_CLASS_LABELS[cls])],
			s.months.map((m) => [
				m.whole ? m.month : `${m.month} (partial)`,
				String(m.days),
				String(m.logged),
				String(m.medication),
				...MEDICATION_CLASSES.map((cls) => String(m.byClass[cls])),
			]),
		),
		"",
		`Reference (ICHD-3, for information only): the criteria for medication-overuse headache include triptans on ${ICHD3_DAYS_PER_MONTH.triptan} or more days a month, or simple pain relievers on ${ICHD3_DAYS_PER_MONTH["simple-analgesic"]} or more days a month, for more than three months. This export makes no diagnosis and gives no advice.`,
	];
	if (s.acuteEffects.length) {
		lines.push("", "### Effect of acute medication", "", ...table(["Effect", "Days"], s.acuteEffects.map(([effect, n]) => [effectLabel(effect), String(n)])));
	}
	if (s.triggers.length) {
		lines.push("", "## Triggers", "", ...table(["Trigger", "Days"], s.triggers.map(([name, n]) => [name, String(n)])));
	}
	lines.push(
		"",
		"## Day by day",
		"",
		...table(
			["Date", "Status", "Medication", "Effect", "Triggers"],
			days.map((day) => [
				day.date,
				STATUS_INFO[day.status].label,
				day.medicationStatus === "taken"
					? day.medication.join(", ") || "Taken"
					: day.medicationStatus === "none"
						? "None"
						: "Unknown",
				day.medicationStatus === "taken" ? effectLabel(day.acuteEffect) : "",
				day.triggers.join(", "),
			]),
		),
		"",
	);
	return lines.join("\n");
}

/** The base path of an export, without extension: `<folder>/exports/headache-diary-<start>-to-<end>`. */
export function exportBase(folder: string, start: string, end: string): string {
	const clean = cleanFolder(folder);
	const name = `headache-diary-${start}-to-${end}`;
	return clean ? `${clean}/${EXPORT_FOLDER}/${name}` : `${EXPORT_FOLDER}/${name}`;
}

/**
 * The first base for which neither the .md nor the .csv exists: the base
 * itself, then `<base> 2`, `<base> 3` and so on. An export never overwrites.
 */
export function freeBase(base: string, exists: (path: string) => boolean): string {
	for (let n = 1; ; n++) {
		const candidate = n === 1 ? base : `${base} ${n}`;
		if (!exists(`${candidate}.md`) && !exists(`${candidate}.csv`)) return candidate;
	}
}
