// MIDI notes → ABC score on one or two staves; the grid and spelling rules are in grid.ts.
// Pure: no DOM, no Obsidian.

import type { MidiEvent } from "./capture-session";
import {
	DEFAULT_BPM,
	DEFAULT_METER,
	MIDDLE_C,
	barSteps,
	gridBars,
	guessSharps,
	isCompound,
	keyAlterations,
	pitchedNotes,
	quantise,
	smfSetup,
	spellPitch,
	timed,
	type GridNote,
	type Meter,
	type TimedNote,
} from "./grid";
import type { SmfFile } from "./smf-parse";

export const TREBLE = 0;
export const BASS = 1;

export interface ScoreNote extends TimedNote {
	staff: number;
}

export interface MidiScore {
	notes: ScoreNote[];
	meter: Meter;
	bpm: number;
	/** Key signature as a number of sharps (negative: flats); null when unknown. */
	sharps: number | null;
}

/** Measures per staff system; abcjs only breaks lines where the ABC does. */
export const MEASURES_PER_LINE = 4;

const MAJOR_KEYS = ["Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"];

const staffByPitch = (pitch: number): number => (pitch >= MIDDLE_C ? TREBLE : BASS);

/** A file with exactly two tracks is read as right hand / left hand; anything else is split at middle C. */
export function scoreFromSmf(file: SmfFile): MidiScore {
	const notes = pitchedNotes(file);

	const pitchSums = new Map<number, { sum: number; count: number }>();
	for (const n of notes) {
		const entry = pitchSums.get(n.track) ?? { sum: 0, count: 0 };
		entry.sum += n.pitch;
		entry.count++;
		pitchSums.set(n.track, entry);
	}
	let upperTrack: number | null = null;
	if (pitchSums.size === 2) {
		const [a, b] = Array.from(pitchSums.entries());
		if (a && b) upperTrack = a[1].sum / a[1].count >= b[1].sum / b[1].count ? a[0] : b[0];
	}

	return {
		notes: notes.map((n) => ({
			...timed(n, file.ticksPerQuarter),
			staff: upperTrack === null ? staffByPitch(n.pitch) : n.track === upperTrack ? TREBLE : BASS,
		})),
		...smfSetup(file),
	};
}

/** A captured recording has no beat grid: it is read at 120 BPM in 4/4, starting at the first note. */
export function scoreFromEvents(events: MidiEvent[]): MidiScore {
	const msPerQuarter = 60_000 / DEFAULT_BPM;
	const sorted = [...events].sort((a, b) => a.ms - b.ms);
	const lastMs = sorted[sorted.length - 1]?.ms ?? 0;
	const open = new Map<number, number[]>();
	const raw: { startMs: number; endMs: number; pitch: number }[] = [];

	for (const event of sorted) {
		const [status = 0, pitch = 0, velocity = 0] = event.d;
		const kind = status & 0xf0;
		const key = (status & 0x0f) * 128 + pitch;
		if (kind === 0x90 && velocity > 0) {
			const starts = open.get(key);
			if (starts) starts.push(event.ms);
			else open.set(key, [event.ms]);
		} else if (kind === 0x80 || kind === 0x90) {
			const startMs = open.get(key)?.shift();
			if (startMs !== undefined) raw.push({ startMs, endMs: event.ms, pitch });
		}
	}
	open.forEach((starts, key) => {
		for (const startMs of starts) raw.push({ startMs, endMs: lastMs, pitch: key % 128 });
	});

	const firstMs = raw.reduce((min, n) => Math.min(min, n.startMs), Infinity);
	return {
		notes: raw.map((n) => ({
			start: (n.startMs - firstMs) / msPerQuarter,
			end: (n.endMs - firstMs) / msPerQuarter,
			pitch: n.pitch,
			staff: staffByPitch(n.pitch),
		})),
		meter: DEFAULT_METER,
		bpm: DEFAULT_BPM,
		sharps: null,
	};
}

/** ABC note name; an accidental is written only when it differs from what the bar already implies. */
function abcPitch(pitch: number, sharps: number, keyAlters: number[], barAccidentals: Map<string, number>): string {
	const { letter, step, alter, octave } = spellPitch(pitch, sharps, keyAlters);
	const text = octave >= 5 ? step.toLowerCase() + "'".repeat(octave - 5) : step + ",".repeat(4 - octave);

	const position = `${step}${octave}`;
	const implied = barAccidentals.get(position) ?? keyAlters[letter] ?? 0;
	if (implied === alter) return text;
	barAccidentals.set(position, alter);
	return (alter > 0 ? "^" : alter < 0 ? "_" : "=") + text;
}

/** One ABC string per bar. */
function voiceBars(notes: GridNote[], barLength: number, barCount: number, compound: boolean, sharps: number): string[] {
	const keyAlters = keyAlterations(sharps);
	const beat = compound ? 6 : 4;

	return gridBars(notes, barLength, barCount, compound).map((chords) => {
		const barAccidentals = new Map<string, number>();
		let text = "";
		for (const chord of chords) {
			const duration = chord.value === 1 ? "" : String(chord.value);
			const parts = chord.notes.map((n) => ({
				name: abcPitch(n.pitch, sharps, keyAlters, barAccidentals),
				tie: n.tied ? "-" : "",
			}));

			let token: string;
			const only = parts[0];
			if (!only) token = `z${duration}`;
			else if (parts.length === 1) token = only.name + duration + only.tie;
			else token = `[${parts.map((p) => p.name + p.tie).join("")}]${duration}`;

			// Notes written without a space are beamed together, so break at every beat.
			text += (text !== "" && chord.pos % beat === 0 ? " " : "") + token;
		}
		return text;
	});
}

/** Returns null when there is nothing to notate. */
export function buildMidiAbc(score: MidiScore): string | null {
	const { beats, unit } = score.meter;
	const barLength = barSteps(score.meter);
	const compound = isCompound(score.meter);

	const staves = [TREBLE, BASS]
		.map((staff) => ({ staff, notes: quantise(score.notes.filter((n) => n.staff === staff)) }))
		.filter((voice) => voice.notes.length > 0);
	if (staves.length === 0) return null;

	const all = staves.flatMap((voice) => voice.notes);
	const lastStep = all.reduce((max, n) => Math.max(max, n.end), 0);
	const barCount = Math.ceil(lastStep / barLength);
	const sharps = score.sharps ?? guessSharps(all);

	const header = [
		"X:1",
		`M:${beats}/${unit}`,
		"L:1/16",
		`Q:1/4=${score.bpm}`,
		`K:${MAJOR_KEYS[sharps + 7] ?? "C"}`,
	];
	if (staves.length === 2) header.push("%%staves {1 2}");

	const voices = staves.map((voice, index) => ({
		id: index + 1,
		clef: voice.staff === TREBLE ? "treble" : "bass",
		bars: voiceBars(voice.notes, barLength, barCount, compound, sharps),
	}));

	// One system per MEASURES_PER_LINE measures; each system repeats every voice.
	const body: string[] = [];
	for (let start = 0; start < barCount; start += MEASURES_PER_LINE) {
		const end = Math.min(start + MEASURES_PER_LINE, barCount);
		const close = end === barCount ? " |]" : " |";
		for (const voice of voices) {
			body.push(start === 0 ? `V:${voice.id} clef=${voice.clef}` : `V:${voice.id}`);
			body.push(voice.bars.slice(start, end).join(" | ") + close);
		}
	}

	return [...header, ...body, ""].join("\n");
}
