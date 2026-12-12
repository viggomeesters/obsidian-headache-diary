// The four quick choices and their colours, with synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { applyUriLog, clearStatus, dayStatus, parseUri, setPain, setStatus, type Frontmatter } from "../src/diary.ts";
import { overviewBase, statusFormula } from "../src/overview.ts";

const D = "2026-03-14";

test("status reads every pain value; unknown stays unknown", () => {
	assert.equal(dayStatus({}), "unknown");
	assert.equal(dayStatus({ pain: "" }), "unknown");
	assert.equal(dayStatus({ pain: "none" }), "none");
	assert.equal(dayStatus({ pain: "mild" }), "pain");
	assert.equal(dayStatus({ pain: "moderate" }), "pain");
	assert.equal(dayStatus({ pain: "severe" }), "severe");
	assert.equal(dayStatus({ pain: "moderate", headache_type: "tension" }), "tension");
	assert.equal(dayStatus({ pain: "none", headache_type: "tension" }), "none");
	assert.equal(dayStatus({ headache_type: "tension" }), "unknown");
});

test("tension stores moderate pain with a marker; another choice removes only that marker", () => {
	const fm: Frontmatter = {};
	setStatus(fm, D, "tension");
	assert.deepEqual({ ...fm }, { date: D, pain: "moderate", headache_type: "tension" });
	setStatus(fm, D, "severe");
	assert.deepEqual({ ...fm }, { date: D, pain: "severe" });
	const migraine: Frontmatter = { pain: "severe", headache_type: "migraine" };
	setStatus(migraine, D, "pain");
	assert.equal(migraine.headache_type, "migraine");
	assert.equal(migraine.pain, "moderate");
});

test("pain present keeps a hand-entered mild; clearing tension removes the marker", () => {
	const fm: Frontmatter = { pain: "mild" };
	setStatus(fm, D, "pain");
	assert.equal(fm.pain, "mild");
	setStatus(fm, D, "tension");
	clearStatus(fm, D);
	assert.deepEqual({ ...fm }, { date: D });
	const exact: Frontmatter = { pain: "moderate", headache_type: "tension" };
	setPain(exact, D, "severe");
	assert.ok(!("headache_type" in exact));
});

test("links take the four words and the exact pains", () => {
	const log = (pain: string): Frontmatter => {
		const r = parseUri({ pain }, D);
		assert.equal(r.kind, "log", pain);
		const fm: Frontmatter = {};
		if (r.kind === "log") applyUriLog(fm, r.log);
		return fm;
	};
	assert.deepEqual(log("tension"), { date: D, pain: "moderate", headache_type: "tension" });
	assert.equal(log("pain").pain, "moderate");
	assert.equal(log("present").pain, "moderate");
	assert.equal(log("mild").pain, "mild");
	assert.equal(parseUri({ pain: "constructor" }, D).kind, "error");
	assert.equal(parseUri({ pain: "toString" }, D).kind, "error");
});

test("the base status column uses the diary colours", () => {
	const formula = statusFormula();
	for (const shown of ["🟢 No pain", "🟠 Pain present", "🔴 Severe pain", "🔵 Tension", "◌ Not logged"]) {
		assert.ok(formula.includes(shown), shown);
	}
	const parsed = parse(overviewBase("headache-diary")) as { formulas: Record<string, string>; views: { order: string[] }[] };
	assert.equal(parsed.formulas.status, formula);
	assert.ok(parsed.views.every((view) => view.order.includes("formula.status")));
});

test("links on a tension day; clearing keeps other headache types", () => {
	const onTension = (pain: string): Frontmatter => {
		const fm: Frontmatter = { pain: "moderate", headache_type: "tension" };
		const r = parseUri({ pain }, D);
		if (r.kind === "log") applyUriLog(fm, r.log);
		return fm;
	};
	assert.ok(!("headache_type" in onTension("moderate")));
	assert.deepEqual({ ...onTension("none") }, { pain: "none", date: D });
	const migraine: Frontmatter = { pain: "severe", headache_type: "migraine" };
	clearStatus(migraine, D);
	assert.deepEqual({ ...migraine }, { headache_type: "migraine", date: D });
});

/** A tiny evaluator of the base formula's branches, to keep it in step with dayStatus(). */
function formulaStatus(fm: Frontmatter): string {
	const formula = statusFormula();
	const pain = fm.pain;
	const valid = pain === "mild" || pain === "moderate" || pain === "severe";
	const pick = (label: string) => {
		assert.ok(formula.includes(label));
		return label;
	};
	if (pain === "none") return pick("🟢 No pain");
	if (!valid) return fm.headache_reported === true ? pick("🟠 Headache, level unknown") : pick("◌ Not logged");
	if (fm.headache_type === "tension") return pick("🔵 Tension");
	return pain === "severe" ? pick("🔴 Severe pain") : pick("🟠 Pain present");
}

test("the base formula and dayStatus agree", () => {
	const shown = { none: "🟢 No pain", pain: "🟠 Pain present", severe: "🔴 Severe pain", tension: "🔵 Tension", reported: "🟠 Headache, level unknown", unknown: "◌ Not logged" };
	const order = ["note.pain == \"none\"", "!(note.pain == \"mild\"", "if(note.headache_type == \"tension\"", "if(note.pain == \"severe\""];
	const formula = statusFormula();
	const at = order.map((part) => formula.indexOf(part));
	assert.ok(at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1])), "branch order");
	const cases: Frontmatter[] = [
		{}, { pain: "" }, { pain: "Severe" }, { pain: ["severe"] }, { pain: "none" }, { pain: "none", headache_type: "tension" },
		{ pain: "mild" }, { pain: "moderate" }, { pain: "severe" }, { pain: "severe", headache_type: "tension" }, { headache_type: "tension" },
		{ headache_reported: true }, { headache_reported: "true" }, { pain: "none", headache_reported: true },
	];
	for (const fm of cases) assert.equal(formulaStatus(fm), shown[dayStatus(fm)], JSON.stringify(fm));
});

test("a reported headache without a level counts as a headache day until a level replaces it", async () => {
	const { toRecord, monthSummary } = await import("../src/stats.ts");
	const { DEFAULT_SETTINGS } = await import("../src/diary.ts");
	assert.equal(dayStatus({ headache_reported: true }), "reported");
	const d = new Map([["2026-03-14", toRecord("2026-03-14", { headache_reported: true }, DEFAULT_SETTINGS.medications)]]);
	const s = monthSummary(d, "2026-03", "2026-03-31");
	assert.deepEqual([s.logged, s.headache, s.severe, s.nonSevere], [1, 1, 0, 1]);
	const fm: Frontmatter = { headache_reported: true };
	setStatus(fm, D, "severe");
	assert.deepEqual({ ...fm }, { date: D, pain: "severe" });
	const both: Frontmatter = { pain: "mild", headache_reported: true };
	clearStatus(both, D);
	assert.equal(dayStatus(both), "unknown");
});
