// What to count on a note: "1 e + a 2 e + a". Pure: no DOM, no Obsidian.

/** Marks a note that falls between the counted places: triplets and anything faster than a quarter of a beat. */
const BETWEEN = "·";
const EPSILON = 1e-6;

/**
 * The count for a note that starts `position` after the beginning of its bar, where a beat is `beat` long
 * (both in the same unit): the number on the beat, "e" a quarter of the way to the next, "+" halfway,
 * "a" at three quarters, and a dot for every other place.
 */
export function beatCount(position: number, beat: number): string {
	if (beat <= 0 || position < 0) return "";
	const quarters = (position * 4) / beat;
	const quarter = Math.round(quarters);
	if (Math.abs(quarters - quarter) > EPSILON) return BETWEEN;
	if (quarter % 4 === 0) return String(quarter / 4 + 1);
	return ["", "e", "+", "a"][quarter % 4] ?? "";
}
