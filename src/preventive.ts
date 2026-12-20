// Preventive medication: one Bubble Vault event per change, a package
// `<dossier>/YYYYMMDD-headache-regimen/YYYYMMDD-headache-regimen.md` with
// category `headache-regimen`, change (start, dose, stop), medication and dose.
// A change is not a daily intake. Notes from before (`<folder>/preventive/YYYY-MM-DD.md`)
// are still read; new changes are never written there.
import { SOURCE, type ActivityStyle } from "./activity.ts";
import { isDateKey, type Frontmatter } from "./diary.ts";
import { backTarget, eventHeader } from "./events.ts";

/** The folder of the loose notes that earlier versions wrote; read only. */
export const PREVENTIVE_FOLDER = "preventive";
/** The event name in the package path, and the `category` that marks a note as a regimen change. */
export const REGIMEN_NAME = "headache-regimen";
export const REGIMEN_CATEGORY = "headache-regimen";
export const CHANGES = ["start", "dose", "stop"] as const;
export type Change = (typeof CHANGES)[number];

export interface RegimenChange {
	date: string;
	change: Change;
	medication: string;
	dose: string;
}

export function toChange(date: string, fm: Frontmatter): RegimenChange | null {
	const change = CHANGES.find((c) => c === fm.change);
	const medication = typeof fm.medication === "string" ? fm.medication.trim() : "";
	if (!isDateKey(date) || !change || !medication) return null;
	const dose = typeof fm.dose === "string" || typeof fm.dose === "number" ? String(fm.dose).trim() : "";
	return { date, change, medication, dose };
}

/** The preventive medication in use on `date`: the latest change per medication that is not a stop. */
export function regimenOn(changes: RegimenChange[], date: string): RegimenChange[] {
	const latest = new Map<string, RegimenChange>();
	for (const c of [...changes].sort((a, b) => a.date.localeCompare(b.date))) {
		if (c.date > date) break;
		latest.set(c.medication.toLowerCase(), c);
	}
	return [...latest.values()].filter((c) => c.change !== "stop");
}

export function describeChange(c: RegimenChange): string {
	if (c.change === "stop") return `${c.medication} stopped`;
	if (c.change === "start") return `${c.medication} started${c.dose ? ` (${c.dose})` : ""}`;
	return `${c.medication} ${c.dose || "dose changed"}`;
}

/** The change an event note holds, recognized by its `category` (never by its folder), or null. */
export function regimenFromEvent(fm: Frontmatter): RegimenChange | null {
	if (fm.category !== REGIMEN_CATEGORY) return null;
	const date = typeof fm.date === "string" ? fm.date : typeof fm.event_date === "string" ? fm.event_date : "";
	return toChange(date, fm);
}

/** The event title of a change. */
export function regimenTitle(date: string): string {
	return `Headache regimen change ${date}`;
}

const q = (value: string): string => JSON.stringify(value);

/**
 * The note of a change as an event: event properties first, then the change,
 * the user's extra properties (never `type` or `category`), the title,
 * navigation and owner block, and the change as text under `##`.
 * `folder` is the dossier, `pkg` the package folder, `base` the vault on disk
 * (null on mobile: no Finder button).
 */
export function regimenNote(
	c: RegimenChange,
	style: ActivityStyle,
	folder: string,
	pkg: string,
	base: string | null,
	status: string,
	today: string,
	extra: Record<string, string> = {},
): string {
	const owner = backTarget(folder).split("/").pop() ?? "";
	const lines = [
		"type: event",
		`category: ${REGIMEN_CATEGORY}`,
		`created: ${c.date}`,
		`event_date: ${c.date}`,
		`source: ${q(SOURCE)}`,
		`activity_contract: ${q(style.activityContract)}`,
		"cssclasses:",
		...style.eventCssclasses.map((k) => `  - ${q(k)}`),
		"wiki_status: processed",
		`wiki_processed_on: ${today}`,
		`wiki_target: ${q(`[[${owner}]]`)}`,
		`date: ${c.date}`,
		`change: ${c.change}`,
		`medication: ${q(c.medication)}`,
	];
	if (c.dose) lines.push(`dose: ${q(c.dose)}`);
	const owned = ["type", "category", "created", "event_date", "source", "activity_contract", "cssclasses", "date", "change", "medication", "dose", "wiki_status", "wiki_processed_on", "wiki_target"];
	for (const [key, value] of Object.entries(extra)) if (!owned.includes(key.toLowerCase())) lines.push(`${key}: ${q(value)}`);
	const header = eventHeader(style, folder, pkg, c.date, base, status, regimenTitle(c.date));
	return `---\n${lines.join("\n")}\n---\n\n${header}\n## Change\n\n${describeChange(c)}\n`;
}
