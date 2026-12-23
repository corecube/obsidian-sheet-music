import { describe, expect, it } from "@jest/globals";
import { chordName, detectChord, type SoundingNote } from "./chord-detect";

const notes = (...pitches: number[]): SoundingNote[] => pitches.map((pitch) => ({ pitch, weight: 1 }));
const named = (sounding: SoundingNote[], semitones = 0, sharps = 0): string | null => {
	const chord = detectChord(sounding);
	return chord ? chordName(chord, semitones, sharps) : null;
};

describe("detectChord", () => {
	it("names triads", () => {
		expect(named(notes(48, 64, 67))).toBe("C");
		expect(named(notes(45, 60, 64))).toBe("Am");
		expect(named(notes(59, 62, 65))).toBe("Bdim");
	});

	it("names seventh chords", () => {
		expect(named(notes(43, 59, 62, 65))).toBe("G7");
		expect(named(notes(50, 53, 57, 60))).toBe("Dm7");
		expect(named(notes(48, 52, 55, 59))).toBe("Cmaj7");
	});

	it("writes an inversion as a slash chord", () => {
		expect(named(notes(52, 60, 67))).toBe("C/E");
	});

	it("reads a broken chord spread over the bar", () => {
		expect(named(notes(48, 55, 52, 55, 48, 55, 52, 55))).toBe("C");
	});

	it("ignores a short passing note", () => {
		const bar = [...notes(48, 52, 55).map((n) => ({ ...n, weight: 8 })), { pitch: 62, weight: 1 }];
		expect(named(bar)).toBe("C");
	});

	it("accepts a chord without its fifth", () => {
		expect(named(notes(48, 64))).toBe("C");
	});

	it("prefers the triad when a melody note adds a seventh briefly", () => {
		const bar = [...notes(48, 52, 55).map((n) => ({ ...n, weight: 4 })), { pitch: 71, weight: 1 }];
		expect(named(bar)).toBe("C");
	});

	it("names nothing for two notes a semitone apart or a bare fifth", () => {
		expect(detectChord(notes(63, 64))).toBeNull();
		expect(detectChord(notes(48, 55))).toBeNull();
	});

	it("names nothing for a single pitch, silence or a cluster", () => {
		expect(detectChord(notes(60, 72))).toBeNull();
		expect(detectChord([])).toBeNull();
		expect(detectChord(notes(60, 61, 62, 63))).toBeNull();
	});
});

describe("chordName", () => {
	it("moves with the transposition", () => {
		expect(named(notes(48, 64, 67), 2)).toBe("D");
		expect(named(notes(52, 60, 67), -3, 3)).toBe("A/C#");
	});

	it("spells with flats in a flat key", () => {
		expect(named(notes(46, 62, 65), 0, -2)).toBe("Bb");
		expect(named(notes(46, 62, 65), 0, 2)).toBe("A#");
		expect(named(notes(46, 62, 65), 0, 0)).toBe("Bb");
	});
});
