// Bubble Vault's plugin API (https://github.com/viggomeesters/obsidian-bubble-vault,
// docs/plugin-api.md): when it is installed, day events are made and bubbles
// added through it, so they follow the vault's profile exactly. Only the part
// of the API this plugin uses is typed here; no Obsidian, so Node tests it.

/** A frontmatter value the API accepts. */
export type ApiValue = string | number | boolean | (string | number | boolean)[];

export interface EventRequest {
	date: string;
	title: string;
	parent?: string;
	name?: string;
	time?: string;
	frontmatter?: Record<string, ApiValue>;
	bubble?: string;
	source?: string;
	wiki?: boolean;
}

export interface BubbleRequest {
	note: string;
	text: string;
	at?: string;
	source?: string;
}

export interface BubbleVaultApi {
	readonly version: string;
	createEvent(request: EventRequest): Promise<string>;
	addBubble(request: BubbleRequest): Promise<void>;
	createWiki(request: { title: string }): Promise<string>;
}

/** The API major version this plugin is written for. */
const MAJOR = "1";

/** The keys the API refuses (any case): the event template's and the wiki processing's. */
export const EVENT_KEYS = [
	"type",
	"created",
	"event_date",
	"captured",
	"source",
	"cssclasses",
	"activity_contract",
	"wiki_status",
	"processed",
	"wiki_processed_on",
	"wiki_target",
	"updated",
];

/** True for an extra property the API takes: a plain key that is not one of [EVENT_KEYS]. */
export function sendable(key: string): boolean {
	return /^[A-Za-z0-9_-]+$/.test(key) && !EVENT_KEYS.includes(key.toLowerCase());
}

/** The API of a Bubble Vault plugin instance, or null when it has none this plugin can use. */
export function usableApi(plugin: unknown): BubbleVaultApi | null {
	const api = (plugin as { api?: unknown } | null | undefined)?.api as Partial<BubbleVaultApi> | null | undefined;
	if (!api || typeof api.version !== "string" || api.version.split(".")[0] !== MAJOR) return null;
	if (typeof api.createEvent !== "function" || typeof api.addBubble !== "function" || typeof api.createWiki !== "function")
		return null;
	return api as BubbleVaultApi;
}

/** The title of the dossier the day events go in when none is set. */
export const WIKI_TITLE = "Headache diary";

/** True for the folder note of a "Headache diary" dossier: `<area>/headache-diary/headache-diary.md`, below a top folder. */
export function isWikiNote(path: string): boolean {
	return /^[^/]+(\/[^/]+)*\/headache-diary\/headache-diary\.md$/.test(path);
}

/** The event title of a day. */
export function dayTitle(date: string): string {
	return `Headache day ${date}`;
}

/**
 * The request for a new day event: in `parent` (a dossier wiki), named
 * `YYYYMMDD-<name>`, with the user's extra properties that the event template
 * does not own and `category`, outside the wiki processing until a note is typed.
 */
export function dayRequest(
	date: string,
	parent: string,
	name: string,
	extra: Record<string, string>,
	source: string,
): EventRequest {
	const frontmatter: Record<string, ApiValue> = { category: "headache-day", date };
	for (const [key, value] of Object.entries(extra))
		if (sendable(key) && !["category", "date"].includes(key.toLowerCase())) frontmatter[key] = value;
	return { date, title: dayTitle(date), parent, name, frontmatter, source, wiki: false };
}
