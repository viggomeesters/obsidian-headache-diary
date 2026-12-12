// Day notes and preventive medication, with synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addNote, noteLine, readNotes } from "../src/notes.ts";
import { describeChange, preventiveNote, regimenOn, toChange, type RegimenChange } from "../src/preventive.ts";

const FM = "---\ndate: 2026-03-14\npain: severe\n---\n";

test("a first note adds a Notes section after the properties", () => {
	const out = addNote(FM, noteLine("14:32", "Severe pain", "Started behind the eye"));
	assert.equal(out, `${FM}\n## Notes\n\n- 14:32 · Severe pain — Started behind the eye\n`);
	assert.deepEqual(readNotes(out), [{ time: "14:32", status: "Severe pain", text: "Started behind the eye" }]);
});

test("later notes go to the end of the section; other text stays byte for byte", () => {
	const start = `${FM}\nSome words of my own.\n\n## Notes\n\n- 08:10 · No pain — Fine\n\n## Later\n\nKeep me.\n`;
	const out = addNote(start, noteLine("21:05", "Pain present", "Came back"));
	assert.equal(out, `${FM}\nSome words of my own.\n\n## Notes\n\n- 08:10 · No pain — Fine\n- 21:05 · Pain present — Came back\n\n## Later\n\nKeep me.\n`);
	assert.deepEqual(
		readNotes(out).map((n) => n.time),
		["08:10", "21:05"],
	);
});

test("multi-line text becomes one line; hand-written list items still read as notes", () => {
	assert.equal(noteLine("09:00", null, "two\n  lines "), "- 09:00 — two lines");
	const notes = readNotes(`${FM}\n## Notes\n\n- written by hand\n- 09:00 — no status\n`);
	assert.deepEqual(notes, [
		{ time: null, status: null, text: "written by hand" },
		{ time: "09:00", status: null, text: "no status" },
	]);
	assert.deepEqual(readNotes(FM), []);
});

const changes: RegimenChange[] = [
	{ date: "2026-01-10", change: "start", medication: "Propranolol", dose: "40 mg" },
	{ date: "2026-03-01", change: "dose", medication: "Propranolol", dose: "80 mg" },
	{ date: "2026-05-01", change: "start", medication: "Magnesium", dose: "400 mg" },
	{ date: "2026-06-15", change: "stop", medication: "Propranolol", dose: "" },
];

test("the regimen on a date follows the latest change per medication", () => {
	assert.deepEqual(regimenOn(changes, "2026-01-09"), []);
	assert.deepEqual(regimenOn(changes, "2026-03-01").map(describeChange), ["Propranolol 80 mg"]);
	assert.deepEqual(regimenOn(changes, "2026-07-01").map(describeChange), ["Magnesium started (400 mg)"]);
	assert.equal(describeChange(changes[3]), "Propranolol stopped");
});

test("preventive notes round-trip and invalid ones are skipped", () => {
	assert.equal(preventiveNote(changes[1]), '---\ndate: 2026-03-01\nchange: dose\nmedication: "Propranolol"\ndose: "80 mg"\n---\n');
	assert.deepEqual(toChange("2026-03-01", { change: "dose", medication: "Propranolol", dose: 80 }), { date: "2026-03-01", change: "dose", medication: "Propranolol", dose: "80" });
	assert.equal(toChange("2026-03-01", { change: "pause", medication: "X" }), null);
	assert.equal(toChange("not-a-date", { change: "stop", medication: "X" }), null);
	assert.equal(toChange("2026-03-01", { change: "stop" }), null);
});

const NEW = "- 10:00 — new";

test("CRLF files stay CRLF and blank lines stay as they are", () => {
	const crlf = "---\r\ndate: 2026-03-14\r\n---\r\n\r\n## Notes\r\n\r\n- 09:00 — a\r\n\r\n\r\n## Other\r\n\r\ntext\r\n\r\n";
	const out = addNote(crlf, NEW);
	assert.equal(out, "---\r\ndate: 2026-03-14\r\n---\r\n\r\n## Notes\r\n\r\n- 09:00 — a\r\n- 10:00 — new\r\n\r\n\r\n## Other\r\n\r\ntext\r\n\r\n");
	assert.ok(!/[^\r]\n/.test(out), "no bare LF");
});

test("a code block in the section keeps its content; the note goes after it", () => {
	const fenced = "## Notes\n\n- a\n```sh\n# comment\n## Notes\n```\n- b\n";
	const out = addNote(fenced, NEW);
	assert.equal(out, "## Notes\n\n- a\n```sh\n# comment\n## Notes\n```\n- b\n- 10:00 — new\n");
	assert.deepEqual(
		readNotes(out).map((n) => n.text),
		["a", "b", "new"],
	);
});

test("a Notes heading only inside a code block does not count", () => {
	const fake = "intro\n\n~~~\n## Notes\n~~~\n";
	const out = addNote(fake, NEW);
	assert.equal(out, "intro\n\n~~~\n## Notes\n~~~\n\n## Notes\n\n- 10:00 — new\n");
	assert.deepEqual(readNotes(fake), []);
});

test("empty files and a heading as the last line without a newline", () => {
	assert.equal(addNote("", NEW), "## Notes\n\n- 10:00 — new\n");
	assert.equal(addNote("x\n\n## Notes", NEW), "x\n\n## Notes\n\n- 10:00 — new\n");
	assert.equal(addNote("## Notes\n\n- a", NEW), "## Notes\n\n- a\n- 10:00 — new\n");
});

test("top-level items of any list kind count; nested items belong to their parent", () => {
	const notes = readNotes("## Notes\n\n* star\n  - nested\n+ plus\n1. one\n2) two\n");
	assert.deepEqual(
		notes.map((n) => n.text),
		["star", "plus", "one", "two"],
	);
});
