// Writes a made-up diary (synthetic, never real health data) for screenshots and
// manual testing: node scripts/make-fixtures.mjs <vault>/headache-diary [until YYYY-MM-DD]
// Deterministic: the same seed gives the same days. Sundays and some months run higher.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [folder, until = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
if (!folder) {
	console.error("usage: node scripts/make-fixtures.mjs <folder> [until YYYY-MM-DD]");
	process.exit(1);
}

let seed = 20261212;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const start = new Date(Date.UTC(Number(until.slice(0, 4)) - 1, 0, 1));
const end = new Date(`${until}T00:00:00Z`);
mkdirSync(folder, { recursive: true });
let count = 0;
let skipped = 0;
for (let day = start; day <= end; day = new Date(day.getTime() + 86_400_000)) {
	const date = day.toISOString().slice(0, 10);
	if (random() < 0.06) continue; // not logged
	const sunday = day.getUTCDay() === 0;
	const month = day.getUTCMonth();
	const chance = 0.16 + (sunday ? 0.22 : 0) + ([5, 6, 9].includes(month) ? 0.08 : 0);
	const lines = [`date: ${date}`];
	let note = "";
	if (random() < chance) {
		const roll = random();
		const tension = roll < 0.15;
		const severe = !tension && roll > 0.7;
		lines.push(`pain: ${severe ? "severe" : "moderate"}`);
		if (tension) lines.push("headache_type: tension");
		const meds = [];
		if (severe || random() < 0.35) meds.push("Sumatriptan");
		if (random() < 0.5) meds.push("Paracetamol");
		if (meds.length) {
			lines.push("medication_status: taken", "medication:", ...meds.map((m) => `  - ${m}`));
			const classes = [meds.includes("Sumatriptan") && "triptan", meds.includes("Paracetamol") && "simple-analgesic"].filter(Boolean);
			lines.push("medication_class:", ...classes.map((c) => `  - ${c}`));
		} else lines.push("medication_status: none");
		if (random() < 0.4) lines.push("triggers:", `  - ${["Sleep", "Stress", "Food"][Math.floor(random() * 3)]}`);
		if (random() < 0.3) {
			const label = tension ? "Tension" : severe ? "Severe pain" : "Pain present";
			note = `\n## Notes\n\n- ${String(7 + Math.floor(random() * 14)).padStart(2, "0")}:${random() < 0.5 ? "15" : "40"} · ${label} — ${["Started behind the left eye", "Woke up with it", "Better after a nap", "Came back in the evening"][Math.floor(random() * 4)]}\n`;
		}
	} else {
		lines.push("pain: none");
		if (random() < 0.1) lines.push("triggers:", `  - ${["Sleep", "Stress", "Food"][Math.floor(random() * 3)]}`);
	}
	const path = join(folder, `${date}.md`);
	// Never overwrite: a wrong path must not replace a real diary.
	if (existsSync(path)) {
		skipped++;
		continue;
	}
	writeFileSync(path, `---\n${lines.join("\n")}\n---\n${note}`, { flag: "wx" });
	count++;
}
// Two preventive medication changes, as their own notes.
const preventive = join(folder, "preventive");
mkdirSync(preventive, { recursive: true });
const year = Number(until.slice(0, 4));
let changes = 0;
for (const [date, change, dose] of [[`${year - 1}-03-01`, "start", "40 mg"], [`${year}-05-01`, "dose", "20 mg"]]) {
	const path = join(preventive, `${date}.md`);
	if (date > until || existsSync(path)) continue;
	changes++;
	writeFileSync(path, `---\ndate: ${date}\nchange: ${change}\nmedication: "Propranolol"\ndose: "${dose}"\n---\n`, { flag: "wx" });
}
console.log(`wrote ${count} synthetic day notes and ${changes} preventive changes to ${folder}${skipped ? `; left ${skipped} existing notes untouched` : ""}`);
