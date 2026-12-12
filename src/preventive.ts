// Preventive medication: one note per change in <folder>/preventive/YYYY-MM-DD.md,
// with change (start, dose, stop), medication and dose. A change is not a daily intake.
import { isDateKey, type Frontmatter } from "./diary.ts";

export const PREVENTIVE_FOLDER = "preventive";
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

export function preventiveNote(c: RegimenChange, extra: Record<string, string> = {}): string {
	const lines = [`date: ${c.date}`, `change: ${c.change}`, `medication: ${JSON.stringify(c.medication)}`];
	if (c.dose) lines.push(`dose: ${JSON.stringify(c.dose)}`);
	for (const [key, value] of Object.entries(extra)) lines.push(`${key}: ${JSON.stringify(value)}`);
	return `---\n${lines.join("\n")}\n---\n`;
}
