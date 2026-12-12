// The diary rules, with synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	applyUriLog,
	dateKey,
	dayPath,
	describeUriLog,
	isDateKey,
	normalizeSettings,
	parseUri,
	setNoMedication,
	clearNoMedication,
	clearPain,
	setPain,
	shiftDate,
	toggleMedication,
	toggleTrigger,
	type Frontmatter,
} from "../src/diary.ts";

const D = "2026-03-14";

test("dates", () => {
	assert.equal(dateKey(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
	assert.ok(isDateKey("2024-02-29"));
	assert.ok(!isDateKey("2026-02-29"));
	assert.ok(!isDateKey("2026-3-1"));
	assert.equal(shiftDate("2026-03-01", -1), "2026-02-28");
	assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
});

test("day path stays inside the folder", () => {
	assert.equal(dayPath("headache-diary", D), "headache-diary/2026-03-14.md");
	assert.equal(dayPath(" Health / ../Diary/ ", D), "Health/Diary/2026-03-14.md");
	assert.equal(dayPath("", D), "2026-03-14.md");
});

test("pain replaces an estimate", () => {
	const fm: Frontmatter = { pain: "none", pain_estimated: true };
	setPain(fm, D, "severe");
	assert.deepEqual(fm, { pain: "severe", date: D });
});

test("medication: adding marks taken, removing the last makes it unknown, never none", () => {
	const fm: Frontmatter = {};
	toggleMedication(fm, D, "Sumatriptan");
	assert.deepEqual(fm, { date: D, medication: ["Sumatriptan"], medication_status: "taken" });
	toggleMedication(fm, D, "sumatriptan");
	assert.deepEqual(fm, { date: D });
});

test("medication: none clears the list; a later dose replaces none", () => {
	const fm: Frontmatter = { medication: ["Paracetamol"], medication_status: "taken" };
	setNoMedication(fm, D);
	assert.deepEqual({ ...fm }, { medication_status: "none", date: D });
	toggleMedication(fm, D, "Ibuprofen");
	assert.equal(fm.medication_status, "taken");
	assert.deepEqual(fm.medication, ["Ibuprofen"]);
});

test("hand-edited values are kept", () => {
	const fm: Frontmatter = { triggers: "Weather", note: "kept" };
	toggleTrigger(fm, D, "Sleep");
	assert.deepEqual(fm.triggers, ["Weather", "Sleep"]);
	assert.equal(fm.note, "kept");
	toggleTrigger(fm, D, "Weather");
	toggleTrigger(fm, D, "Sleep");
	assert.ok(!("triggers" in fm));
});

test("uri: open, log and errors", () => {
	const today = "2026-03-14";
	assert.deepEqual(parseUri({ action: "headache-diary" }, today), { kind: "open", date: today });
	assert.deepEqual(parseUri({ date: "2026-03-10" }, today), { kind: "open", date: "2026-03-10" });

	const result = parseUri({ pain: "Severe", medication: "Sumatriptan, Paracetamol", trigger: "Sleep" }, today);
	assert.equal(result.kind, "log");
	if (result.kind !== "log") return;
	assert.equal(describeUriLog(result.log), "Severe pain, Sumatriptan, Paracetamol, Sleep");
	const fm: Frontmatter = {};
	applyUriLog(fm, result.log);
	assert.deepEqual(fm, {
		date: today,
		pain: "severe",
		medication: ["Sumatriptan", "Paracetamol"],
		medication_status: "taken",
		triggers: ["Sleep"],
	});

	const none = parseUri({ medication: "none" }, today);
	assert.ok(none.kind === "log" && none.log.noMedication && none.log.medication.length === 0);

	assert.equal(parseUri({ pain: "awful" }, today).kind, "error");
	assert.equal(parseUri({ pain: "mild", date: "2026-03-15" }, today).kind, "error");
	assert.equal(parseUri({ pain: "mild", date: "14-03-2026" }, today).kind, "error");
});

test("uri: logging twice does not duplicate", () => {
	const result = parseUri({ medication: "Sumatriptan" }, D);
	assert.equal(result.kind, "log");
	if (result.kind !== "log") return;
	const fm: Frontmatter = {};
	applyUriLog(fm, result.log);
	applyUriLog(fm, result.log);
	assert.deepEqual(fm.medication, ["Sumatriptan"]);
});

test("settings are repaired, not trusted", () => {
	const defaults = normalizeSettings(undefined);
	assert.equal(defaults.folder, "headache-diary");
	assert.ok(defaults.medications.length > 0);
	const repaired = normalizeSettings({
		folder: "../",
		medications: [{ name: " Rizatriptan ", class: "triptan" }, { name: "" }, { name: "X", class: "bogus" }, "junk"],
		triggers: ["Sleep", "sleep", " ", 3],
	});
	assert.equal(repaired.folder, "headache-diary");
	assert.deepEqual(repaired.medications, [
		{ name: "Rizatriptan", class: "triptan" },
		{ name: "X", class: "other" },
	]);
	assert.deepEqual(repaired.triggers, ["Sleep"]);
});

test("tapping a choice again returns it to unknown", () => {
	const fm: Frontmatter = {};
	setPain(fm, D, "mild");
	clearPain(fm, D);
	assert.ok(!("pain" in fm));
	setNoMedication(fm, D);
	clearNoMedication(fm, D);
	assert.ok(!("medication_status" in fm));
	toggleMedication(fm, D, "Ibuprofen", true);
	clearNoMedication(fm, D);
	assert.equal(fm.medication_status, "taken");
});

test("uri: none mixed with a medication is refused; duplicate medication settings merge", () => {
	assert.equal(parseUri({ medication: "none,Sumatriptan" }, D).kind, "error");
	const s = normalizeSettings({ medications: [{ name: "Ibuprofen" }, { name: "ibuprofen " }] });
	assert.equal(s.medications.length, 1);
});

test("a medication with a dose matches its setting; the longest name wins", async () => {
	const { sameMedication } = await import("../src/diary.ts");
	const { medicationClasses } = await import("../src/overview.ts");
	assert.ok(sameMedication("Rizatriptan 5mg", "rizatriptan"));
	assert.ok(sameMedication("Rizatriptan (half)", "Rizatriptan"));
	assert.ok(!sameMedication("Rizatriptanx", "Rizatriptan"));
	assert.ok(!sameMedication("Paracetamol", ""));
	const meds = [
		{ name: "Rizatriptan", class: "triptan" as const },
		{ name: "Para", class: "other" as const },
		{ name: "Paracetamol", class: "simple-analgesic" as const },
	];
	assert.deepEqual(medicationClasses({ medication: ["Rizatriptan 5mg", "Paracetamol 1000mg"] }, meds), ["triptan", "simple-analgesic"]);
	const fm: Frontmatter = { medication: ["Rizatriptan 5mg"], medication_status: "taken" };
	toggleMedication(fm, D, "Rizatriptan", false);
	assert.ok(!("medication" in fm));
});

test("extra properties: parsed from text, reserved keys refused, never overwriting", async () => {
	const { parseProperties, applyExtraProperties } = await import("../src/diary.ts");
	assert.deepEqual(parseProperties("type: entry\ncategory: headache-day\npain: severe\nbad key: x\n: nothing"), { type: "entry", category: "headache-day" });
	assert.deepEqual(normalizeSettings({}).extraProperties, {});
	const fm: Frontmatter = { type: "mine" };
	applyExtraProperties(fm, { type: "entry", category: "headache-day" });
	assert.deepEqual(fm, { type: "mine", category: "headache-day" });
});

test("a name ending in a digit takes no further digits; the best match owns an item", async () => {
	const { sameMedication, matchMedication } = await import("../src/diary.ts");
	assert.ok(!sameMedication("Vitamin B12", "Vitamin B1"));
	assert.ok(sameMedication("Vitamin B1 100mg", "Vitamin B1"));
	const meds = [
		{ name: "Sumatriptan", class: "triptan" as const },
		{ name: "Sumatriptan nasal", class: "triptan" as const },
	];
	assert.equal(matchMedication("Sumatriptan nasal 20mg", meds)?.name, "Sumatriptan nasal");
	assert.equal(matchMedication("Sumatriptan 50mg", meds)?.name, "Sumatriptan");
	// Adding the tablet keeps the nasal spray; removing the tablet keeps it too.
	const fm: Frontmatter = { medication: ["Sumatriptan nasal 20mg"], medication_status: "taken" };
	toggleMedication(fm, D, "Sumatriptan", true, meds);
	assert.deepEqual(fm.medication, ["Sumatriptan nasal 20mg", "Sumatriptan"]);
	toggleMedication(fm, D, "Sumatriptan", false, meds);
	assert.deepEqual(fm.medication, ["Sumatriptan nasal 20mg"]);
});

test("extra properties skip empty values and reserved keys in any case", async () => {
	const { parseProperties } = await import("../src/diary.ts");
	assert.deepEqual(parseProperties("type:\nPain: severe\nDate: x\ncategory: headache-day"), { category: "headache-day" });
});
