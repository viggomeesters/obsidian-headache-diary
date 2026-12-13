// A registration: the day as logged at one moment (pain, medication, triggers)
// plus an optional note, written as one Activity bubble.
import { readBubbles, type ActivityStyle } from "./activity.ts";
import {
	dayStatus,
	KEYS,
	readList,
	STATUS_INFO,
	type Frontmatter,
} from "./diary.ts";
import type { DayNote } from "./notes.ts";

/** `🟠 Pain present · Medication: Rizatriptan · Triggers: Stress`: always one line. */
export function summaryLine(fm: Frontmatter): string {
	const info = STATUS_INFO[dayStatus(fm)];
	const parts = [`${info.emoji} ${info.label}`];
	const medication = readList(fm, KEYS.medication);
	if (medication.length) parts.push(`Medication: ${medication.join(", ")}`);
	else if (fm[KEYS.medicationStatus] === "none") parts.push("Medication: none");
	const triggers = readList(fm, KEYS.triggers);
	if (triggers.length) parts.push(`Triggers: ${triggers.join(", ")}`);
	return parts.join(" · ").replace(/\s*\n\s*/g, " ");
}

/** The bubble text: the summary, then the note as typed (line breaks kept). */
export function registrationText(fm: Frontmatter, note: string): string {
	const text = note.trim();
	return text ? `${summaryLine(fm)}\n\n${text}` : summaryLine(fm);
}

/** A summary line written by this plugin: it starts with one of the status emoji and label. */
function isSummary(line: string): boolean {
	return Object.values(STATUS_INFO).some((info) =>
		line.startsWith(`${info.emoji} ${info.label}`),
	);
}

/** `🟠 Pain present` for a status label written by the old Notes list, or the label as it was. */
export function statusSummary(label: string): string {
	const info = Object.values(STATUS_INFO).find((i) => i.label === label);
	return info ? `${info.emoji} ${label}` : label;
}

/** The bubbles of a day as notes: the summary as status, the rest as text. */
export function bubbleNotes(
	style: ActivityStyle,
	content: string,
	date: string,
): DayNote[] {
	return readBubbles(style, content).map((bubble) => {
		const lines = bubble.text.split("\n");
		const summary = lines.length && isSummary(lines[0]) ? lines[0] : null;
		const text = (summary ? lines.slice(1) : lines).join("\n").trim();
		const when =
			bubble.date && bubble.date !== date
				? `${bubble.date} ${bubble.time ?? ""}`.trim()
				: bubble.time;
		return { time: when, status: summary, text };
	});
}
