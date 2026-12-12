// The sections of the dashboard and the `show:` line of a headache-diary code block.
export const SECTIONS = ["calendar", "months", "grid", "years", "stats", "patterns", "year"] as const;
export type Section = (typeof SECTIONS)[number];

export function parseSections(source: string): Section[] {
	const line = source
		.split("\n")
		.map((l) => l.trim())
		.find((l) => /^show\s*:/i.test(l));
	if (!line) return [...SECTIONS];
	const picked = line
		.replace(/^show\s*:/i, "")
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.filter((s): s is Section => (SECTIONS as readonly string[]).includes(s));
	return picked.length ? [...new Set(picked)] : [...SECTIONS];
}
