// Moves a day note to the Activity format: one bubble with the day's summary
// (time unknown) and one bubble per line of the old Notes list, with its own time.
import { addBubble, type ActivityStyle } from "./activity.ts";
import type { Frontmatter } from "./diary.ts";
import { NOTES_HEADING, readNotes } from "./notes.ts";
import { statusSummary, summaryLine } from "./registration.ts";

export type Migration =
	| { kind: "done"; content: string }
	| { kind: "skip"; reason: string };

const ITEM = /^(?:[-*+]|\d+[.)]) /;

/**
 * The migrated content of the day note for `date`, or why it is left alone.
 * A note that already has Activity, or whose Notes section holds anything but
 * list items, is not touched; other text before and after stays byte for byte.
 */
export function migrateDay(style: ActivityStyle, content: string, date: string, fm: Frontmatter): Migration {
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const all = content.split(eol);
	// A day registered before it was moved: migrate what comes before its Activity
	// and keep that section after the moved bubbles, so days stay in order.
	const at = all.findIndex((l) => l.trimEnd() === `## ${style.heading}`);
	if (at !== -1) {
		const before = all.slice(0, at).join(eol);
		if (!readNotes(before).length) return { kind: "skip", reason: "already has Activity" };
		const moved = migrateDay(style, before, date, fm);
		if (moved.kind === "skip") return moved;
		const rest = all.slice(at + 1);
		// The same day as the moved bubbles: one day header, not two.
		if (rest[0] === "" && rest[1]?.startsWith(`> [!${style.dayCallout}|${date}]`)) rest.splice(0, 2);
		return { kind: "done", content: moved.content + rest.join(eol) };
	}
	const lines = all;
	const notes = readNotes(content);
	let body = content;
	const start = lines.findIndex((l) => l.trim() === NOTES_HEADING);
	if (start !== -1) {
		let end = start + 1;
		while (end < lines.length && !/^#{1,2} /.test(lines[end])) end++;
		const section = lines.slice(start + 1, end);
		// Indented continuation lines belong to an item; anything else would be lost.
		if (section.some((l) => l.trim() && !ITEM.test(l) && !/^\s/.test(l)))
			return { kind: "skip", reason: "the Notes section holds more than a list" };
		if (section.some((l) => /^\s+\S/.test(l)))
			return { kind: "skip", reason: "the Notes section has nested items" };
		const rest = [...lines.slice(0, start), ...lines.slice(end)];
		while (rest.length > 1 && !rest[rest.length - 1].trim() && !rest[rest.length - 2].trim()) rest.pop();
		body = rest.join(eol);
	}
	let out = body;
	const summary = summaryLine(fm);
	const logged = summary !== summaryLine({});
	if (!logged && !notes.length) return { kind: "skip", reason: "nothing logged" };
	if (logged) out = addBubble(style, out, { date, time: null, text: summary });
	for (const note of notes) {
		const text = note.status ? `${statusSummary(note.status)}\n\n${note.text}` : note.text;
		if (!text.trim()) continue;
		out = addBubble(style, out, { date, time: note.time, text });
	}
	return out === content ? { kind: "skip", reason: "nothing to move" } : { kind: "done", content: out };
}
