// Day notes as Bubble Vault events: a dated package per day,
// `<folder>/YYYYMMDD-<name>/YYYYMMDD-<name>.md`, with the event frontmatter,
// title, navigation buttons and owner block that Bubble Vault writes for a new
// event (crates/bubble-vault-core/src/template.rs), so `bvault check` has no
// findings and the note looks like every other event in the vault. Used when
// Bubble Vault itself is not installed (or its API refuses): with it, the
// days are made through its plugin API (bubblevault.ts).
import { type ActivityStyle, SOURCE } from "./activity.ts";
import { cleanFolder, type Frontmatter } from "./diary.ts";

/** The event name used when the setting is empty. */
export const DEFAULT_EVENT_NAME = "headache-day";

/** A name part safe for a file name: lowercase kebab-case. */
export function cleanEventName(name: string): string {
	const clean = name
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return clean || DEFAULT_EVENT_NAME;
}

/** `20261213-headache-day` for 2026-12-13. */
export function eventSlug(date: string, name: string): string {
	return `${date.replace(/-/g, "")}-${cleanEventName(name)}`;
}

/** The package folder of a day. */
export function eventFolderPath(
	folder: string,
	date: string,
	name: string,
): string {
	const clean = cleanFolder(folder);
	const slug = eventSlug(date, name);
	return clean ? `${clean}/${slug}` : slug;
}

/** The event note of a day. */
export function eventPath(folder: string, date: string, name: string): string {
	return `${eventFolderPath(folder, date, name)}/${eventSlug(date, name)}.md`;
}

/** The date of a day event at `path` in `folder`, or null when the path is no day event. */
export function eventDate(
	folder: string,
	name: string,
	path: string,
): string | null {
	const clean = cleanFolder(folder);
	const rest = clean
		? path.startsWith(`${clean}/`)
			? path.slice(clean.length + 1)
			: null
		: path;
	if (rest === null) return null;
	const m = /^(\d{4})(\d{2})(\d{2})-([^/]+)\/\1\2\3-\4\.md$/.exec(rest);
	if (!m || m[4] !== cleanEventName(name)) return null;
	return `${m[1]}-${m[2]}-${m[3]}`;
}

/** A `file://` URL for a folder inside the vault, encoded as Bubble Vault's `finder_url` does. */
export function finderUrl(base: string, folder: string): string {
	const full = `${base.replace(/\/+$/, "")}/${folder}`;
	const codes: Record<string, string> = {
		" ": "%20",
		"%": "%25",
		"#": "%23",
		"?": "%3F",
		"(": "%28",
		")": "%29",
	};
	return `file://${[...full].map((c) => codes[c] ?? c).join("")}`;
}

/** The folder note an event in `folder` goes back to: the folder note of `folder`. */
export function backTarget(folder: string): string {
	const clean = cleanFolder(folder);
	const name = clean.split("/").pop() ?? clean;
	return clean ? `${clean}/${name}` : name;
}

/**
 * The title, navigation buttons and owner block under the frontmatter of the
 * day event in package `pkg` inside `folder`. `base` is the vault's folder on
 * disk (null on mobile: no Finder button; Bubble Vault adds it on a desktop).
 */
export function eventHeader(
	style: ActivityStyle,
	folder: string,
	pkg: string,
	date: string,
	base: string | null,
	status: string,
	title = `Headache day ${date}`,
): string {
	const back = backTarget(folder);
	const owner = back.split("/").pop() ?? back;
	let out = `# ${title}\n\n> [!navigation|shortcuts]\n> - [[${back}|${style.back}]]\n`;
	if (style.finder && base !== null)
		out += `> - [Finder](${finderUrl(base, pkg)})\n`;
	out += `\n> [!event-owner]\n> **[[${owner}]]**\n`;
	if (status) out += `>\n> ![[${status}]]\n`;
	return out;
}

/** True when the note already has the navigation buttons of an event. */
export function hasEventHeader(content: string): boolean {
	return /^> \[!navigation\|shortcuts\]/m.test(content);
}

/**
 * `header` placed right after the frontmatter, with one blank line around it;
 * the rest of the note stays byte for byte.
 */
export function insertHeader(content: string, header: string): string {
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const fm = /^---\r?\n(?:[\s\S]*?\r?\n)??---(?:\r?\n|$)/.exec(content);
	const head = fm ? (fm[0].endsWith("\n") ? fm[0] : fm[0] + eol) : "";
	const body = content.slice(fm ? fm[0].length : 0).replace(/^(?:\r?\n)+/, "");
	const block = header.replace(/\n/g, eol);
	return `${head}${eol}${block}${body ? eol + body : ""}`;
}

/** The event properties of a day, set only where missing; `cssclasses` gains the missing classes. Apply the user's own properties first. */
export function applyEventProperties(
	fm: Frontmatter,
	style: ActivityStyle,
	date: string,
): void {
	// Bubble Vault requires both on an event. A day is always an event: `type` is set here, never taken from the user's properties.
	fm.type = "event";
	if (fm.category === undefined) fm.category = DEFAULT_EVENT_NAME;
	if (fm.created === undefined) fm.created = date;
	if (fm.event_date === undefined) fm.event_date = date;
	if (fm.source === undefined) fm.source = SOURCE;
	const classes = Array.isArray(fm.cssclasses)
		? fm.cssclasses.filter((c): c is string => typeof c === "string")
		: typeof fm.cssclasses === "string"
			? [fm.cssclasses]
			: [];
	for (const c of style.eventCssclasses)
		if (!classes.includes(c)) classes.push(c);
	fm.cssclasses = classes;
	if (fm.activity_contract === undefined)
		fm.activity_contract = style.activityContract;
}

/** Marks the day as processed into the dossier wiki that `folder` belongs to (`bvault processed`). */
export function markProcessed(
	fm: Frontmatter,
	folder: string,
	today: string,
): void {
	const owner = backTarget(folder).split("/").pop() ?? "";
	fm.wiki_status = "processed";
	fm.wiki_processed_on = today;
	fm.wiki_target = `[[${owner}]]`;
}

/** Opens the day for processing again: a typed note has to go into the wiki. */
export function markPending(fm: Frontmatter): void {
	delete fm.wiki_status;
	delete fm.wiki_processed_on;
	delete fm.wiki_target;
}
