// What the MIDI score writers share: the setup of a MIDI file, the sixteenth-note grid,
// bar splitting and pitch spelling. Pure: no DOM, no Obsidian.

import type { SmfFile, SmfNote } from "./smf-parse";

export const MIDDLE_C = 60;
export const DEFAULT_BPM = 120;
export const DEFAULT_METER: Meter = { beats: 4, unit: 4 };

const STEPS_PER_QUARTER = 4;
const DRUM_CHANNEL = 9;

export interface Meter {
	beats: number;
	unit: number;
}

/** A note with start and end in quarter notes from the beginning of the piece. */
export interface TimedNote {
	start: number;
	end: number;
	pitch: number;
}

/** A note on the sixteenth grid: start and end in sixteenths from the beginning of the piece. */
export interface GridNote {
	start: number;
	end: number;
	pitch: number;
}

/** What sounds for one written note value: a chord, a single note, or a rest when `notes` is empty. */
export interface GridChord {
	/** Position in the bar and length, both in sixteenths. */
	pos: number;
	value: number;
	/** Ascending pitches; `tied` means the note continues into the next chord. */
	notes: { pitch: number; tied: boolean }[];
}

// --- MIDI file setup ---

export interface SmfSetup {
	meter: Meter;
	bpm: number;
	/** Key signature as a number of sharps (negative: flats); null when the file names none. */
	sharps: number | null;
}

/** Meter, tempo and key at the start of the file; later changes are not notated. */
export function smfSetup(file: SmfFile): SmfSetup {
	const signature = file.timeSignatures[0];
	const meterValid = signature && signature.numerator > 0 && [2, 4, 8, 16].includes(signature.denominator);
	const tempo = file.tempos[0];
	const key = file.keySignatures[0];
	return {
		meter: meterValid ? { beats: signature.numerator, unit: signature.denominator } : DEFAULT_METER,
		bpm: tempo && tempo.microsPerQuarter > 0 ? Math.round(60_000_000 / tempo.microsPerQuarter) : DEFAULT_BPM,
		sharps: key && Math.abs(key.sharps) <= 7 ? key.sharps : null,
	};
}

/** The notes that can be written on a staff: no drums, nothing without a length. */
export function pitchedNotes(file: SmfFile): SmfNote[] {
	return file.notes.filter((n) => n.channel !== DRUM_CHANNEL && n.durationTicks > 0);
}

/** Start and end of a file note in quarter notes. */
export function timed(note: SmfNote, ticksPerQuarter: number): TimedNote {
	return { start: note.tick / ticksPerQuarter, end: (note.tick + note.durationTicks) / ticksPerQuarter, pitch: note.pitch };
}

/** Length of a bar in sixteenths. */
export const barSteps = (meter: Meter): number => (meter.beats * 16) / meter.unit;

/** 6/8, 9/8, 12/8: the beat is a dotted quarter. */
export const isCompound = (meter: Meter): boolean => meter.unit === 8 && meter.beats >= 6 && meter.beats % 3 === 0;

// --- key and pitch spelling ---

const LETTERS = "CDEFGAB";
const NATURAL_PC = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B as letter indices
// Chromatic notes as [letter index, alteration] per pitch class.
const SHARP_SPELLING = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
const FLAT_SPELLING = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];


/** Alteration of each letter (C..B) under a key signature. */
export function keyAlterations(sharps: number): number[] {
	const alters = [0, 0, 0, 0, 0, 0, 0];
	for (let i = 0; i < Math.abs(sharps); i++) {
		const letter = sharps > 0 ? SHARP_ORDER[i] : SHARP_ORDER[6 - i];
		if (letter !== undefined) alters[letter] = sharps > 0 ? 1 : -1;
	}
	return alters;
}

/** The key signature whose scale covers most of the sounding time; fewer accidentals win a tie. */
export function guessSharps(notes: { start: number; end: number; pitch: number }[]): number {
	const weight = new Array<number>(12).fill(0);
	for (const n of notes) {
		const pc = n.pitch % 12;
		weight[pc] = (weight[pc] ?? 0) + (n.end - n.start);
	}
	let best = 0;
	let bestScore = -1;
	for (const sharps of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
		const tonic = (((sharps * 7) % 12) + 12) % 12;
		const score = NATURAL_PC.reduce((sum, step) => sum + (weight[(tonic + step) % 12] ?? 0), 0);
		if (score > bestScore) {
			best = sharps;
			bestScore = score;
		}
	}
	return best;
}

/**
 * Letter (index into C..B and name), alteration and octave of a pitch in a key signature.
 * `keyAlters` can be passed in to avoid recomputing it per note.
 */
export function spellPitch(
	pitch: number,
	sharps: number,
	keyAlters: number[] = keyAlterations(sharps),
): { letter: number; step: string; alter: number; octave: number } {
	const pc = pitch % 12;
	let letter = -1;
	let alter = 0;
	for (let candidate = 0; candidate < 7 && letter < 0; candidate++) {
		const inKey = keyAlters[candidate] ?? 0;
		if ((((NATURAL_PC[candidate] ?? 0) + inKey + 12) % 12) === pc) {
			letter = candidate;
			alter = inKey;
		}
	}
	if (letter < 0) [letter = 0, alter = 0] = (sharps >= 0 ? SHARP_SPELLING : FLAT_SPELLING)[pc] ?? [];
	return { letter, step: LETTERS.charAt(letter), alter, octave: Math.floor((pitch - alter) / 12) - 1 };
}

// --- rhythm ---

/** Note values in sixteenths with the grid position each may start on. */
const SIMPLE_VALUES = [[16, 16], [12, 4], [8, 4], [6, 4], [4, 4], [3, 4], [2, 2], [1, 1]];

function nextValue(pos: number, remaining: number, compound: boolean): number {
	if (compound) {
		// Beats are dotted quarters (6 sixteenths); a value may not cross into the next beat.
		const offset = pos % 6;
		if (offset === 0 && pos % 12 === 0 && remaining >= 12) return 12;
		if (offset === 0 && remaining >= 6) return 6;
		if (offset % 2 === 0 && offset <= 2 && remaining >= 4) return 4;
		if (offset % 3 === 0 && remaining >= 3) return 3;
		if (offset % 2 === 0 && remaining >= 2) return 2;
		return 1;
	}
	for (const [value = 1, grid = 1] of SIMPLE_VALUES) {
		if (value <= remaining && pos % grid === 0) return value;
	}
	return 1;
}

/** Splits a duration starting at `pos` in the bar into values that can be written as single notes. */
export function splitDuration(pos: number, length: number, compound: boolean): number[] {
	const values: number[] = [];
	let at = pos;
	let remaining = length;
	while (remaining > 0) {
		const value = nextValue(at, remaining, compound);
		values.push(value);
		at += value;
		remaining -= value;
	}
	return values;
}

/** Overlap in quarter notes below which a note held into the next one counts as legato playing. */
const LEGATO_OVERLAP = 0.2;

/** Ends a note at the last note start it barely overlaps, so legato playing is not notated as ties. */
function trimLegato(notes: TimedNote[]): TimedNote[] {
	const starts = notes.map((n) => n.start).sort((a, b) => a - b);
	return notes.map((n) => {
		let low = 0;
		let high = starts.length;
		while (low < high) {
			const mid = (low + high) >> 1;
			if ((starts[mid] ?? 0) < n.end) low = mid + 1;
			else high = mid;
		}
		const onset = starts[low - 1] ?? n.start;
		return onset > n.start && n.end - onset < LEGATO_OVERLAP ? { ...n, end: onset } : n;
	});
}

/** Snaps to the sixteenth grid; a repeated pitch cuts off the one still sounding. */
export function quantise(notes: TimedNote[]): GridNote[] {
	const grid = trimLegato(notes)
		.map((n) => {
			const start = Math.max(0, Math.round(n.start * STEPS_PER_QUARTER));
			return { start, end: Math.max(start + 1, Math.round(n.end * STEPS_PER_QUARTER)), pitch: n.pitch };
		})
		.sort((a, b) => a.pitch - b.pitch || a.start - b.start);

	const result: GridNote[] = [];
	for (const note of grid) {
		const prev = result[result.length - 1];
		if (prev && prev.pitch === note.pitch) {
			if (prev.start === note.start) {
				prev.end = Math.max(prev.end, note.end);
				continue;
			}
			prev.end = Math.min(prev.end, note.start);
		}
		result.push(note);
	}
	return result.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/** One list of chords per bar: whatever sounds between two note boundaries becomes a note, chord or rest. */
export function gridBars(notes: GridNote[], barLength: number, barCount: number, compound: boolean): GridChord[][] {
	const boundaries = new Set<number>();
	for (let bar = 0; bar <= barCount; bar++) boundaries.add(bar * barLength);
	for (const n of notes) {
		boundaries.add(n.start);
		boundaries.add(n.end);
	}
	const points = Array.from(boundaries).sort((a, b) => a - b);

	const bars: GridChord[][] = Array.from({ length: barCount }, () => []);
	let sounding: GridNote[] = [];
	let next = 0;

	for (let i = 0; i + 1 < points.length; i++) {
		const from = points[i] ?? 0;
		const to = points[i + 1] ?? from;
		sounding = sounding.filter((n) => n.end > from);
		for (let n = notes[next]; n && n.start <= from; n = notes[++next]) sounding.push(n);
		sounding.sort((a, b) => a.pitch - b.pitch);

		const bar = Math.floor(from / barLength);
		let pos = from - bar * barLength;
		const values = splitDuration(pos, to - from, compound);
		values.forEach((value, index) => {
			const lastValue = index === values.length - 1;
			bars[bar]?.push({
				pos,
				value,
				notes: sounding.map((n) => ({ pitch: n.pitch, tied: !lastValue || n.end > to })),
			});
			pos += value;
		});
	}
	return bars;
}
