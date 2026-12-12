// The diary's rules, free of Obsidian so that tests can run them in Node.
// A day is one note; its properties are the record. A missing property means
// "unknown": the plugin never writes "no pain" or "no medication" on its own.

export const PAINS = ["none", "mild", "moderate", "severe"] as const;
export type Pain = (typeof PAINS)[number];

export const PAIN_LABELS: Record<Pain, string> = {
	none: "No pain",
	mild: "Mild",
	moderate: "Moderate",
	severe: "Severe",
};

export const MEDICATION_CLASSES = [
	"triptan",
	"simple-analgesic",
	"other",
] as const;
export type MedicationClass = (typeof MEDICATION_CLASSES)[number];

export const MEDICATION_CLASS_LABELS: Record<MedicationClass, string> = {
	triptan: "Triptan",
	"simple-analgesic": "Simple pain reliever",
	other: "Other",
};

export interface Medication {
	name: string;
	class: MedicationClass;
}

export interface DiarySettings {
	folder: string;
	medications: Medication[];
	triggers: string[];
}

export const DEFAULT_SETTINGS: DiarySettings = {
	folder: "headache-diary",
	medications: [
		{ name: "Sumatriptan", class: "triptan" },
		{ name: "Paracetamol", class: "simple-analgesic" },
		{ name: "Ibuprofen", class: "simple-analgesic" },
	],
	triggers: ["Stress", "Sleep", "Food", "Illness", "Dehydration"],
};

/** Property names in a day note. */
export const KEYS = {
	date: "date",
	pain: "pain",
	painEstimated: "pain_estimated",
	medicationStatus: "medication_status",
	medication: "medication",
	triggers: "triggers",
	headacheType: "headache_type",
} as const;

/**
 * The four quick choices, with the colours used across the diary:
 * green no pain, orange pain present, red severe, blue tension headache.
 * "Pain present" and "Tension" store pain: moderate; tension also stores
 * headache_type: tension. A hand-entered "mild" still reads as pain present.
 */
export const STATUSES = ["none", "pain", "severe", "tension"] as const;
export type Status = (typeof STATUSES)[number];
export type DayStatus = Status | "unknown";

export const STATUS_INFO: Record<DayStatus, { label: string; emoji: string; icon: string }> = {
	none: { label: "No pain", emoji: "🟢", icon: "circle" },
	pain: { label: "Pain present", emoji: "🟠", icon: "circle-dot" },
	severe: { label: "Severe pain", emoji: "🔴", icon: "diamond" },
	tension: { label: "Tension", emoji: "🔵", icon: "activity" },
	unknown: { label: "Not logged", emoji: "◌", icon: "circle-dashed" },
};

export function dayStatus(fm: Frontmatter): DayStatus {
	const pain = fm[KEYS.pain];
	if (!isPain(pain)) return "unknown";
	if (pain === "none") return "none";
	if (fm[KEYS.headacheType] === "tension") return "tension";
	return pain === "severe" ? "severe" : "pain";
}

/** Applies a quick choice. A choice other than tension clears a tension marker. */
export function setStatus(fm: Frontmatter, date: string, status: Status): void {
	if (status === "tension") {
		setPain(fm, date, "moderate");
		fm[KEYS.headacheType] = "tension";
		return;
	}
	const keepMild = status === "pain" && fm[KEYS.pain] === "mild";
	setPain(fm, date, status === "none" ? "none" : status === "severe" ? "severe" : keepMild ? "mild" : "moderate");
}

/** Back to unknown: pain and a tension marker go; other headache types stay. */
export function clearStatus(fm: Frontmatter, date: string): void {
	clearPain(fm, date);
	if (fm[KEYS.headacheType] === "tension") delete fm[KEYS.headacheType];
}

export type Frontmatter = Record<string, unknown>;

/** Settings read from disk, repaired to a valid shape. */
export function normalizeSettings(raw: unknown): DiarySettings {
	const data = isRecord(raw) ? raw : {};
	const folder =
		typeof data.folder === "string"
			? cleanFolder(data.folder)
			: DEFAULT_SETTINGS.folder;
	const seenMeds = new Set<string>();
	const medications = Array.isArray(data.medications)
		? data.medications.flatMap((m): Medication[] => {
				if (!isRecord(m) || typeof m.name !== "string" || !m.name.trim())
					return [];
				const key = m.name.trim().toLowerCase();
				if (seenMeds.has(key)) return [];
				seenMeds.add(key);
				const cls = MEDICATION_CLASSES.find((c) => c === m.class) ?? "other";
				return [{ name: m.name.trim(), class: cls }];
			})
		: DEFAULT_SETTINGS.medications.map((m) => ({ ...m }));
	const triggers = Array.isArray(data.triggers)
		? uniqueNames(
				data.triggers.filter((t): t is string => typeof t === "string"),
			)
		: [...DEFAULT_SETTINGS.triggers];
	return { folder: folder || DEFAULT_SETTINGS.folder, medications, triggers };
}

export function cleanFolder(folder: string): string {
	return folder
		.split("/")
		.map((part) => part.trim())
		.filter((part) => part && part !== "." && part !== "..")
		.join("/");
}

/** Names trimmed, empty ones dropped, duplicates (case-insensitive) removed. */
export function uniqueNames(names: string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const raw of names) {
		const name = raw.trim();
		const key = name.toLowerCase();
		if (!name || seen.has(key)) continue;
		seen.add(key);
		result.push(name);
	}
	return result;
}

export function dayPath(folder: string, date: string): string {
	const clean = cleanFolder(folder);
	return clean ? `${clean}/${date}.md` : `${date}.md`;
}

/** The local calendar day of `now` as YYYY-MM-DD. */
export function dateKey(now: Date): string {
	const y = String(now.getFullYear()).padStart(4, "0");
	const m = String(now.getMonth() + 1).padStart(2, "0");
	const d = String(now.getDate()).padStart(2, "0");
	return `${y}-${m}-${d}`;
}

/** True for an existing calendar date written as YYYY-MM-DD. */
export function isDateKey(value: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;
	const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
	const date = new Date(Date.UTC(y, m - 1, d));
	return (
		date.getUTCFullYear() === y &&
		date.getUTCMonth() === m - 1 &&
		date.getUTCDate() === d
	);
}

export function shiftDate(date: string, days: number): string {
	const [y, m, d] = date.split("-").map(Number);
	const shifted = new Date(Date.UTC(y, m - 1, d + days));
	return shifted.toISOString().slice(0, 10);
}

export function isPain(value: unknown): value is Pain {
	return (
		typeof value === "string" && (PAINS as readonly string[]).includes(value)
	);
}

/** The list stored under `key`, whatever shape a hand edit left it in. */
export function readList(fm: Frontmatter, key: string): string[] {
	const value = fm[key];
	if (Array.isArray(value))
		return value.filter(
			(v): v is string => typeof v === "string" && v.trim() !== "",
		);
	if (typeof value === "string" && value.trim()) return [value.trim()];
	return [];
}

export function hasItem(list: string[], name: string): boolean {
	const key = name.trim().toLowerCase();
	return list.some((item) => item.trim().toLowerCase() === key);
}

export function setPain(fm: Frontmatter, date: string, pain: Pain): void {
	fm[KEYS.date] = date;
	fm[KEYS.pain] = pain;
	delete fm[KEYS.painEstimated];
	if (fm[KEYS.headacheType] === "tension") delete fm[KEYS.headacheType];
}

/** Back to unknown pain. */
export function clearPain(fm: Frontmatter, date: string): void {
	fm[KEYS.date] = date;
	delete fm[KEYS.pain];
	delete fm[KEYS.painEstimated];
}

/** Undoes "no medication": back to unknown. */
export function clearNoMedication(fm: Frontmatter, date: string): void {
	fm[KEYS.date] = date;
	if (fm[KEYS.medicationStatus] === "none") delete fm[KEYS.medicationStatus];
}

/** Records that no medication was taken; clears any medication listed. */
export function setNoMedication(fm: Frontmatter, date: string): void {
	fm[KEYS.date] = date;
	fm[KEYS.medicationStatus] = "none";
	delete fm[KEYS.medication];
}

/**
 * Adds or removes one medication. Adding marks the day as "taken"; removing
 * the last one makes medication unknown again, never "none".
 */
export function toggleMedication(
	fm: Frontmatter,
	date: string,
	name: string,
	on?: boolean,
): void {
	fm[KEYS.date] = date;
	const list = toggled(readList(fm, KEYS.medication), name, on);
	if (list.length) {
		fm[KEYS.medication] = list;
		fm[KEYS.medicationStatus] = "taken";
	} else {
		delete fm[KEYS.medication];
		if (fm[KEYS.medicationStatus] === "taken") delete fm[KEYS.medicationStatus];
	}
}

export function toggleTrigger(
	fm: Frontmatter,
	date: string,
	name: string,
	on?: boolean,
): void {
	fm[KEYS.date] = date;
	const list = toggled(readList(fm, KEYS.triggers), name, on);
	if (list.length) fm[KEYS.triggers] = list;
	else delete fm[KEYS.triggers];
}

function toggled(list: string[], name: string, on?: boolean): string[] {
	const present = hasItem(list, name);
	const want = on ?? !present;
	if (want && !present) return [...list, name.trim()];
	if (!want && present)
		return list.filter(
			(item) => item.trim().toLowerCase() !== name.trim().toLowerCase(),
		);
	return list;
}

/** What a URI asks for, after validation. */
export interface UriLog {
	date: string;
	/** The quick choice, and the exact pain when the link named mild or moderate. */
	choice?: { status: Status; pain?: Pain };
	noMedication: boolean;
	medication: string[];
	triggers: string[];
}

export type UriResult =
	| { kind: "open"; date: string }
	| { kind: "log"; log: UriLog }
	| { kind: "error"; message: string };

/**
 * Reads obsidian://headache-diary?pain=severe&medication=Sumatriptan&trigger=Sleep&date=2026-12-12.
 * Without anything to log it asks to open the quick log for that date.
 * Medication and trigger names may be comma-separated; `medication=none` records no medication.
 */
export function parseUri(
	params: Record<string, string | undefined>,
	today: string,
): UriResult {
	const date = (params.date ?? "").trim() || today;
	if (!isDateKey(date))
		return {
			kind: "error",
			message: `"${date}" is not a date (use YYYY-MM-DD).`,
		};
	if (date > today)
		return { kind: "error", message: "A day in the future cannot be logged." };

	const painRaw = (params.pain ?? "").trim().toLowerCase();
	const choice = painRaw ? URI_PAIN.get(painRaw) : undefined;
	if (painRaw && !choice) {
		return {
			kind: "error",
			message: `Unknown pain "${painRaw}". Use none, pain, severe or tension (or mild, moderate).`,
		};
	}
	const medication = splitNames(params.medication);
	const mentionsNone = medication.some((name) => name.toLowerCase() === "none");
	if (mentionsNone && medication.length > 1) {
		return { kind: "error", message: "Use medication=none on its own, or list what you took." };
	}
	const noMedication = mentionsNone;
	const triggers = splitNames(params.trigger ?? params.triggers);
	const log: UriLog = {
		date,
		choice,
		noMedication,
		medication: noMedication ? [] : medication,
		triggers,
	};
	if (
		!log.choice &&
		!log.noMedication &&
		!log.medication.length &&
		!log.triggers.length
	)
		return { kind: "open", date };
	return { kind: "log", log };
}

const URI_PAIN = new Map<string, { status: Status; pain?: Pain }>([
	["none", { status: "none" }],
	["pain", { status: "pain" }],
	["present", { status: "pain" }],
	["mild", { status: "pain", pain: "mild" }],
	["moderate", { status: "pain", pain: "moderate" }],
	["severe", { status: "severe" }],
	["tension", { status: "tension" }],
]);

export function applyUriLog(fm: Frontmatter, log: UriLog): void {
	if (log.choice?.pain) setPain(fm, log.date, log.choice.pain);
	else if (log.choice) setStatus(fm, log.date, log.choice.status);
	if (log.noMedication) setNoMedication(fm, log.date);
	for (const name of log.medication) toggleMedication(fm, log.date, name, true);
	for (const name of log.triggers) toggleTrigger(fm, log.date, name, true);
}

/** A short confirmation such as "Severe pain, Sumatriptan, Sleep". */
export function describeUriLog(log: UriLog): string {
	const parts: string[] = [];
	if (log.choice?.pain) parts.push(`${PAIN_LABELS[log.choice.pain]} pain`);
	else if (log.choice) parts.push(STATUS_INFO[log.choice.status].label);
	if (log.noMedication) parts.push("No medication");
	parts.push(...log.medication, ...log.triggers);
	return parts.join(", ");
}

function splitNames(value: string | undefined): string[] {
	return uniqueNames((value ?? "").split(","));
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
