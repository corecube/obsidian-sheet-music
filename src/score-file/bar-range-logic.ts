// Bar numbers of the playback range. Pure: no DOM, no Obsidian.

/** First and last bar, counted from 1. */
export interface BarRange {
	from: number;
	to: number;
}

/** A typed bar number, kept inside the piece; null when the field is empty or unreadable. */
export function parseBar(text: string, barCount: number): number | null {
	const value = Math.round(Number(text));
	return text.trim() === "" || !Number.isFinite(value) ? null : Math.min(barCount, Math.max(1, value));
}

function barNumber(text: string, fallback: number, barCount: number): number {
	return parseBar(text, barCount) ?? fallback;
}

/**
 * The range typed into the two fields. Both empty means the whole piece (null);
 * one empty field means "from the first bar" or "to the last bar".
 */
export function parseBarRange(fromText: string, toText: string, barCount: number): BarRange | null {
	if (fromText.trim() === "" && toText.trim() === "") return null;
	const from = barNumber(fromText, 1, barCount);
	return { from, to: Math.max(from, barNumber(toText, barCount, barCount)) };
}

/** The bar that contains a tick, given the start tick of every bar in order. */
export function barAtTick(barStarts: number[], tick: number): number {
	let index = 0;
	barStarts.forEach((start, i) => {
		if (start <= tick) index = i;
	});
	return index + 1;
}

/** The bars a range of ticks covers; the end tick itself is not part of the range. */
export function barRangeFromTicks(barStarts: number[], startTick: number, endTick: number): BarRange {
	return { from: barAtTick(barStarts, startTick), to: barAtTick(barStarts, Math.max(startTick, endTick - 1)) };
}
