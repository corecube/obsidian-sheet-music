import { describe, expect, it } from "@jest/globals";
import { parseOnly } from "abcjs";
import { guessSharps } from "./grid";
import { BASS, TREBLE, buildMidiAbc, scoreFromEvents, scoreFromSmf, type MidiScore, type ScoreNote } from "./score-abc";
import type { SmfFile, SmfNote } from "./smf-parse";

const note = (start: number, length: number, pitch: number, staff = TREBLE): ScoreNote => ({
	start, end: start + length, pitch, staff,
});
const score = (notes: ScoreNote[], extra: Partial<MidiScore> = {}): MidiScore => ({
	notes, meter: { beats: 4, unit: 4 }, bpm: 120, sharps: 0, ...extra,
});
const abcFor = (notes: ScoreNote[], extra: Partial<MidiScore> = {}) => buildMidiAbc(score(notes, extra)) ?? "";
const voiceLine = (abc: string, voice: string) => {
	const lines = abc.split("\n");
	return lines[lines.findIndex((l) => l.startsWith(voice)) + 1] ?? "";
};

describe("buildMidiAbc — header", () => {
	it("writes meter, tempo and key", () => {
		const abc = abcFor([note(0, 1, 60)], { meter: { beats: 3, unit: 4 }, bpm: 96, sharps: -2 });
		expect(abc).toContain("M:3/4\nL:1/16\nQ:1/4=96\nK:Bb\n");
	});

	it("returns null without notes", () => {
		expect(buildMidiAbc(score([]))).toBeNull();
	});

	it("writes a grand staff only when both hands have notes", () => {
		const both = abcFor([note(0, 4, 64), note(0, 4, 48, BASS)]);
		expect(both).toContain("%%staves {1 2}\nV:1 clef=treble\nE16 |]\nV:2 clef=bass\nC,16 |]");
		const bassOnly = abcFor([note(0, 4, 48, BASS)]);
		expect(bassOnly).not.toContain("%%staves");
		expect(bassOnly).toContain("V:1 clef=bass\nC,16 |]");
	});
});

describe("buildMidiAbc — rhythm", () => {
	it("writes quarters and beams eighths per beat", () => {
		expect(voiceLine(abcFor([0, 1, 2, 3].map((q) => note(q, 1, 60 + q))), "V:1")).toBe("C4 ^C4 D4 ^D4 |]");
		const eighths = [0, 0.5, 1, 1.5].map((q, i) => note(q, 0.5, [60, 62, 64, 65][i] ?? 60));
		expect(voiceLine(abcFor(eighths), "V:1")).toBe("C2D2 E2F2 z8 |]");
	});

	it("snaps loose timing to the sixteenth grid", () => {
		expect(voiceLine(abcFor([note(0.03, 0.94, 60), note(1.02, 1.05, 62)]), "V:1")).toBe("C4 D4 z8 |]");
	});

	it("does not tie notes that overlap only by legato playing", () => {
		expect(voiceLine(abcFor([note(0, 1.15, 60), note(1, 1.12, 62), note(2, 1, 64)]), "V:1")).toBe("C4 D4 E4 z4 |]");
		// A written overlap of a sixteenth or more stays.
		expect(voiceLine(abcFor([note(0, 0.75, 60), note(0.5, 0.5, 64)]), "V:1")).toBe("C2-[CE-]E z12 |]");
	});

	it("gives a very short note one sixteenth", () => {
		expect(voiceLine(abcFor([note(0, 0.01, 60)]), "V:1")).toBe("Czz2 z12 |]");
	});

	it("ties a note over the barline and fills the bar with rests", () => {
		expect(voiceLine(abcFor([note(3, 2, 60)]), "V:1")).toBe("z12 C4- | C4 z12 |]");
	});

	it("splits an offbeat note at the beat", () => {
		expect(voiceLine(abcFor([note(0.5, 1, 60)]), "V:1")).toBe("z2C2- C2z2 z8 |]");
	});

	it("ties held notes of a chord while another voice moves", () => {
		const abc = abcFor([note(0, 2, 60), note(0, 2, 64), note(0, 1, 72), note(1, 1, 74)]);
		expect(voiceLine(abc, "V:1")).toBe("[C-E-c]4 [CEd]4 z8 |]");
	});

	it("re-strikes a repeated pitch instead of tying it", () => {
		expect(voiceLine(abcFor([note(0, 1.5, 60), note(1, 1, 60)]), "V:1")).toBe("C4 C4 z8 |]");
	});

	it("groups compound meters in dotted quarters", () => {
		const abc = abcFor([note(0, 1.5, 67), note(1.5, 0.5, 69), note(2, 0.5, 71), note(2.5, 0.5, 72)], {
			meter: { beats: 6, unit: 8 },
		});
		expect(voiceLine(abc, "V:1")).toBe("G6 A2B2c2 |]");
	});

	it("breaks the system every four measures", () => {
		const abc = abcFor([note(0, 20, 60)]);
		expect(abc.split("\n").filter((l) => l.startsWith("V:1"))).toHaveLength(2);
		expect(abc).toContain("C16- | C16- | C16- | C16- |\nV:1\nC16 |]");
	});
});

describe("buildMidiAbc — pitch spelling", () => {
	it("uses the key signature and restores naturals within the bar", () => {
		// G major: F# needs no accidental, F natural does, and the next F# is marked again.
		const abc = abcFor([note(0, 1, 66), note(1, 1, 65), note(2, 1, 66), note(3, 1, 67)], { sharps: 1 });
		expect(voiceLine(abc, "V:1")).toBe("F4 =F4 ^F4 G4 |]");
	});

	it("spells chromatic notes with flats in flat keys", () => {
		expect(voiceLine(abcFor([note(0, 1, 61), note(1, 1, 70)], { sharps: -1 }), "V:1")).toBe("_D4 B4 z8 |]");
	});

	it("writes octaves from low to high", () => {
		const abc = abcFor([note(0, 1, 36), note(1, 1, 59), note(2, 1, 72), note(3, 1, 84)]);
		expect(voiceLine(abc, "V:1")).toBe("C,,4 B,4 c4 c'4 |]");
	});

	it("guesses the key from the notes when the file has none", () => {
		const gMajor = [67, 69, 71, 72, 74, 76, 78, 79].map((pitch, i) => note(i, 1, pitch));
		expect(guessSharps(gMajor)).toBe(1);
		expect(abcFor(gMajor, { sharps: null })).toContain("K:G\n");
	});
});

describe("buildMidiAbc — abcjs", () => {
	it("produces ABC that abcjs parses without warnings", () => {
		const abc = abcFor([
			note(0, 2, 60), note(0, 2, 64), note(0, 1, 73), note(1, 1.5, 74), note(3.5, 1.25, 66),
			note(0, 4.5, 43, BASS), note(4.5, 0.75, 46, BASS),
		]);
		const [tune] = parseOnly(abc);
		expect(tune?.warnings).toBeUndefined();
		expect(tune?.lines.length).toBeGreaterThan(0);
	});
});

const smfNote = (tick: number, durationTicks: number, pitch: number, track = 0, channel = 0): SmfNote => ({
	tick, durationTicks, pitch, velocity: 90, channel, track,
});
const smfFile = (notes: SmfNote[], extra: Partial<SmfFile> = {}): SmfFile => ({
	format: 1, ticksPerQuarter: 480, durationTicks: 0, tracks: [], notes, tempos: [], timeSignatures: [], keySignatures: [], ...extra,
});

describe("scoreFromSmf", () => {
	it("converts ticks to quarters and reads tempo, meter and key", () => {
		const result = scoreFromSmf(smfFile([smfNote(480, 240, 64)], {
			tempos: [{ tick: 0, microsPerQuarter: 600000 }],
			timeSignatures: [{ tick: 0, numerator: 6, denominator: 8 }],
			keySignatures: [{ tick: 0, sharps: -3, minor: true }],
		}));
		expect(result.notes).toEqual([{ start: 1, end: 1.5, pitch: 64, staff: TREBLE }]);
		expect(result.bpm).toBe(100);
		expect(result.meter).toEqual({ beats: 6, unit: 8 });
		expect(result.sharps).toBe(-3);
	});

	it("falls back to 4/4 at 120 with an unknown key", () => {
		const result = scoreFromSmf(smfFile([smfNote(0, 480, 60)]));
		expect(result.meter).toEqual({ beats: 4, unit: 4 });
		expect(result.bpm).toBe(120);
		expect(result.sharps).toBeNull();
	});

	it("puts the higher of two tracks on the treble staff", () => {
		const result = scoreFromSmf(smfFile([smfNote(0, 480, 40, 0), smfNote(0, 480, 57, 1), smfNote(480, 480, 64, 1)]));
		expect(result.notes.map((n) => n.staff)).toEqual([BASS, TREBLE, TREBLE]);
	});

	it("splits at middle C otherwise and leaves out drums", () => {
		const result = scoreFromSmf(smfFile([smfNote(0, 480, 59), smfNote(0, 480, 60), smfNote(0, 480, 36, 0, 9)]));
		expect(result.notes.map((n) => [n.pitch, n.staff])).toEqual([[59, BASS], [60, TREBLE]]);
	});
});

describe("scoreFromEvents", () => {
	it("reads a recording at 120 BPM from the first note", () => {
		const result = scoreFromEvents([
			{ ms: 1000, d: [0x90, 60, 100] },
			{ ms: 1500, d: [0x80, 60, 0] },
			{ ms: 1500, d: [0x90, 48, 100] },
			{ ms: 2500, d: [0x90, 48, 0] },
		]);
		expect(result.notes).toEqual([
			{ start: 0, end: 1, pitch: 60, staff: TREBLE },
			{ start: 1, end: 3, pitch: 48, staff: BASS },
		]);
	});

	it("ends a note without note-off at the last event", () => {
		const result = scoreFromEvents([{ ms: 0, d: [0x90, 60, 100] }, { ms: 500, d: [0xb0, 64, 0] }]);
		expect(result.notes).toEqual([{ start: 0, end: 1, pitch: 60, staff: TREBLE }]);
	});
});
