// Names the chord that the notes of one bar spell. Pure: no DOM, no Obsidian.

/** A sounding note: MIDI pitch and how long it sounds (any unit, only the proportions count). */
export interface SoundingNote {
	pitch: number;
	weight: number;
}

/** A chord as pitch classes (0 = C), so it can be named in any key and transposition. */
export interface DetectedChord {
	root: number;
	/** Suffix after the root: "" for major, "m", "7", "dim", … */
	quality: string;
	/** The lowest note, when it is a chord tone other than the root (an inversion). */
	bass: number | null;
}

/**
 * Chord types: suffix, semitones above the root, and how much better than a plain triad one has to fit
 * to be named. Melody notes easily add a second, fourth or seventh to a bar, so those types start with a
 * handicap: the extra note has to take up a good part of the bar.
 */
const QUALITIES: [string, number[], number][] = [
	["", [0, 4, 7], 0],
	["m", [0, 3, 7], 0],
	["7", [0, 4, 7, 10], 0.3],
	["m7", [0, 3, 7, 10], 0.3],
	["maj7", [0, 4, 7, 11], 0.3],
	["dim", [0, 3, 6], 0.05],
	["m7b5", [0, 3, 6, 10], 0.3],
	["dim7", [0, 3, 6, 9], 0.3],
	["aug", [0, 4, 8], 0.05],
	["sus4", [0, 5, 7], 0.3],
	["sus2", [0, 2, 7], 0.3],
];
const FIFTH = 7;

/** Share of the bar below which a pitch counts as a passing note. */
const PASSING_SHARE = 0.06;
const MISSING_TONE_PENALTY = 0.12;
const BASS_ROOT_BONUS = 0.1;
/** Below this the notes do not really spell the best candidate, and no chord is named. */
const MIN_SCORE = 0.45;

/**
 * The chord whose tones cover most of the sounding time. Notes outside the chord count against it,
 * as does a missing fifth; the root in the bass counts for it. Null when nothing fits.
 */
export function detectChord(notes: SoundingNote[]): DetectedChord | null {
	const share = new Array<number>(12).fill(0);
	let total = 0;
	for (const note of notes) {
		if (note.weight <= 0) continue;
		const pc = ((note.pitch % 12) + 12) % 12;
		share[pc] = (share[pc] ?? 0) + note.weight;
		total += note.weight;
	}
	if (total === 0) return null;
	for (let pc = 0; pc < 12; pc++) {
		const value = (share[pc] ?? 0) / total;
		share[pc] = value < PASSING_SHARE ? 0 : value;
	}
	const sounding = share.filter((value) => value > 0).length;
	if (sounding < 2) return null;

	let lowest: number | null = null;
	for (const note of notes) {
		if (note.weight <= 0 || (share[((note.pitch % 12) + 12) % 12] ?? 0) === 0) continue;
		if (lowest === null || note.pitch < lowest) lowest = note.pitch;
	}
	const bass = lowest === null ? null : ((lowest % 12) + 12) % 12;

	let best: DetectedChord | null = null;
	let bestScore = MIN_SCORE;
	for (let root = 0; root < 12; root++) {
		if ((share[root] ?? 0) === 0) continue;
		for (const [quality, intervals, handicap] of QUALITIES) {
			const tones = intervals.map((interval) => (root + interval) % 12);
			// Only the fifth of a chord with a third may be left out; anything else missing and the notes do not spell it.
			const missing = intervals.filter((interval) => (share[(root + interval) % 12] ?? 0) === 0);
			if (missing.some((interval) => interval !== FIFTH) || (missing.length > 0 && quality.startsWith("sus"))) continue;

			let score = -handicap - missing.length * MISSING_TONE_PENALTY;
			share.forEach((value, pc) => (score += tones.includes(pc) ? value : -value));
			if (bass === root) score += BASS_ROOT_BONUS;
			if (score > bestScore) {
				bestScore = score;
				best = { root, quality, bass: bass !== null && bass !== root && tones.includes(bass) ? bass : null };
			}
		}
	}
	return best;
}

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
/** Without a key signature, each black key gets its more common name. */
const PLAIN_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

/** The chord symbol, moved by semitones and spelled for the key signature (sharps; negative: flats). */
export function chordName(chord: DetectedChord, semitones: number, sharps: number): string {
	const names = sharps < 0 ? FLAT_NAMES : sharps > 0 ? SHARP_NAMES : PLAIN_NAMES;
	const name = (pc: number): string => names[(((pc + semitones) % 12) + 12) % 12] ?? "";
	return name(chord.root) + chord.quality + (chord.bass === null ? "" : `/${name(chord.bass)}`);
}
