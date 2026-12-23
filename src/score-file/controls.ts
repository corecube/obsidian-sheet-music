// The small controls the score viewer's bar and panel are built from.

import { setIcon } from "obsidian";
import { clampWhole, parseNumber, stepDown, stepUp, type NumberRange } from "./controls-logic";

export function iconButton(parent: HTMLElement, icon: string, label: string): HTMLButtonElement {
	const button = parent.createEl("button", {
		cls: "sheet-music-score-button",
		attr: { type: "button", "aria-label": label },
	});
	setIcon(button, icon);
	return button;
}

/** Shows a button as on or off: icon, label and dimming. */
export function setSwitch(button: HTMLButtonElement, on: boolean, icon: string, label: string): void {
	setIcon(button, icon);
	button.setAttr("aria-label", label);
	button.toggleClass("is-off", !on);
}

export function toggleChip(parent: HTMLElement, text: string, onToggle: (on: boolean) => void): HTMLButtonElement {
	const chip = parent.createEl("button", {
		cls: "progression-chip",
		text,
		attr: { type: "button", "aria-pressed": "false" },
	});
	chip.addEventListener("click", () => {
		const on = !chip.hasClass("is-active");
		chip.toggleClass("is-active", on);
		chip.setAttr("aria-pressed", String(on));
		onToggle(on);
	});
	return chip;
}

/**
 * Minus, number, plus. The number can be typed as any whole value in the range;
 * the buttons move it by one step and snap to the step grid.
 */
export function numberStepper(parent: HTMLElement, label: string, range: NumberRange, onChange: (value: number) => void): void {
	let current = range.initial;
	const wrap = parent.createDiv({ cls: "sheet-music-score-stepper", attr: { role: "group", "aria-label": label } });
	const down = iconButton(wrap, "minus", `${label}: lower`);
	if (range.prefix) wrap.createSpan({ cls: "sheet-music-score-stepper-unit", text: range.prefix });
	const input = wrap.createEl("input", {
		cls: "sheet-music-score-stepper-value",
		attr: {
			type: "number",
			// The numeric keypad of a phone has no minus sign.
			inputmode: range.min < 0 ? "text" : "numeric",
			min: String(range.min),
			max: String(range.max),
			step: "1",
			"aria-label": label,
		},
	});
	if (range.suffix) wrap.createSpan({ cls: "sheet-music-score-stepper-unit", text: range.suffix });
	const up = iconButton(wrap, "plus", `${label}: higher`);

	const set = (next: number): void => {
		const value = clampWhole(next, range);
		input.value = String(value);
		down.disabled = value <= range.min;
		up.disabled = value >= range.max;
		wrap.toggleClass("is-changed", value !== range.initial);
		if (value === current) return;
		current = value;
		onChange(value);
	};
	down.addEventListener("click", () => set(stepDown(current, range.step)));
	up.addEventListener("click", () => set(stepUp(current, range.step)));
	// "change" fires on Enter or when the field is left, so the score is not redrawn on every keystroke.
	input.addEventListener("change", () => set(parseNumber(input.value, range.initial)));
	set(current);
}

/** A row of joined chips of which exactly one is selected. */
export function choice<T>(
	parent: HTMLElement,
	label: string,
	options: { value: T; text: string }[],
	selected: T,
	onChange: (value: T) => void,
): void {
	const wrap = parent.createDiv({ cls: "sheet-music-score-choice", attr: { role: "radiogroup", "aria-label": label } });
	const chips = options.map((option) => {
		const chip = wrap.createEl("button", {
			cls: "progression-chip",
			text: option.text,
			attr: { type: "button", role: "radio" },
		});
		chip.addEventListener("click", () => {
			if (chip.hasClass("is-active")) return;
			mark(option.value);
			onChange(option.value);
		});
		return { chip, value: option.value };
	});
	const mark = (value: T): void => {
		for (const entry of chips) {
			entry.chip.toggleClass("is-active", entry.value === value);
			entry.chip.setAttr("aria-checked", String(entry.value === value));
		}
	};
	mark(selected);
}
