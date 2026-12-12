// Dashboard statistics on hand-made synthetic diaries.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, type Frontmatter } from "../src/diary.ts";
import {
	addMonths,
	daysBetween,
	daysInMonth,
	daysSinceHeadache,
	monthSeries,
	monthSummary,
	painFreeStreaks,
	toRecord,
	trend,
	triggerStats,
	episodes,
	summarizeEpisodes,
	weekday,
	weekdayShares,
	type Diary,
} from "../src/stats.ts";

function diary(days: Record<string, Frontmatter>): Diary {
	return new Map(
		Object.entries(days).map(([date, fm]) => [
			date,
			toRecord(date, fm, DEFAULT_SETTINGS.medications),
		]),
	);
}

const none = { pain: "none" };
const pain = { pain: "moderate" };
const severe = { pain: "severe" };
const tension = { pain: "moderate", headache_type: "tension" };

test("calendar helpers", () => {
	assert.equal(addMonths("2026-12", 1), "2027-01");
	assert.equal(addMonths("2026-01", -1), "2025-12");
	assert.equal(addMonths("2026-03", -14), "2025-01");
	assert.equal(daysInMonth("2024-02"), 29);
	assert.equal(daysInMonth("2026-02"), 28);
	assert.equal(weekday("2026-12-14"), 0); // Monday
	assert.equal(weekday("2026-12-13"), 6); // Sunday
	assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2); // across the DST change
});

test("a month summary counts days, and unknown is never pain-free", () => {
	const d = diary({
		"2026-07-01": none,
		"2026-07-02": {
			...severe,
			medication: ["Sumatriptan", "Paracetamol"],
			medication_status: "taken",
		},
		"2026-07-03": {
			...pain,
			medication: ["Ibuprofen"],
			medication_status: "taken",
		},
		"2026-07-04": tension,
		"2026-07-05": { medication_status: "taken" },
		"2026-07-06": { triggers: ["Sleep"] },
		"2026-07-20": severe, // after "today": not counted
	});
	const s = monthSummary(d, "2026-07", "2026-07-10");
	assert.deepEqual(
		{ ...s },
		{
			month: "2026-07",
			elapsed: 10,
			logged: 4,
			painFree: 1,
			headache: 3,
			severe: 1,
			nonSevere: 2,
			tension: 1,
			medication: 3,
			triptan: 1,
			analgesic: 2,
		},
	);
});

test("series run oldest first across a year boundary", () => {
	const d = diary({
		"2025-12-31": pain,
		"2026-01-01": pain,
		"2026-02-10": severe,
	});
	const series = monthSeries(d, "2026-02", 3, "2026-02-15");
	assert.deepEqual(
		series.map((m) => [m.month, m.headache, m.elapsed]),
		[
			["2025-12", 1, 31],
			["2026-01", 1, 31],
			["2026-02", 1, 15],
		],
	);
});

test("days since the last headache", () => {
	assert.equal(daysSinceHeadache(diary({}), "2026-07-10"), null);
	assert.equal(
		daysSinceHeadache(
			diary({ "2026-07-03": pain, "2026-07-08": none, "2026-07-12": severe }),
			"2026-07-10",
		),
		7,
	);
	assert.equal(
		daysSinceHeadache(diary({ "2026-07-10": tension }), "2026-07-10"),
		0,
	);
});

test("pain-free streaks: a gap ends a run; an unlogged today still counts yesterday's run", () => {
	const d = diary({
		"2026-07-01": none,
		"2026-07-02": none,
		"2026-07-03": none,
		"2026-07-04": pain,
		"2026-07-05": none,
		// 07-06 not logged
		"2026-07-07": none,
		"2026-07-08": none,
	});
	assert.deepEqual(
		{ ...painFreeStreaks(d, "2026-07-09") },
		{ current: 2, longest: 3, longestEnd: "2026-07-03" },
	);
	assert.equal(painFreeStreaks(d, "2026-07-08").current, 2);
	const afterPain = diary({ "2026-07-07": none, "2026-07-08": pain });
	assert.equal(painFreeStreaks(afterPain, "2026-07-08").current, 0);
	assert.equal(painFreeStreaks(afterPain, "2026-07-10").current, 0);
});

test("weekday shares use logged days only", () => {
	// Sundays: 2026-07-05, 07-12, 07-19 (two headaches, one pain-free); Monday 07-06 pain-free.
	const d = diary({
		"2026-07-05": pain,
		"2026-07-12": severe,
		"2026-07-19": none,
		"2026-07-06": none,
		"2026-07-13": { triggers: ["Food"] },
	});
	const shares = weekdayShares(d, "2026-07-01", "2026-07-31");
	assert.deepEqual(
		{ ...shares[6] },
		{ weekday: 6, logged: 3, headache: 2, share: 2 / 3 },
	);
	assert.deepEqual(
		{ ...shares[0] },
		{ weekday: 0, logged: 1, headache: 0, share: 0 },
	);
	assert.equal(shares[2].share, null);
});

test("trend uses full months only and compares the last three with the three before", () => {
	const days: Record<string, Frontmatter> = {};
	// Jan–Jun 2026: 2, 2, 2, 4, 4, 4 headache days; July (running) has 9.
	const perMonth = [2, 2, 2, 4, 4, 4, 9];
	perMonth.forEach((count, i) => {
		const month = `2026-${String(i + 1).padStart(2, "0")}`;
		for (let n = 1; n <= count; n++)
			days[`${month}-${String(n).padStart(2, "0")}`] = pain;
		days[`${month}-28`] = none;
	});
	const series = monthSeries(diary(days), "2026-07", 7, "2026-07-15");
	const t = trend(series, "2026-07-15");
	assert.equal(t.average, 3);
	assert.equal(t.last3, 4);
	assert.equal(t.change, 2);
	assert.equal(trend(series.slice(-3), "2026-07-15").change, null);
});

test("embed: show picks sections in order, ignores unknown names, defaults to all", async () => {
	const { parseSections, SECTIONS } = await import("../src/dashboard-sections.ts");
	assert.deepEqual(parseSections(""), [...SECTIONS]);
	assert.deepEqual(parseSections("show: months, Calendar, bogus, months, today"), ["months", "calendar"]);
	assert.deepEqual(parseSections("show: grid, patterns"), ["grid", "patterns"]);
	assert.deepEqual(parseSections("# note\nshow:stats"), ["stats"]);
	assert.deepEqual(parseSections("show: nothing"), [...SECTIONS]);
	const { pickedSections } = await import("../src/dashboard-sections.ts");
	assert.equal(pickedSections(""), null);
	assert.equal(pickedSections("show: nothing"), null);
	assert.deepEqual(pickedSections("Show: years"), ["years"]);
});

test("trend gives no comparison across a month with nothing logged", () => {
	const days: Record<string, Frontmatter> = {};
	for (const month of ["2026-01", "2026-02", "2026-04", "2026-05", "2026-06"]) days[`${month}-02`] = pain;
	const series = monthSeries(diary(days), "2026-07", 7, "2026-07-15");
	const t = trend(series, "2026-07-15");
	assert.equal(t.last3, 1);
	assert.equal(t.change, null); // March is empty, so Jan–Mar is no fair window
	assert.equal(t.average, 1);
});

test("triggers: share of headache days and headache rate with and without", () => {
	const d = diary({
		"2026-07-01": { ...pain, triggers: ["Sleep"] },
		"2026-07-02": { ...severe, triggers: ["sleep", "Stress"] },
		"2026-07-03": { ...none, triggers: ["Sleep"] },
		"2026-07-04": pain,
		"2026-07-05": none,
		"2026-07-06": { triggers: ["Sleep"] }, // not logged: ignored
	});
	const [sleep, stress] = triggerStats(d, "2026-07-01", "2026-07-31");
	assert.deepEqual({ ...sleep }, { name: "Sleep", days: 3, headacheDays: 2, shareOfHeadache: 2 / 3, rateWith: 2 / 3, rateWithout: 1 / 2 });
	assert.equal(stress.name, "Stress");
	assert.equal(stress.headacheDays, 1);
});

test("episodes: consecutive headache days, broken by a gap or a pain-free day", () => {
	const d = diary({
		"2026-07-01": pain,
		"2026-07-02": severe,
		"2026-07-03": tension,
		"2026-07-04": none,
		"2026-07-05": pain,
		// 07-06 not logged
		"2026-07-07": pain,
		"2026-07-31": pain,
		"2026-08-01": pain,
	});
	const list = episodes(d, "2026-07-01", "2026-08-31");
	assert.deepEqual(
		list.map((e) => [e.start, e.length, e.severe]),
		[
			["2026-07-01", 3, true],
			["2026-07-05", 1, false],
			["2026-07-07", 1, false],
			["2026-07-31", 2, false],
		],
	);
	const s = summarizeEpisodes(list);
	assert.equal(s.count, 4);
	assert.equal(s.averageLength, 7 / 4);
	assert.equal(s.longest?.start, "2026-07-01");
	assert.equal(s.multiDay, 2);
	assert.equal(summarizeEpisodes([]).averageLength, null);
});

test("year summaries add up months; the running year compares with the same days last year", async () => {
	const { yearSummary, sameDayLastYear } = await import("../src/stats.ts");
	const d = diary({ "2025-02-10": pain, "2025-11-30": severe, "2026-01-05": pain, "2026-03-01": { ...severe, medication: ["Sumatriptan"], medication_status: "taken" } });
	const y2025 = yearSummary(d, 2025, "2026-03-10");
	assert.deepEqual([y2025.month, y2025.elapsed, y2025.headache, y2025.severe], ["2025", 365, 2, 1]);
	const y2026 = yearSummary(d, 2026, "2026-03-10");
	assert.deepEqual([y2026.elapsed, y2026.headache, y2026.triptan], [69, 2, 1]);
	const lastYearSoFar = yearSummary(d, 2025, sameDayLastYear("2026-03-10"));
	assert.deepEqual([lastYearSoFar.elapsed, lastYearSoFar.headache], [69, 1]);
	assert.equal(sameDayLastYear("2024-02-29"), "2023-02-28");
	assert.equal(yearSummary(d, 2024, "2026-03-10").elapsed, 366);
	assert.equal(yearSummary(d, 2027, "2026-03-10").elapsed, 0);
	assert.equal(yearSummary(d, 2026, "2025-12-31").elapsed, 0);
});
