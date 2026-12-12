// The sections of the dashboard and the `show:` line of a headache-diary code block.
export const SECTIONS = ["calendar", "months", "grid", "years", "stats", "patterns", "year"] as const;
export type Section = (typeof SECTIONS)[number];

/** The sections a `show:` line picks, in its order; null when there is no line or it names no known section. */
export function pickedSections(source: string): Section[] | null {
	const line = source
		.split("\n")
		.map((l) => l.trim())
		.find((l) => /^show\s*:/i.test(l));
	if (!line) return null;
	const picked = line
		.replace(/^show\s*:/i, "")
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.filter((s): s is Section => (SECTIONS as readonly string[]).includes(s));
	return picked.length ? [...new Set(picked)] : null;
}

/** The sections to draw: the picked ones, or the whole dashboard. */
export function parseSections(source: string): Section[] {
	return pickedSections(source) ?? [...SECTIONS];
}
