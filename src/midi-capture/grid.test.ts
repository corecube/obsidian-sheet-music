import { describe, expect, it } from "@jest/globals";
import { barSteps, gridBars, isCompound, pitchedNotes, quantise, smfSetup, spellPitch, splitDuration } from "./grid";
import type { SmfFile, SmfNote } from "./smf-parse";

const smf = (extra: Partial<SmfFile> = {}): SmfFile => ({
	format: 1, ticksPerQuarter: 480, durationTicks: 0, tracks: [], notes: [], tempos: [], timeSignatures: [], keySignatures: [], ...extra,
});
const smfNote = (extra: Partial<SmfNote> = {}): SmfNote => ({
	tick: 0, durationTicks: 480, pitch: 60, velocity: 90, channel: 0, track: 0, ...extra,
});

describe("smfSetup", () => {
	it("falls back to 4/4, 120 BPM and no key", () => {
		expect(smfSetup(smf())).toEqual({ meter: { beats: 4, unit: 4 }, bpm: 120, sharps: null });
	});

	it("reads the first meter, tempo and key", () => {
		const setup = smfSetup(
			smf({
				tempos: [{ tick: 0, microsPerQuarter: 600000 }],
				timeSignatures: [{ tick: 0, numerator: 6, denominator: 8 }],
				keySignatures: [{ tick: 0, sharps: -3, minor: true }],
			}),
		);
		expect(setup).toEqual({ meter: { beats: 6, unit: 8 }, bpm: 100, sharps: -3 });
	});

	it("ignores a meter that cannot be written", () => {
		expect(smfSetup(smf({ timeSignatures: [{ tick: 0, numerator: 4, denominator: 32 }] })).meter).toEqual({ beats: 4, unit: 4 });
	});
});

describe("pitchedNotes", () => {
	it("drops drums and notes without a length", () => {
		const file = smf({ notes: [smfNote(), smfNote({ channel: 9 }), smfNote({ durationTicks: 0 })] });
		expect(pitchedNotes(file)).toHaveLength(1);
	});
});

describe("meter helpers", () => {
	it("measures a bar in sixteenths", () => {
		expect(barSteps({ beats: 4, unit: 4 })).toBe(16);
		expect(barSteps({ beats: 6, unit: 8 })).toBe(12);
	});

	it("knows compound meters", () => {
		expect(isCompound({ beats: 6, unit: 8 })).toBe(true);
		expect(isCompound({ beats: 3, unit: 8 })).toBe(false);
		expect(isCompound({ beats: 6, unit: 4 })).toBe(false);
	});
});

describe("spellPitch", () => {
	it("uses the key signature, then sharps or flats by key", () => {
		expect(spellPitch(66, 1)).toMatchObject({ step: "F", alter: 1, octave: 4 });
		expect(spellPitch(61, 0)).toMatchObject({ step: "C", alter: 1, octave: 4 });
		expect(spellPitch(61, -1)).toMatchObject({ step: "D", alter: -1, octave: 4 });
		expect(spellPitch(59, -7)).toMatchObject({ step: "C", alter: -1, octave: 4 });
	});
});

describe("gridBars", () => {
	it("cuts a note at the barline and marks the first part as tied", () => {
		const bars = gridBars(quantise([{ start: 3, end: 5, pitch: 60 }]), 16, 2, false);
		expect(bars[0]).toEqual([
			{ pos: 0, value: 12, notes: [] },
			{ pos: 12, value: 4, notes: [{ pitch: 60, tied: true }] },
		]);
		expect(bars[1]?.[0]).toEqual({ pos: 0, value: 4, notes: [{ pitch: 60, tied: false }] });
	});
});

describe("splitDuration", () => {
	it("prefers dotted values on the beat", () => {
		expect(splitDuration(0, 6, false)).toEqual([6]);
		expect(splitDuration(2, 6, false)).toEqual([2, 4]);
		expect(splitDuration(0, 5, false)).toEqual([4, 1]);
		expect(splitDuration(0, 12, true)).toEqual([12]);
		expect(splitDuration(4, 4, true)).toEqual([2, 2]);
	});
});
