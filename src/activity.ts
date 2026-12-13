// The Activity section of a day note: day headers and message bubbles in the
// Bubble Vault format (https://github.com/viggomeesters/obsidian-bubble-vault,
// docs/design.md). A bubble written here is byte for byte what `bvault bubble`
// writes, so a vault that uses Bubble Vault sees no findings, and a vault
// without it shows ordinary callouts.

export type Locale = "en" | "nl";

export interface ActivityStyle {
	heading: string;
	dayCallout: string;
	messageCallout: string;
	locale: Locale;
	author: string;
	/** True when the vault has a Bubble Vault profile. */
	profile: boolean;
	/** The event template: `[layout] back`, `finder` and `[templates]`. */
	back: string;
	finder: boolean;
	eventCssclasses: string[];
	activityContract: string;
	/** The embed under an event's owner, such as `vault-event-status.base#Wiki status`; empty for none. */
	eventStatus: string;
}

/** Bubble Vault's own defaults, used when the vault has no profile. */
export const DEFAULT_STYLE: ActivityStyle = {
	heading: "Activity",
	dayCallout: "activity-day",
	messageCallout: "activity-message",
	locale: "en",
	author: "Me",
	profile: false,
	back: "Back",
	finder: true,
	eventCssclasses: ["vault-navigation", "vault-dashboard", "vault-event", "vault-event-v1-1", "vault-event-compact"],
	activityContract: "provenance-v1",
	eventStatus: "",
};

/** Where Bubble Vault keeps the vault profile. */
export const PROFILE_PATH = ".bubble-vault/profile.toml";

/** The source label on bubbles this plugin writes. */
export const SOURCE = "Headache Diary";

/** Shown instead of a time when the time is not known; never a guessed time. */
export const UNKNOWN_TIME = "—";

const STRING = /^([A-Za-z_]+)\s*=\s*"([^"\\]*)"/;
const LIST = /^([A-Za-z_]+)\s*=\s*\[([^\]]*)\]/;

/**
 * The style from a Bubble Vault profile: `locale` and `author` at the top,
 * `heading`, `day_callout` and `message_callout` under `[activity]`, `back`
 * and `finder` under `[layout]`, and the event template under `[templates]`.
 * Only one-line `key = "value"` and `key = ["a", "b"]` are read; anything
 * else keeps the default.
 */
export function styleFromProfile(toml: string | null): ActivityStyle {
	const style: ActivityStyle = { ...DEFAULT_STYLE, eventCssclasses: [...DEFAULT_STYLE.eventCssclasses] };
	if (toml === null) return style;
	style.profile = true;
	let table = "";
	for (const raw of toml.split(/\r?\n/)) {
		const line = raw.trim();
		const header = /^\[([^\]]+)\]/.exec(line);
		if (header) {
			table = header[1].trim();
			continue;
		}
		const list = LIST.exec(line);
		if (list && table === "templates" && list[1] === "event_cssclasses") {
			const items = [...list[2].matchAll(/"([^"\\]*)"/g)].map((m) => m[1].trim()).filter(Boolean);
			if (items.length) style.eventCssclasses = items;
			continue;
		}
		const pair = STRING.exec(line);
		if (!pair) continue;
		const [, key, raw2] = pair;
		const value = raw2.trim();
		// eslint-disable-next-line no-control-regex -- control characters would break a callout
		if (/[\u0000-\u001f[\]|]/.test(value)) continue;
		if (table === "templates" && key === "event_status") style.eventStatus = value;
		if (!value) continue;
		if (table === "") {
			if (key === "locale" && (value === "en" || value === "nl")) style.locale = value;
			if (key === "author") style.author = value;
		} else if (table === "activity") {
			if (key === "heading") style.heading = value;
			if (key === "day_callout") style.dayCallout = value;
			if (key === "message_callout") style.messageCallout = value;
		} else if (table === "layout") {
			if (key === "back") style.back = value;
			if (key === "finder") style.finder = value !== "off";
		} else if (table === "templates") {
			if (key === "activity_contract") style.activityContract = value;
		}
	}
	return style;
}

const DAYS: Record<Locale, string[]> = {
	en: [
		"Monday",
		"Tuesday",
		"Wednesday",
		"Thursday",
		"Friday",
		"Saturday",
		"Sunday",
	],
	nl: [
		"Maandag",
		"Dinsdag",
		"Woensdag",
		"Donderdag",
		"Vrijdag",
		"Zaterdag",
		"Zondag",
	],
};
const MONTHS: Record<Locale, string[]> = {
	en: [
		"January",
		"February",
		"March",
		"April",
		"May",
		"June",
		"July",
		"August",
		"September",
		"October",
		"November",
		"December",
	],
	nl: [
		"januari",
		"februari",
		"maart",
		"april",
		"mei",
		"juni",
		"juli",
		"augustus",
		"september",
		"oktober",
		"november",
		"december",
	],
};

/** `Wednesday 2 December 2026` or `Woensdag 2 december 2026`. */
export function longDate(date: string, locale: Locale): string {
	const [y, m, d] = date.split("-").map(Number);
	const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
	return `${DAYS[locale][weekday]} ${d} ${MONTHS[locale][m - 1]} ${y}`;
}

export interface Bubble {
	/** YYYY-MM-DD of the day header. */
	date: string;
	/** HH:MM, or null when the time is not known. */
	time: string | null;
	text: string;
	source?: string;
}

/** One bubble as a callout; blank lines in the text stay inside it. */
export function renderBubble(style: ActivityStyle, bubble: Bubble): string {
	const text = bubble.text.trim();
	if (!text) throw new Error("The bubble has no text.");
	if (
		text.split("\n").some((l) =>
			l
				.replace(/^[>\s]*/, "")
				.trimEnd()
				.startsWith("%%invocation:"),
		)
	)
		throw new Error(
			"The text has a line that reads as a Bubble Vault invocation marker.",
		);
	for (const label of [style.author, bubble.source ?? SOURCE])
		// eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
		if (!label.trim() || /[\u0000-\u001f\u007f-\u009f]/.test(label)) throw new Error(`Author and source must be one line without control characters: ${JSON.stringify(label)}`);
	const lines = [`> [!${style.messageCallout}|human] ${style.author}`];
	for (const line of text.split(/\r?\n/)) {
		const clean = line.trimEnd();
		lines.push(clean ? `> ${clean}` : ">");
	}
	lines.push(
		">",
		`> *${bubble.time ?? UNKNOWN_TIME} · ${style.author} · ${bubble.source ?? SOURCE}*`,
	);
	return lines.join("\n");
}

function fenceMarker(line: string): [string, number] | null {
	const ch = line[0];
	if (ch !== "`" && ch !== "~") return null;
	let len = 0;
	while (line[len] === ch) len++;
	return len >= 3 ? [ch, len] : null;
}

/** A real calendar date in YYYY-MM-DD, as Bubble Vault's Date::parse accepts. */
function isDate(text: string): boolean {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
	if (!m) return false;
	const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
	return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

const isSectionHeading = (line: string) => /^#{1,2} /.test(line);

/**
 * The content with one bubble at the end of its Activity section, which is
 * created when missing. Refuses (throws) when another `#`/`##` section follows
 * Activity or when Activity already has a later day, as Bubble Vault does.
 */
export function addBubble(
	style: ActivityStyle,
	content: string,
	bubble: Bubble,
): string {
	const crlf = content.includes("\r\n");
	const note = crlf ? content.replace(/\r\n/g, "\n") : content;
	const rendered = renderBubble(style, bubble);
	const heading = `## ${style.heading}`;
	const dayPrefix = `> [!${style.dayCallout}|`;
	let fence: [string, number] | null = null;
	let activity = false;
	let newest: string | null = null;
	const lines = note.split("\n");
	if (lines[lines.length - 1] === "") lines.pop();
	for (const [index, line] of lines.entries()) {
		const trimmed = line.trimStart();
		const mark = fenceMarker(trimmed);
		if (mark) {
			if (!fence) fence = mark;
			else if (
				fence[0] === mark[0] &&
				mark[1] >= fence[1] &&
				[...trimmed.trimEnd()].every((c) => c === mark[0])
			)
				fence = null;
			continue;
		}
		if (fence) continue;
		if (!activity) {
			if (line.trimEnd() === heading) activity = true;
			continue;
		}
		if (isSectionHeading(line))
			throw new Error(
				`${style.heading} is not the last section (another heading on line ${index + 1}).`,
			);
		if (line.startsWith(dayPrefix)) {
			const rest = line.slice(dayPrefix.length);
			const date = rest.includes("]") ? rest.split("]")[0] : "";
			if (isDate(date)) newest = date;
		}
	}
	let out = note.trimEnd();
	if (!activity) out += `${out ? "\n\n" : ""}${heading}`;
	if (newest && newest > bubble.date)
		throw new Error(`${style.heading} already has a later day (${newest}).`);
	if (newest !== bubble.date)
		out += `\n\n> [!${style.dayCallout}|${bubble.date}] ${longDate(bubble.date, style.locale)}`;
	out += `\n\n${rendered}\n`;
	return crlf ? out.replace(/\n/g, "\r\n") : out;
}

export interface ReadBubble {
	date: string | null;
	time: string | null;
	text: string;
}

/** The bubbles of the Activity section, in file order. */
export function readBubbles(
	style: ActivityStyle,
	content: string,
): ReadBubble[] {
	const lines = content.split(/\r?\n/);
	const heading = `## ${style.heading}`;
	const dayPrefix = `> [!${style.dayCallout}|`;
	const messagePrefix = `> [!${style.messageCallout}|`;
	const start = lines.findIndex((l) => l.trimEnd() === heading);
	if (start === -1) return [];
	const bubbles: ReadBubble[] = [];
	let date: string | null = null;
	let current: string[] | null = null;
	const finish = () => {
		if (!current) return;
		const body = current;
		current = null;
		const footer = /^\*(.+?) · .+ · .+\*$/.exec(body[body.length - 1] ?? "");
		const text = (footer ? body.slice(0, -1) : body).filter(
			(l) => !l.startsWith("%%invocation:"),
		);
		while (text.length && !text[text.length - 1].trim()) text.pop();
		const time = footer && /^\d{2}:\d{2}$/.test(footer[1]) ? footer[1] : null;
		bubbles.push({ date, time, text: text.join("\n") });
	};
	for (let i = start + 1; i < lines.length; i++) {
		const line = lines[i];
		if (isSectionHeading(line)) break;
		if (line.startsWith(dayPrefix)) {
			finish();
			const d = line.slice(dayPrefix.length).split("]")[0];
			date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : date;
		} else if (line.startsWith(messagePrefix)) {
			finish();
			current = [];
		} else if (current && line.startsWith(">")) {
			current.push(line.replace(/^> ?/, ""));
		} else if (current && !line.trim()) {
			finish();
		}
	}
	finish();
	return bubbles;
}
