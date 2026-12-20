import { test } from "node:test";
import assert from "node:assert/strict";
import { dayRequest, dayTitle, isWikiNote, usableApi } from "../src/bubblevault.ts";

const fn = async () => "";

test("only a version 1 API with every method is used", () => {
	const api = { version: "1.0.0", createEvent: fn, addBubble: fn, createWiki: fn };
	assert.equal(usableApi({ api }), api);
	assert.equal(usableApi({ api: { ...api, version: "1.4.2" } })?.version, "1.4.2");
	assert.equal(usableApi({ api: { ...api, version: "2.0.0" } }), null);
	assert.equal(usableApi({ api: { version: "1.0.0", createEvent: fn } }), null);
	assert.equal(usableApi({ api: null }), null);
	assert.equal(usableApi({}), null);
	assert.equal(usableApi(null), null);
	assert.equal(usableApi(undefined), null);
});

test("a day request: the dossier, the name, the properties and no wiki processing", () => {
	const r = dayRequest("2026-12-13", "dossiers/headache-diary", "headache-day", { type: "entry", Updated: "x", "my tag": "y", owner: "me" }, "Headache Diary");
	assert.deepEqual(r, {
		date: "2026-12-13",
		title: dayTitle("2026-12-13"),
		parent: "dossiers/headache-diary",
		name: "headache-day",
		// `type` belongs to the event template: the diary adds it only where missing.
		frontmatter: { category: "headache-day", date: "2026-12-13", owner: "me" },
		source: "Headache Diary",
		wiki: false,
	});
	assert.equal(dayRequest("2026-12-13", "d", "n", { category: "health" }, "s").frontmatter?.category, "headache-day");
});

test("an earlier Headache diary dossier is found, the plain diary folder is not", () => {
	assert.equal(isWikiNote("dossiers/headache-diary/headache-diary.md"), true);
	assert.equal(isWikiNote("areas/health/headache-diary/headache-diary.md"), true);
	assert.equal(isWikiNote("headache-diary/headache-diary.md"), false);
	assert.equal(isWikiNote("dossiers/headache-diary-2/headache-diary-2.md"), false);
});

test("a day request never lets the extra properties set category or date, in any case", () => {
	const r = dayRequest("2026-12-13", "d", "headache-day", { category: "x", Category: "y", Date: "z", area: "a" }, "S");
	assert.deepEqual(r.frontmatter, { category: "headache-day", date: "2026-12-13", area: "a" });
});
