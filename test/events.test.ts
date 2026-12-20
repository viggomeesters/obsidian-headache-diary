// Day notes as Bubble Vault events, with synthetic paths only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_STYLE, styleFromProfile } from "../src/activity.ts";
import {
	applyEventProperties,
	cleanEventName,
	eventDate,
	eventHeader,
	eventPath,
	finderUrl,
	hasEventHeader,
	insertHeader,
	markPending,
	markProcessed,
} from "../src/events.ts";
import { derivedProperties, applyExtraProperties, EVENT_OWNED_KEYS } from "../src/diary.ts";
import { regimenFromEvent, regimenNote, regimenTitle } from "../src/preventive.ts";
import { overviewBase } from "../src/overview.ts";
import { parse } from "yaml";

const PROFILE = `version = 1
[layout]
back = "Terug"
[templates]
event_cssclasses = ["vault-event", "extra"]   # comment
event_status = "vault-event-status.base#Wiki status"
`;

test("paths: a dated package in the folder; only its own name counts as a day", () => {
	assert.equal(eventPath("dossiers/hd", "2026-12-13", "headache-day"), "dossiers/hd/20261213-headache-day/20261213-headache-day.md");
	assert.equal(eventDate("dossiers/hd", "headache-day", "dossiers/hd/20261213-headache-day/20261213-headache-day.md"), "2026-12-13");
	assert.equal(eventDate("dossiers/hd", "headache-day", "dossiers/hd/20261213-other/20261213-other.md"), null);
	assert.equal(eventDate("dossiers/hd", "headache-day", "dossiers/hd/20261213-headache-day/notes.md"), null);
	assert.equal(eventDate("dossiers/hd", "headache-day", "dossiers/other/20261213-headache-day/20261213-headache-day.md"), null);
	assert.equal(cleanEventName(" Headache Day! "), "headache-day");
	assert.equal(cleanEventName("  "), "headache-day");
});

test("header: title, Back to the folder note, Finder, owner and status, as Bubble Vault writes them", () => {
	const style = styleFromProfile(PROFILE);
	assert.equal(
		eventHeader(style, "dossiers/hd", "dossiers/hd/20261213-headache-day", "2026-12-13", "/Users/me/My vault", style.eventStatus),
		"# Headache day 2026-12-13\n\n> [!navigation|shortcuts]\n> - [[dossiers/hd/hd|Terug]]\n> - [Finder](file:///Users/me/My%20vault/dossiers/hd/20261213-headache-day)\n\n> [!event-owner]\n> **[[hd]]**\n>\n> ![[vault-event-status.base#Wiki status]]\n",
	);
	assert.equal(
		eventHeader(DEFAULT_STYLE, "hd", "hd/20261213-headache-day", "2026-12-13", null, ""),
		"# Headache day 2026-12-13\n\n> [!navigation|shortcuts]\n> - [[hd/hd|Back]]\n\n> [!event-owner]\n> **[[hd]]**\n",
	);
	assert.equal(finderUrl("/a/", "b (1)#?%"), "file:///a/b%20%281%29%23%3F%25");
});

test("insertHeader: right after the properties; the body stays byte for byte", () => {
	const body = "## Activity\n\n> [!activity-day|2026-12-13] Sunday 13 December 2026\n";
	const out = insertHeader(`---\ndate: 2026-12-13\n---\n\n${body}`, "# T\n");
	assert.equal(out, `---\ndate: 2026-12-13\n---\n\n# T\n\n${body}`);
	assert.ok(!hasEventHeader(out));
	assert.equal(insertHeader("---\ndate: x\n---\n", "# T\n"), "---\ndate: x\n---\n\n# T\n");
	assert.equal(insertHeader("---\r\na: 1\r\n---\r\nText\r\n", "# T\n> [!navigation|shortcuts]\n"), "---\r\na: 1\r\n---\r\n\r\n# T\r\n> [!navigation|shortcuts]\r\n\r\nText\r\n");
});

test("event properties are added only where missing; status processed or open", () => {
	const style = styleFromProfile(PROFILE);
	const fm: Record<string, unknown> = { date: "2026-12-13", source: "Import", cssclasses: ["mine"] };
	applyEventProperties(fm, style, "2026-12-13");
	assert.deepEqual({ ...fm }, {
		date: "2026-12-13",
		source: "Import",
		cssclasses: ["mine", "vault-event", "extra"],
		type: "event",
		category: "headache-day",
		created: "2026-12-13",
		event_date: "2026-12-13",
		activity_contract: "provenance-v1",
	});
	markProcessed(fm, "dossiers/hd", "2026-12-14");
	assert.equal(fm.wiki_status, "processed");
	assert.equal(fm.wiki_processed_on, "2026-12-14");
	assert.equal(fm.wiki_target, "[[hd]]");
	markPending(fm);
	assert.equal(fm.wiki_status, undefined);
	assert.equal(fm.wiki_target, undefined);
});

test("profile: Back label, Finder off, event classes and status", () => {
	const style = styleFromProfile(`${PROFILE}\n[layout]\nfinder = "off"\n`);
	assert.equal(style.back, "Terug");
	assert.equal(style.finder, false);
	assert.deepEqual(style.eventCssclasses, ["vault-event", "extra"]);
	assert.equal(style.eventStatus, "vault-event-status.base#Wiki status");
	assert.equal(styleFromProfile(null).profile, false);
	assert.equal(styleFromProfile("").profile, true);
});

test("overview base covers plain days and day events, by basename", () => {
	const base = overviewBase("hd/days", { folder: "hd", name: "headache-day" });
	const scope = (parse(base) as { filters: { and: string[] } }).filters.and[0];
	assert.equal(
		scope,
		'(file.folder == "hd/days" && /^\\d{4}-\\d{2}-\\d{2}$/.matches(file.basename)) || (file.folder == "hd/" + file.basename && /^\\d{8}-/.matches(file.basename) && file.basename.endsWith("-headache-day"))',
	);
	// The same check as Bases, on the paths it gets: folder, basename.
	const matches = (folder: string, basename: string) =>
		(folder === "hd/days" && /^\d{4}-\d{2}-\d{2}$/.test(basename)) ||
		(folder === `hd/${basename}` && /^\d{8}-/.test(basename) && basename.endsWith("-headache-day"));
	assert.ok(matches("hd/20261213-headache-day", "20261213-headache-day"));
	assert.ok(matches("hd/days", "2026-12-13"));
	assert.ok(!matches("hd/20261213-other", "20261213-other"));
});

test("insertHeader with empty properties stays at the top", () => {
	assert.equal(insertHeader("---\n---\nText\n\n---\nmore\n", "# T\n"), "---\n---\n\n# T\n\nText\n\n---\nmore\n");
});

test("a day event is always type event: the extra properties cannot set type or category", () => {
	const extra = { type: "entry", Category: "x", area: "health" };
	for (const start of [{}, { type: "entry" }, { type: "note", date: "2026-12-13" }]) {
		const fm: Record<string, unknown> = { ...start };
		applyExtraProperties(fm, extra, EVENT_OWNED_KEYS);
		applyEventProperties(fm, DEFAULT_STYLE, "2026-12-13");
		assert.equal(fm.type, "event");
		assert.equal(fm.category, "headache-day");
		assert.equal(fm.Category, undefined);
		assert.equal(fm.area, "health");
	}
});

test("a derived file (export) carries no key that makes it a record", () => {
	assert.deepEqual(derivedProperties({ type: "entry", category: "headache-day", Area: "health" }), { Area: "health" });
});

const CHANGE = { date: "2026-03-01", change: "dose", medication: "Propranolol", dose: "80 mg" } as const;

test("a regimen change is an event package note with its category, header and text under ##", () => {
	const pkg = "dossiers/hd/20260301-headache-regimen";
	assert.equal(eventPath("dossiers/hd", CHANGE.date, "headache-regimen"), `${pkg}/20260301-headache-regimen.md`);
	const note = regimenNote(CHANGE, DEFAULT_STYLE, "dossiers/hd", pkg, null, "", "2026-12-20", { type: "entry", category: "x", area: "health" });
	const [, front, body] = /^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/.exec(note) ?? [];
	const fm = parse(front) as Record<string, unknown>;
	assert.equal(fm.type, "event");
	assert.equal(fm.category, "headache-regimen");
	assert.equal(fm.created, "2026-03-01");
	assert.equal(fm.event_date, "2026-03-01");
	assert.equal(fm.source, "Headache Diary");
	assert.equal(fm.activity_contract, "provenance-v1");
	assert.deepEqual(fm.cssclasses, DEFAULT_STYLE.eventCssclasses);
	assert.equal(fm.area, "health");
	assert.equal(Object.keys(fm).filter((k) => k === "type" || k === "category").length, 2);
	assert.ok(body.startsWith(`# ${regimenTitle("2026-03-01")}\n\n> [!navigation|shortcuts]\n> - [[dossiers/hd/hd|Back]]\n\n> [!event-owner]\n> **[[hd]]**\n`));
	assert.ok(body.endsWith("\n## Change\n\nPropranolol 80 mg\n"));
	// The note reads back as the same change, recognized by category.
	assert.deepEqual(regimenFromEvent(fm), CHANGE);
	assert.equal(regimenFromEvent({ ...fm, category: "headache-day" }), null);
});

test("a regimen change on the desktop has the Finder button of its package", () => {
	const pkg = "hd/20260301-headache-regimen";
	const note = regimenNote(CHANGE, DEFAULT_STYLE, "hd", pkg, "/v", "", "2026-12-20");
	assert.ok(note.includes(`> - [Finder](file:///v/${pkg})\n`));
});
