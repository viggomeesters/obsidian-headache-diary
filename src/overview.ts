// The overview base and the property it counts on, free of Obsidian.
import {
	cleanFolder,
	STATUS_INFO,
	type DayStatus,
	KEYS,
	readList,
	type Frontmatter,
	type Medication,
	type MedicationClass,
	matchMedication,
} from "./diary.ts";

export const MEDICATION_CLASS_KEY = "medication_class";
export const BASE_NAME = "headache-diary.base";

/**
 * The classes of the medication listed on a day, in a fixed order, so a base
 * can count triptan days without reading the plugin's settings. Names that are
 * not in the settings count as "other".
 */
export function medicationClasses(
	fm: Frontmatter,
	medications: Medication[],
): MedicationClass[] {
	const found = new Set<MedicationClass>();
	for (const name of readList(fm, KEYS.medication)) {
		// The longest matching name wins, so "Para" never takes "Paracetamol 1000mg".
		const med = matchMedication(name, medications);
		found.add(med ? med.class : "other");
	}
	return (["triptan", "simple-analgesic", "other"] as const).filter((c) =>
		found.has(c),
	);
}

/** Writes or removes `medication_class`; true when something changed. */
export function syncMedicationClasses(
	fm: Frontmatter,
	medications: Medication[],
): boolean {
	const classes = medicationClasses(fm, medications);
	const before = JSON.stringify(readList(fm, MEDICATION_CLASS_KEY));
	if (classes.length) fm[MEDICATION_CLASS_KEY] = classes;
	else delete fm[MEDICATION_CLASS_KEY];
	return JSON.stringify(classes) !== before;
}

/**
 * The day's status as its colour and label (🟢 No pain, 🟠 Pain present,
 * 🔴 Severe pain, 🔵 Tension, 🟠 Headache, level unknown, ◌ Not logged), the same rule as dayStatus().
 */
export function statusFormula(): string {
	const show = (s: DayStatus) => JSON.stringify(`${STATUS_INFO[s].emoji} ${STATUS_INFO[s].label}`);
	const painIs = (...values: string[]) => values.map((v) => `note.pain == "${v}"`).join(" || ");
	return [
		`if(note.pain == "none", ${show("none")}, `,
		`if(!(${painIs("mild", "moderate", "severe")}), if(note.headache_reported == true, ${show("reported")}, ${show("unknown")}), `,
		`if(note.headache_type == "tension", ${show("tension")}, `,
		`if(note.pain == "severe", ${show("severe")}, ${show("pain")}))))`,
	].join("");
}

export function basePath(folder: string): string {
	const clean = cleanFolder(folder);
	return clean ? `${clean}/${BASE_NAME}` : BASE_NAME;
}

/** A string literal for a Bases expression inside a single-quoted YAML scalar. */
function literal(value: string): string {
	return JSON.stringify(value).replace(/'/g, "''");
}

/**
 * The overview base for the day notes in `folder`. Every number is a sum of
 * 0/1 formulas, so a view shows days, never doses; an unknown day counts as
 * not logged rather than as a day without pain.
 */
export function overviewBase(folder: string, events?: { folder: string; name: string }): string {
	const clean = cleanFolder(folder);
	// A plain day: <folder>/YYYY-MM-DD.md. In Bases file.name has the extension; file.basename has not.
	const plain = `file.folder == ${literal(clean)} && /^\\d{4}-\\d{2}-\\d{2}$/.matches(file.basename)`;
	// A day event: <folder>/YYYYMMDD-<name>/YYYYMMDD-<name>.md.
	const eventFolder = events ? cleanFolder(events.folder) : "";
	const scope = events
		? `(${plain}) || (file.folder == ${literal(eventFolder ? `${eventFolder}/` : "")} + file.basename && /^\\d{8}-/.matches(file.basename) && file.basename.endsWith(${literal(`-${events.name}`)}))`
		: plain;
	const sums = [
		"formula.logged",
		"formula.headache",
		"formula.severe",
		"formula.medication",
		"formula.triptan",
		"formula.analgesic",
	];
	const sumBlock = sums.map((key) => `      ${key}: Sum`).join("\n");
	const dayColumns = ["formula.day", "formula.status", "medication", "triggers"];
	const list = (keys: string[]) =>
		keys.map((key) => `      - ${key}`).join("\n");
	const pain = (...values: string[]) =>
		values.map((v) => `note.pain == "${v}"`).join(" || ");

	return `# Headache Diary overview. Created by the Headache Diary plugin; edit freely.
# Every count is a number of days. A day without a pain entry (or headache_reported) counts as not logged.
filters:
  and:
    - '${scope}'
    - 'file.ext == "md"'
    - 'note.date'
formulas:
  day: 'date(note.date)'
  status: '${statusFormula()}'
  month: 'date(note.date).format("YYYY-MM")'
  logged: 'if(${pain("none", "mild", "moderate", "severe")} || note.headache_reported == true, 1, 0)'
  headache: 'if(${pain("mild", "moderate", "severe")} || (note.headache_reported == true && note.pain != "none"), 1, 0)'
  severe: 'if(${pain("severe")}, 1, 0)'
  medication: 'if(note.medication_status == "taken", 1, 0)'
  triptan: 'if(note.${MEDICATION_CLASS_KEY} && note.${MEDICATION_CLASS_KEY}.contains("triptan"), 1, 0)'
  analgesic: 'if(note.${MEDICATION_CLASS_KEY} && note.${MEDICATION_CLASS_KEY}.contains("simple-analgesic"), 1, 0)'
properties:
  formula.day:
    displayName: Day
  formula.status:
    displayName: Status
  formula.month:
    displayName: Month
  formula.logged:
    displayName: Logged
  formula.headache:
    displayName: Headache
  formula.severe:
    displayName: Severe
  formula.medication:
    displayName: Medication days
  formula.triptan:
    displayName: Triptan days
  formula.analgesic:
    displayName: Pain reliever days
  note.${MEDICATION_CLASS_KEY}:
    displayName: Medication class
views:
  - type: table
    name: This month
    filters:
      and:
        - 'formula.month == today().format("YYYY-MM")'
    order:
${list([...dayColumns, ...sums])}
    sort:
      - property: formula.day
        direction: DESC
    summaries:
${sumBlock}
  - type: table
    name: Per month
    groupBy:
      property: formula.month
      direction: DESC
    order:
${list(["formula.day", "formula.status", ...sums])}
    sort:
      - property: formula.day
        direction: ASC
    summaries:
${sumBlock}
  - type: table
    name: Headache days
    filters:
      and:
        - 'formula.headache == 1'
    order:
${list(["formula.day", "formula.status", "pain", "medication", "triggers", `note.${MEDICATION_CLASS_KEY}`])}
    sort:
      - property: formula.day
        direction: DESC
  - type: table
    name: Medication days
    filters:
      and:
        - 'formula.medication == 1'
    order:
${list(["formula.day", "formula.status", "medication", `note.${MEDICATION_CLASS_KEY}`])}
    sort:
      - property: formula.day
        direction: DESC
`;
}
