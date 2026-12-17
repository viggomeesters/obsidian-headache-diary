// The diary export on hand-made synthetic days; no real health data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, type Frontmatter } from "../src/diary.ts";
import {
	checkPeriod,
	csvCell,
	exportBase,
	exportCsv,
	exportDay,
	exportDays,
	exportMarkdown,
	freeBase,
	summarize,
} from "../src/export.ts";

const meds = DEFAULT_SETTINGS.medications;

function days(start: string, end: string, notes: Record<string, Frontmatter>) {
	return exportDays(start, end, new Map(Object.entries(notes)), meds);
}

test("a day without a note or without a pain entry is unknown, never pain-free", () => {
	const missing = exportDay("2026-03-01", undefined, meds);
	assert.equal(missing.logged, false);
	assert.equal(missing.pain, "unknown");
	assert.equal(missing.status, "unknown");
	assert.equal(missing.medicationStatus, "unknown");
	assert.equal(missing.acuteEffect, "unknown");

	const onlyTriggers = exportDay("2026-03-02", { triggers: ["Sleep"] }, meds);
	assert.equal(onlyTriggers.logged, false);
	assert.equal(onlyTriggers.pain, "unknown");
});

test("unreported medication is unknown, not none; listed medication is taken", () => {
	assert.equal(exportDay("2026-03-01", { pain: "none" }, meds).medicationStatus, "unknown");
	assert.equal(exportDay("2026-03-01", { pain: "none", medication_status: "none" }, meds).medicationStatus, "none");
	const taken = exportDay("2026-03-01", { pain: "severe", medication: ["Sumatriptan 50mg", "Paracetamol"] }, meds);
	assert.equal(taken.medicationStatus, "taken");
	assert.deepEqual(taken.classes, ["triptan", "simple-analgesic"]);
	assert.equal(exportDay("2026-03-01", { pain: "mild", medication_status: "taken" }, meds).medicationStatus, "taken");
});

test("the period includes both ends and every day in between", () => {
	const list = days("2026-02-27", "2026-03-02", { "2026-02-28": { pain: "none" } });
	assert.deepEqual(
		list.map((d) => d.date),
		["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"],
	);
	assert.deepEqual(list.map((d) => d.logged), [false, true, false, false]);
});

test("a period is checked before anything is written", () => {
	assert.deepEqual(checkPeriod("2026-03-01", "2026-03-31", "2026-12-17"), { ok: true, days: 31 });
	assert.equal(checkPeriod("2026-03-31", "2026-03-01", "2026-12-17").ok, false);
	assert.equal(checkPeriod("2026-02-30", "2026-03-01", "2026-12-17").ok, false);
	assert.equal(checkPeriod("", "2026-03-01", "2026-12-17").ok, false);
	assert.equal(checkPeriod("2027-01-01", "2027-01-31", "2026-12-17").ok, false);
	// Days that have not happened yet would read as "not logged".
	assert.equal(checkPeriod("2026-12-01", "2026-12-31", "2026-12-17").ok, false);
	assert.deepEqual(checkPeriod("2026-12-01", "2026-12-17", "2026-12-17"), { ok: true, days: 17 });
	assert.equal(checkPeriod("2000-01-01", "2026-12-17", "2026-12-17").ok, false);
});

test("medication is counted in days per class, per month, never in doses", () => {
	const notes: Record<string, Frontmatter> = {};
	// Twelve triptan days in March, one of them with two triptan doses listed.
	for (let d = 1; d <= 12; d++) notes[`2026-03-${String(d).padStart(2, "0")}`] = { pain: "severe", medication: ["Sumatriptan"] };
	notes["2026-03-05"] = { pain: "severe", medication: ["Sumatriptan 50mg", "Sumatriptan 50mg", "Ibuprofen"] };
	notes["2026-04-02"] = { pain: "moderate", medication: ["Ibuprofen"], acute_effect: "came-back" };
	notes["2026-04-03"] = { pain: "none", medication_status: "none" };
	const s = summarize(days("2026-03-01", "2026-04-10", notes));
	assert.equal(s.days, 41);
	assert.equal(s.logged, 14);
	assert.equal(s.unknown, 27);
	assert.equal(s.painFree, 1);
	assert.equal(s.headache, 13);
	assert.equal(s.medication, 13);
	assert.equal(s.noMedication, 1);
	assert.equal(s.medicationUnknown, 27);
	assert.equal(s.byClass.triptan, 12);
	assert.equal(s.byClass["simple-analgesic"], 2);
	assert.equal(s.months.length, 2);
	assert.deepEqual(
		s.months.map((m) => [m.month, m.days, m.whole, m.byClass.triptan, m.byClass["simple-analgesic"]]),
		[
			["2026-03", 31, true, 12, 1],
			["2026-04", 10, false, 0, 1],
		],
	);
	assert.deepEqual(s.acuteEffects, [["unknown", 12], ["came-back", 1]]);
});

test("triggers count days, case-insensitively, most frequent first", () => {
	const s = summarize(
		days("2026-05-01", "2026-05-03", {
			"2026-05-01": { pain: "moderate", triggers: ["Sleep", "Stress"] },
			"2026-05-02": { pain: "moderate", triggers: ["sleep"] },
		}),
	);
	assert.deepEqual(s.triggers, [["Sleep", 2], ["Stress", 1]]);
	// The same trigger twice on one day, in two spellings, is one day.
	const once = summarize(days("2026-05-01", "2026-05-01", { "2026-05-01": { pain: "mild", triggers: ["Sleep", "sleep "] } }));
	assert.deepEqual(once.triggers, [["Sleep", 1]]);
});

test("the CSV has one row per day, with unknown days spelled out", () => {
	const csv = exportCsv(
		days("2026-06-01", "2026-06-03", {
			"2026-06-01": { pain: "severe", medication: ["Sumatriptan"], acute_effect: "stayed-away", triggers: ["Sleep", "Food"] },
			"2026-06-02": { pain: "none", medication_status: "none" },
		}),
	);
	const lines = csv.split("\r\n");
	assert.equal(lines.length, 5); // header, three days, empty after the last line ending
	assert.equal(lines[0], "\ufeffdate,logged,status,pain,medication_status,medication,medication_classes,acute_effect,triggers");
	assert.equal(lines[1], "2026-06-01,yes,Severe pain,severe,taken,Sumatriptan,triptan,stayed-away,Sleep; Food");
	assert.equal(lines[2], "2026-06-02,yes,No pain,none,none,,,,");
	assert.equal(lines[3], "2026-06-03,no,Not logged,unknown,unknown,,,,");
	assert.equal(lines[4], "");
});

test("CSV cells are quoted and never run as spreadsheet formulas", () => {
	assert.equal(csvCell("plain"), "plain");
	assert.equal(csvCell('a, "b"'), '"a, ""b"""');
	assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
	assert.equal(csvCell("+1"), "'+1");
	assert.equal(csvCell("@x"), "'@x");
	assert.equal(csvCell(" =1+1"), "' =1+1");
	assert.equal(csvCell("line\nbreak"), '"line\nbreak"');
});

test("the Markdown summary states unknown days, ICHD-3 reference and no advice", () => {
	const md = exportMarkdown(
		days("2026-07-01", "2026-07-03", {
			"2026-07-01": { pain: "severe", medication: ["Sumatriptan | 50mg"], triggers: ["Sleep", "#work", "![[Private]]"] },
		}),
		"2026-12-17",
		"headache-diary-2026-07-01-to-2026-07-03.csv",
	);
	assert.match(md, /^# Headache diary 2026-07-01 to 2026-07-03/);
	assert.match(md, /\[\[headache-diary-2026-07-01-to-2026-07-03\.csv\]\]/);
	assert.match(md, /\| Not logged \(unknown\) \| 2 \|/);
	assert.match(md, /\| Not reported \(unknown\) \| 2 \|/);
	assert.match(md, /\| 2026-07 \(partial\) \| 3 \| 1 \| 1 \| 1 \| 0 \| 0 \|/);
	assert.match(md, /triptans on 10 or more days a month/);
	assert.match(md, /simple pain relievers on 15 or more days a month/);
	assert.match(md, /no diagnosis and gives no advice/);
	assert.match(md, /\| 2026-07-01 \| Severe pain \| Sumatriptan \\\| 50mg \| Unknown \| Sleep, \\#work, \\!\\\[\\\[Private\\\]\\\] \|/);
	assert.doesNotMatch(md, /(^|[^\\])!\[\[/m);
	assert.doesNotMatch(md, /^---/);
	assert.match(md, /\| 2026-07-02 \| Not logged \| Unknown \| — \| — \|/);
	assert.doesNotMatch(md, /\| 2026-07-02 \| No pain/);
});

test("the summary note gets the vault's extra properties", () => {
	const md = exportMarkdown(days("2026-07-01", "2026-07-01", {}), "2026-12-17", "x.csv", { type: "export", category: "health" });
	assert.ok(md.startsWith('---\ntype: "export"\ncategory: "health"\n---\n\n# Headache diary'));
});

test("an export never overwrites: a taken name gets the next number", () => {
	const base = exportBase("headache-diary", "2026-01-01", "2026-03-31");
	assert.equal(base, "headache-diary/exports/headache-diary-2026-01-01-to-2026-03-31");
	assert.equal(freeBase(base, () => false), base);
	assert.equal(exportBase("", "2026-01-01", "2026-01-31"), "exports/headache-diary-2026-01-01-to-2026-01-31");
	const taken = new Set([`${base}.md`, `${base} 2.csv`]);
	assert.equal(freeBase(base, (p) => taken.has(p)), `${base} 3`);
});
