import { setIcon } from "obsidian";

/** A tile with an icon above its label, tinted in its tone; selected adds a ring. */
export function choiceTile(
	parent: HTMLElement,
	text: string,
	selected: boolean,
	tone: string,
	icon: string,
	onClick: () => void,
): HTMLButtonElement {
	const button = parent.createEl("button", {
		cls: ["hd-choice", tone, ...(selected ? ["is-selected"] : [])],
		attr: { "aria-pressed": String(selected) },
	});
	setIcon(button.createSpan({ cls: "hd-choice-icon", attr: { "aria-hidden": "true" } }), icon);
	button.createSpan({ cls: "hd-choice-label", text });
	button.addEventListener("click", onClick);
	return button;
}
