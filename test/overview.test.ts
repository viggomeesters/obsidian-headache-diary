// The overview base and medication classes, with synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { DEFAULT_SETTINGS, type Frontmatter } from "../src/diary.ts";
import { basePath, medicationClasses, overviewBase, syncMedicationClasses } from "../src/overview.ts";

const meds = DEFAULT_SETTINGS.medications; // Sumatriptan: triptan; Paracetamol, Ibuprofen: simple-analgesic

test("classes follow the settings, in a fixed order; unknown names are other", () => {
	assert.deepEqual(medicationClasses({ medication: ["ibuprofen", "Sumatriptan"] }, meds), ["triptan", "simple-analgesic"]);
	assert.deepEqual(medicationClasses({ medication: ["Herbal tea"] }, meds), ["other"]);
	assert.deepEqual(medicationClasses({}, meds), []);
});

test("sync writes, updates and removes the class property", () => {
	const fm: Frontmatter = { medication: ["Paracetamol"] };
	assert.equal(syncMedicationClasses(fm, meds), true);
	assert.deepEqual(fm.medication_class, ["simple-analgesic"]);
	assert.equal(syncMedicationClasses(fm, meds), false);
	delete fm.medication;
	assert.equal(syncMedicationClasses(fm, meds), true);
	assert.ok(!("medication_class" in fm));
	const reclassified = [{ name: "Paracetamol", class: "other" as const }];
	const day: Frontmatter = { medication: ["Paracetamol"], medication_class: ["simple-analgesic"] };
	assert.equal(syncMedicationClasses(day, reclassified), true);
	assert.deepEqual(day.medication_class, ["other"]);
});

test("base path and scope", () => {
	assert.equal(basePath("headache-diary"), "headache-diary/headache-diary.base");
	assert.equal(basePath(" health/ ../diary "), "health/diary/headache-diary.base");
	const base = overviewBase("health/headache-diary");
	assert.match(base, /file\.folder == "health\/headache-diary"/);
	for (const view of ["This month", "Per month", "Headache days", "Medication days"]) {
		assert.ok(base.includes(`name: ${view}`), view);
	}
	assert.ok(!/\t/.test(base), "YAML must not contain tabs");
});

interface Parsed {
	filters: { and: string[] };
	views: { name: string }[];
	formulas: Record<string, string>;
}

test("the base is valid YAML and a tricky folder name stays one literal", () => {
	for (const folder of [`Mike's "diary"`, "back\\slash", "hoofdpijn – dagboek", 'x") || true || ("']) {
		const parsed = parse(overviewBase(folder)) as Parsed;
		assert.equal(parsed.filters.and[0], `file.folder == ${JSON.stringify(folder)}`, folder);
		assert.equal(parsed.filters.and[2], "/^\\d{4}-\\d{2}-\\d{2}$/.matches(file.basename)");
		assert.deepEqual(parsed.views.map((v) => v.name), ["This month", "Per month", "Headache days", "Medication days"]);
		assert.equal(parsed.formulas.logged, 'if(note.pain == "none" || note.pain == "mild" || note.pain == "moderate" || note.pain == "severe" || note.headache_reported == true, 1, 0)');
	}
});

test("strings instead of lists and names outside the settings still classify", () => {
	assert.deepEqual(medicationClasses({ medication: "Sumatriptan" }, meds), ["triptan"]);
	const fm: Frontmatter = { medication: ["Ibuprofen"], medication_class: "triptan" };
	assert.equal(syncMedicationClasses(fm, meds), true);
	assert.deepEqual(fm.medication_class, ["simple-analgesic"]);
});
