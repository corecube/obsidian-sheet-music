// Names the chords that the notes of a bar spell, and where in the bar they change. Pure: no DOM, no Obsidian.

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
 * to be named. Melody notes easily add a seventh to a bar, so those types start with a handicap: the extra
 * note has to take up a good part of the bar. Suspended chords are left out for the same reason: a melody
 * passing over a triad looks just like one, and would be named wrongly far more often than rightly.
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
];
const FIFTH = 7;

/** Share of the bar below which a pitch counts as a passing note. */
const PASSING_SHARE = 0.06;
const MISSING_TONE_PENALTY = 0.12;
const BASS_ROOT_BONUS = 0.1;
/** Below this the notes do not really spell the best candidate, and no chord is named. */
const MIN_SCORE = 0.35;

/**
 * The chord whose tones cover most of the sounding time. Notes outside the chord count against it,
 * as does a missing fifth; the root in the bass counts for it. Null when nothing fits.
 */
export function detectChord(notes: SoundingNote[]): DetectedChord | null {
	return rate(notes)?.chord ?? null;
}

interface Rating {
	chord: DetectedChord;
	score: number;
	/** How many different pitch classes sound. */
	pitchClasses: number;
}

function rate(notes: SoundingNote[]): Rating | null {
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

	let best: Rating | null = null;
	let bestScore = MIN_SCORE;
	for (let root = 0; root < 12; root++) {
		if ((share[root] ?? 0) === 0) continue;
		for (const [quality, intervals, handicap] of QUALITIES) {
			const tones = intervals.map((interval) => (root + interval) % 12);
			// Only the fifth may be left out; anything else missing and the notes do not spell this chord.
			const missing = intervals.filter((interval) => (share[(root + interval) % 12] ?? 0) === 0);
			if (missing.some((interval) => interval !== FIFTH)) continue;

			let score = -handicap - missing.length * MISSING_TONE_PENALTY;
			share.forEach((value, pc) => (score += tones.includes(pc) ? value : -value));
			if (bass === root) score += BASS_ROOT_BONUS;
			if (score > bestScore) {
				bestScore = score;
				const chord = { root, quality, bass: bass !== null && bass !== root && tones.includes(bass) ? bass : null };
				best = { chord, score, pitchClasses: sounding };
			}
		}
	}
	return best;
}

/** A note with the time it sounds, in any unit measured from the start of the bar. */
export interface TimedSoundingNote {
	pitch: number;
	start: number;
	end: number;
	/** Extra weight on top of the length, e.g. for the accompaniment's register. */
	emphasis: number;
}

/** A chord and the position in the bar from which it holds. */
export interface ChordChange {
	at: number;
	chord: DetectedChord;
}

/** A part of the bar counts as a chord of its own only when at least three pitch classes spell it this well. */
const CLEAR_SCORE = 0.75;
const CLEAR_PITCH_CLASSES = 3;

function chordTones(chord: DetectedChord): number[] {
	const intervals = QUALITIES.find(([quality]) => quality === chord.quality)?.[1] ?? [];
	return intervals.map((interval) => (chord.root + interval) % 12);
}

const sameChord = (a: DetectedChord, b: DetectedChord): boolean =>
	a.root === b.root && a.quality === b.quality && a.bass === b.bass;

/**
 * The chords of one bar. The bar as a whole is named first; it is split into halves, and those down to
 * single beats, only where both parts clearly spell different chords. So a bar with one harmony and a busy
 * melody keeps one chord, and a bar that changes harmony gets each chord where it starts. When the whole
 * bar spells nothing but a part of it clearly does, that part is named where it begins.
 */
export function barChords(notes: TimedSoundingNote[], barLength: number, beatLength: number): ChordChange[] {
	const within = (from: number, to: number): SoundingNote[] =>
		notes.map((note) => ({
			pitch: note.pitch,
			weight: Math.max(0, Math.min(note.end, to) - Math.max(note.start, from)) * note.emphasis,
		}));

	const analyse = (from: number, to: number): { changes: ChordChange[]; clear: boolean } => {
		const whole = rate(within(from, to));
		const own: ChordChange[] = whole ? [{ at: from, chord: whole.chord }] : [];
		const clear = whole !== null && whole.score >= CLEAR_SCORE && whole.pitchClasses >= CLEAR_PITCH_CLASSES;

		const beats = Math.round((to - from) / beatLength);
		if (beats < 2) return { changes: own, clear };
		const middle = from + Math.ceil(beats / 2) * beatLength;
		const left = analyse(from, middle);
		const right = analyse(middle, to);
		const parts = [...left.changes, ...right.changes].filter(
			(change, index, all) => index === 0 || !sameChord(change.chord, (all[index - 1] as ChordChange).chord),
		);

		if (left.clear && right.clear && parts.length > 1) return { changes: parts, clear: true };
		// The span as a whole spells nothing: a part of it is named only when that part is clear by itself.
		if (!whole) return { changes: [...(left.clear ? left.changes : []), ...(right.clear ? right.changes : [])], clear: false };
		// One chord for the whole span: it stands where it starts sounding, which need not be the beginning.
		// A bass note or a rest-free lead-in made of its own tones already belongs to it; other notes or silence do not.
		const only = parts.length === 1 ? parts[0] : undefined;
		if (!only || !sameChord(only.chord, whole.chord)) return { changes: own, clear };
		const tones = chordTones(whole.chord);
		const before = within(from, only.at).filter((note) => note.weight > 0);
		const leadsIn = before.length > 0 && before.every((note) => tones.includes(((note.pitch % 12) + 12) % 12));
		return { changes: leadsIn ? own : [only], clear };
	};

	return beatLength > 0 && barLength > 0 ? analyse(0, barLength).changes : [];
}

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
/** Without a key signature, each black key gets its more common name. */
const PLAIN_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

const mod12 = (value: number): number => ((value % 12) + 12) % 12;

const LETTERS = "CDEFGAB";
const NATURAL_PC = [0, 2, 4, 5, 7, 9, 11];
/** How many letters above the root a chord tone is written, by its semitones above the root. */
const LETTER_STEPS = [0, 1, 1, 2, 2, 3, 4, 4, 4, 6, 6, 6];

/** The bass of an inversion, written as the chord tone it is: the third of E is G#, not Ab. */
function bassName(rootName: string, rootPc: number, bassPc: number): string {
	const letter = (LETTERS.indexOf(rootName.charAt(0)) + (LETTER_STEPS[mod12(bassPc - rootPc)] ?? 0)) % 7;
	const alter = ((mod12(bassPc - (NATURAL_PC[letter] ?? 0)) + 6) % 12) - 6;
	return LETTERS.charAt(letter) + (alter > 0 ? "#" : "b").repeat(Math.abs(alter));
}

/** The chord symbol in letters, moved by semitones and spelled for the key signature (sharps; negative: flats). */
export function chordName(chord: DetectedChord, semitones: number, sharps: number): string {
	const names = sharps < 0 ? FLAT_NAMES : sharps > 0 ? SHARP_NAMES : PLAIN_NAMES;
	const rootPc = mod12(chord.root + semitones);
	const root = names[rootPc] ?? "";
	const bass = chord.bass === null ? "" : `/${bassName(root, rootPc, mod12(chord.bass + semitones))}`;
	return root + chord.quality + bass;
}

/** Scale degrees of the major key by semitones above its tonic. */
const DEGREES = ["1", "b2", "2", "b3", "3", "4", "#4", "5", "b6", "6", "b7", "7"];

/** The step of a pitch in the major key of a key signature (sharps; negative: flats): 1 to 7, with b or # outside the key. */
export function scaleDegree(pitch: number, sharps: number): string {
	return DEGREES[mod12(pitch - sharps * 7)] ?? "";
}
const NUMBER_QUALITIES: Record<string, string> = {
	"": "",
	m: "m",
	"7": "⁷",
	m7: "m⁷",
	maj7: "maj⁷",
	dim: "°",
	m7b5: "ø",
	dim7: "°⁷",
	aug: "+",
};

/**
 * The chord as a number: its step in the major key of the key signature, so C, F and G in C major are 1, 4
 * and 5, and A minor is 6m. Numbers stay the same in every transposition. A minor piece is counted from its
 * relative major, as the key signature does not tell the two apart.
 */
export function chordNumber(chord: DetectedChord, sharps: number): string {
	const degree = (pc: number): string => scaleDegree(pc, sharps);
	const bass = chord.bass === null ? "" : `/${degree(chord.bass)}`;
	return degree(chord.root) + (NUMBER_QUALITIES[chord.quality] ?? chord.quality) + bass;
}
