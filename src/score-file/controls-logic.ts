// Number handling behind the viewer's controls. Pure: no DOM, no Obsidian.

export interface NumberRange {
	min: number;
	max: number;
	/** How far the minus and plus buttons move the value. */
	step: number;
	initial: number;
	/** Text before and after the number, e.g. "Key" or "%". */
	prefix?: string;
	suffix?: string;
}

export function formatTime(ms: number): string {
	const seconds = Math.max(0, Math.floor(ms / 1000));
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The nearest whole number inside the range. */
export function clampWhole(value: number, range: NumberRange): number {
	return Math.min(range.max, Math.max(range.min, Math.round(value)));
}

/** What was typed into a number field; empty or unreadable text gives the fallback. */
export function parseNumber(text: string, fallback: number): number {
	const value = Number(text);
	return text.trim() === "" || Number.isNaN(value) ? fallback : value;
}

/** The next lower and higher value on the step grid, so a typed 87 steps to 85 or 90. */
export const stepDown = (current: number, step: number): number => Math.ceil(current / step - 1) * step;
export const stepUp = (current: number, step: number): number => Math.floor(current / step + 1) * step;
