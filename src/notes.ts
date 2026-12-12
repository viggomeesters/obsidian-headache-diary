// Notes of a day: timestamped list items under a "## Notes" heading in the day note.
// Adding a note inserts one line and leaves every other byte as it was:
// line endings, blank lines, code blocks and text before or after the section.

export const NOTES_HEADING = "## Notes";

export interface DayNote {
	/** HH:MM when the note was written, or null for an item without a time. */
	time: string | null;
	/** The status label at the time of writing, if recorded. */
	status: string | null;
	text: string;
}

const FULL = /^(\d{2}:\d{2}) · (.+?) — (.*)$/;
const SHORT = /^(\d{2}:\d{2}) — (.*)$/;
/** A top-level list item: -, *, + or 1. / 1) at the start of the line. */
const ITEM = /^(?:[-*+]|\d+[.)]) (.*)$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** One line: `- 14:32 · Severe pain — text`; newlines in the text become spaces. */
export function noteLine(
	time: string,
	status: string | null,
	text: string,
): string {
	const clean = text.replace(/\s*\n\s*/g, " ").trim();
	return status ? `- ${time} · ${status} — ${clean}` : `- ${time} — ${clean}`;
}

function eolOf(content: string): string {
	return content.includes("\r\n") ? "\r\n" : "\n";
}

/** Tracks fenced code blocks line by line; true while inside one (fence lines included). */
function fenceTracker(): (line: string) => boolean {
	let fence: string | null = null;
	return (line) => {
		const mark = FENCE.exec(line);
		if (mark) {
			if (fence === null) fence = mark[1][0];
			else if (mark[1][0] === fence) fence = null;
			return true;
		}
		return fence !== null;
	};
}

/**
 * The Notes section as line indexes: the heading line and the first line after
 * the section (the next # or ## heading, or the end). Headings inside code
 * blocks do not count.
 */
function findSection(lines: string[]): { start: number; end: number } | null {
	const inCode = fenceTracker();
	let start = -1;
	for (let i = 0; i < lines.length; i++) {
		if (inCode(lines[i])) continue;
		if (start === -1) {
			if (lines[i].trim() === NOTES_HEADING) start = i;
		} else if (/^#{1,2} /.test(lines[i])) {
			return { start, end: i };
		}
	}
	return start === -1 ? null : { start, end: lines.length };
}

/** The content with `line` added at the end of the Notes section, which is created when missing. */
export function addNote(content: string, line: string): string {
	const eol = eolOf(content);
	if (content.trim() === "") return `${NOTES_HEADING}${eol}${eol}${line}${eol}`;
	const lines = content.split(eol);
	const section = findSection(lines);
	if (!section) {
		const base = content.endsWith(eol) ? content : content + eol;
		return `${base}${eol}${NOTES_HEADING}${eol}${eol}${line}${eol}`;
	}
	let insert = section.end;
	while (insert > section.start + 1 && lines[insert - 1].trim() === "")
		insert--;
	const added = insert === section.start + 1 ? ["", line] : [line];
	// The heading or last note is the very last line, without a line ending yet.
	if (insert === lines.length) added.push("");
	return [...lines.slice(0, insert), ...added, ...lines.slice(insert)].join(
		eol,
	);
}

/** The top-level list items of the Notes section, oldest first. Nested items belong to their parent. */
export function readNotes(content: string): DayNote[] {
	const lines = content.split(eolOf(content));
	const section = findSection(lines);
	if (!section) return [];
	const inCode = fenceTracker();
	const notes: DayNote[] = [];
	for (let i = section.start + 1; i < section.end; i++) {
		const line = lines[i].trimEnd();
		if (inCode(line)) continue;
		const item = ITEM.exec(line);
		if (!item) continue;
		const full = FULL.exec(item[1]);
		const short = full ? null : SHORT.exec(item[1]);
		if (full) notes.push({ time: full[1], status: full[2], text: full[3] });
		else if (short)
			notes.push({ time: short[1], status: null, text: short[2] });
		else notes.push({ time: null, status: null, text: item[1] });
	}
	return notes;
}

/** HH:MM of a local time. */
export function clockTime(now: Date): string {
	return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}
