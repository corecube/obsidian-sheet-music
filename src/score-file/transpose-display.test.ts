import { describe, expect, it } from "@jest/globals";
import { transposeKeySignature } from "./transpose-display";

describe("transposeKeySignature", () => {
	it("moves the key by semitones", () => {
		expect(transposeKeySignature(0, 2)).toBe(2); // C → D
		expect(transposeKeySignature(0, -2)).toBe(-2); // C → Bb
		expect(transposeKeySignature(1, 5)).toBe(0); // G → C
		expect(transposeKeySignature(-3, 1)).toBe(4); // Eb → E
	});

	it("prefers the spelling with fewer accidentals", () => {
		expect(transposeKeySignature(0, 1)).toBe(-5); // C → Db, not C#
		expect(transposeKeySignature(4, 2)).toBe(-6); // E → Gb
	});

	it("returns to the same key after an octave", () => {
		expect(transposeKeySignature(-2, 12)).toBe(-2);
		expect(transposeKeySignature(3, -12)).toBe(3);
	});
});
