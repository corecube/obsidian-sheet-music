import { describe, expect, it } from "@jest/globals";
import { barChords, chordName, chordNumber, detectChord, type SoundingNote, type TimedSoundingNote } from "./chord-detect";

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

describe("barChords", () => {
	// A 4/4 bar in beats: positions 0 to 4.
	const chord = (start: number, end: number, ...pitches: number[]): TimedSoundingNote[] =>
		pitches.map((pitch) => ({ pitch, start, end, emphasis: 1 }));
	const names = (notes: TimedSoundingNote[]) => barChords(notes, 4, 1).map((change) => `${change.at}:${chordName(change.chord, 0, 0)}`);

	it("names one chord for a bar with one harmony", () => {
		expect(names(chord(0, 4, 48, 52, 55))).toEqual(["0:C"]);
	});

	it("places a second chord where the harmony changes", () => {
		expect(names([...chord(0, 2, 48, 52, 55), ...chord(2, 4, 43, 59, 62)])).toEqual(["0:C", "2:G"]);
	});

	it("follows a change on every beat", () => {
		const bar = [...chord(0, 1, 48, 52, 55), ...chord(1, 2, 41, 57, 60), ...chord(2, 3, 43, 59, 62), ...chord(3, 4, 48, 52, 55)];
		expect(names(bar)).toEqual(["0:C", "1:F", "2:G", "3:C"]);
	});

	it("keeps one chord under a moving melody", () => {
		const melody = [0, 1, 2, 3].flatMap((beat) => chord(beat, beat + 1, [72, 74, 76, 79][beat] ?? 72));
		expect(names([...chord(0, 4, 48, 52, 55), ...melody])).toEqual(["0:C"]);
	});

	it("does not split a broken chord into two-note fragments", () => {
		const broken = [...chord(0, 1, 48), ...chord(1, 2, 52), ...chord(2, 3, 55), ...chord(3, 4, 52)];
		expect(names(broken)).toEqual(["0:C"]);
	});

	it("names a chord that only enters later in the bar where it starts", () => {
		expect(names([...chord(0, 2, 63), ...chord(0.5, 1, 64), ...chord(2, 4, 45, 60, 64)])).toEqual(["2:Am"]);
	});

	it("starts a chord at its bass note, even when the rest follows later", () => {
		expect(names([...chord(0, 4, 45), ...chord(1, 4, 60, 64)])).toEqual(["0:Am"]);
	});

	it("names nothing for an empty bar", () => {
		expect(names([])).toEqual([]);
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

	it("writes the bass of an inversion as the chord tone it is", () => {
		expect(named(notes(56, 64, 71))).toBe("E/G#");
		expect(named(notes(51, 60, 68), 0, -4)).toBe("Ab/Eb");
	});
});

describe("chordNumber", () => {
	const number = (sounding: SoundingNote[], sharps = 0): string | null => {
		const chord = detectChord(sounding);
		return chord ? chordNumber(chord, sharps) : null;
	};

	it("counts the chord's step in the major key", () => {
		expect(number(notes(48, 64, 67))).toBe("1");
		expect(number(notes(41, 57, 60))).toBe("4");
		expect(number(notes(43, 59, 62))).toBe("5");
		expect(number(notes(45, 60, 64))).toBe("6m");
	});

	it("is the same chord step in another key", () => {
		expect(number(notes(50, 66, 69), 2)).toBe("1");
		expect(number(notes(45, 61, 64), 2)).toBe("5");
	});

	it("marks sevenths, inversions and steps outside the key", () => {
		expect(number(notes(43, 59, 62, 65))).toBe("5⁷");
		expect(number(notes(52, 60, 67))).toBe("1/3");
		expect(number(notes(46, 62, 65))).toBe("b7");
		expect(number(notes(59, 62, 65))).toBe("7°");
	});
});
