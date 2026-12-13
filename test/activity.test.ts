// Activity bubbles: the expected text below is what `bvault bubble` writes for the same calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addBubble, DEFAULT_STYLE, longDate, readBubbles, styleFromProfile } from "../src/activity.ts";
import { bubbleNotes, registrationText, summaryLine } from "../src/registration.ts";
import { migrateDay } from "../src/migrate.ts";

const ALEX = { ...DEFAULT_STYLE, author: "Alex" };
const HEAD = "---\ndate: 2026-03-14\npain: severe\n---\n\nOwn words.\n\n## Notes\n\n- 08:10 — fine\n";
const GOLDEN = `---
date: 2026-03-14
pain: severe
---

Own words.

## Notes

- 08:10 — fine

## Activity

> [!activity-day|2026-03-14] Saturday 14 March 2026

> [!activity-message|human] Alex
> 🔴 Severe pain · Medication: none
>
> *— · Alex · Headache Diary*

> [!activity-message|human] Alex
> 🔴 Severe pain
>
> Behind the eye
> second line
>
> *14:32 · Alex · Headache Diary*

> [!activity-day|2026-03-15] Sunday 15 March 2026

> [!activity-message|human] Alex
> 🟢 No pain
>
> *09:00 · Alex · Headache Diary link*
`;

test("bubbles match bvault bubble byte for byte: new section, same day, next day, unknown time", () => {
	let out = addBubble(ALEX, HEAD, { date: "2026-03-14", time: null, text: "🔴 Severe pain · Medication: none" });
	out = addBubble(ALEX, out, { date: "2026-03-14", time: "14:32", text: "🔴 Severe pain\n\nBehind the eye\nsecond line" });
	out = addBubble(ALEX, out, { date: "2026-03-15", time: "09:00", text: "🟢 No pain", source: "Headache Diary link" });
	assert.equal(out, GOLDEN);
});

test("CRLF notes stay CRLF", () => {
	const out = addBubble(ALEX, HEAD.replace(/\n/g, "\r\n"), { date: "2026-03-14", time: "10:00", text: "x" });
	assert.ok(!/[^\r]\n/.test(out));
	assert.ok(out.endsWith("> *10:00 · Alex · Headache Diary*\r\n"));
});

test("refuses a section after Activity, an older day and an empty text", () => {
	assert.throws(() => addBubble(ALEX, `${GOLDEN}\n## Later\n`, { date: "2026-03-16", time: "09:00", text: "x" }), /last section/);
	assert.throws(() => addBubble(ALEX, GOLDEN, { date: "2026-03-13", time: "09:00", text: "x" }), /later day/);
	assert.throws(() => addBubble(ALEX, HEAD, { date: "2026-03-14", time: "09:00", text: "  " }), /no text/);
});

test("a heading inside a code block does not end Activity", () => {
	const out = addBubble(ALEX, GOLDEN, { date: "2026-03-15", time: "10:00", text: "```\n## not a heading\n```" });
	assert.equal(readBubbles(ALEX, out).length, 4);
});

test("profile: locale, author and callouts; everything else keeps the default", () => {
	const style = styleFromProfile('version = 1\nlocale = "nl"   # comment\nauthor = "Viggo"\n[folders]\nheading = "No"\n[activity]\nheading = "Log"\nday_callout = "day"\n');
	assert.deepEqual(
		{ heading: style.heading, dayCallout: style.dayCallout, messageCallout: style.messageCallout, locale: style.locale, author: style.author, profile: style.profile },
		{ heading: "Log", dayCallout: "day", messageCallout: "activity-message", locale: "nl", author: "Viggo", profile: true },
	);
	assert.deepEqual(styleFromProfile(null), DEFAULT_STYLE);
	assert.equal(longDate("2026-12-13", "nl"), "Zondag 13 december 2026");
	assert.equal(longDate("2024-02-29", "en"), "Thursday 29 February 2024");
});

test("reading bubbles back as notes: summary as status, the rest as text", () => {
	assert.deepEqual(bubbleNotes(ALEX, GOLDEN, "2026-03-14"), [
		{ time: null, status: "🔴 Severe pain · Medication: none", text: "" },
		{ time: "14:32", status: "🔴 Severe pain", text: "Behind the eye\nsecond line" },
		{ time: "2026-03-15 09:00", status: "🟢 No pain", text: "" },
	]);
});

test("registration text: status, medication and triggers, then the note", () => {
	const fm = { pain: "moderate", medication: ["Rizatriptan 5mg"], triggers: ["Stress", "Sleep"] };
	assert.equal(summaryLine(fm), "🟠 Pain present · Medication: Rizatriptan 5mg · Triggers: Stress, Sleep");
	assert.equal(registrationText({ pain: "none", medication_status: "none" }, " fine \n"), "🟢 No pain · Medication: none\n\nfine");
	assert.equal(summaryLine({}), "◌ Not logged");
});

test("migration: a summary bubble, then each old note with its own time; other text stays", () => {
	const content = "---\ndate: 2026-03-14\npain: severe\n---\n\nOwn words.\n\n## Notes\n\n- 08:10 · No pain — fine\n- by hand\n\n## Later\n\nKeep me.\n";
	const result = migrateDay(ALEX, content, "2026-03-14", { pain: "severe" });
	assert.equal(result.kind, "done");
	if (result.kind !== "done") return;
	assert.equal(
		result.content,
		"---\ndate: 2026-03-14\npain: severe\n---\n\nOwn words.\n\n## Later\n\nKeep me.\n\n## Activity\n\n> [!activity-day|2026-03-14] Saturday 14 March 2026\n\n> [!activity-message|human] Alex\n> 🔴 Severe pain\n>\n> *— · Alex · Headache Diary*\n\n> [!activity-message|human] Alex\n> 🟢 No pain\n>\n> fine\n>\n> *08:10 · Alex · Headache Diary*\n\n> [!activity-message|human] Alex\n> by hand\n>\n> *— · Alex · Headache Diary*\n",
	);
	assert.deepEqual(migrateDay(ALEX, result.content, "2026-03-14", { pain: "severe" }), { kind: "skip", reason: "already has Activity" });
});

test("migration leaves a Notes section with other text alone", () => {
	const content = "---\npain: none\n---\n\n## Notes\n\n- 08:10 — fine\n\nA paragraph.\n";
	assert.deepEqual(migrateDay(ALEX, content, "2026-03-14", { pain: "none" }), { kind: "skip", reason: "the Notes section holds more than a list" });
});

test("migration of a properties-only day", () => {
	const result = migrateDay(ALEX, "---\ndate: 2026-03-14\npain: none\n---\n", "2026-03-14", { pain: "none" });
	assert.deepEqual(result, {
		kind: "done",
		content: "---\ndate: 2026-03-14\npain: none\n---\n\n## Activity\n\n> [!activity-day|2026-03-14] Saturday 14 March 2026\n\n> [!activity-message|human] Alex\n> 🟢 No pain\n>\n> *— · Alex · Headache Diary*\n",
	});
});

test("migration of a day registered before the move: old notes first, one day header", () => {
	const registered = addBubble(ALEX, "---\npain: none\n---\n\n## Notes\n\n- 07:00 — early\n", { date: "2026-03-14", time: "09:00", text: "🟢 No pain" });
	const result = migrateDay(ALEX, registered, "2026-03-14", { pain: "none" });
	assert.equal(result.kind, "done");
	if (result.kind !== "done") return;
	assert.equal(
		result.content,
		"---\npain: none\n---\n\n## Activity\n\n> [!activity-day|2026-03-14] Saturday 14 March 2026\n\n> [!activity-message|human] Alex\n> 🟢 No pain\n>\n> *— · Alex · Headache Diary*\n\n> [!activity-message|human] Alex\n> early\n>\n> *07:00 · Alex · Headache Diary*\n\n> [!activity-message|human] Alex\n> 🟢 No pain\n>\n> *09:00 · Alex · Headache Diary*\n",
	);
	assert.deepEqual(migrateDay(ALEX, result.content, "2026-03-14", { pain: "none" }), { kind: "skip", reason: "already has Activity" });
});

test("migration skips a day with nothing logged; refuses labels with control characters", () => {
	assert.deepEqual(migrateDay(ALEX, "---\ndate: 2026-03-14\n---\n", "2026-03-14", {}), { kind: "skip", reason: "nothing logged" });
	assert.throws(() => addBubble({ ...ALEX, author: "A\tB" }, "", { date: "2026-03-14", time: "09:00", text: "x" }), /control/);
});

test("an invalid day header does not count as a later day", () => {
	const out = addBubble(ALEX, "## Activity\n\n> [!activity-day|2026-13-45] Nonsense\n", { date: "2026-03-14", time: "09:00", text: "x" });
	assert.ok(out.includes("> [!activity-day|2026-03-14]"));
});
