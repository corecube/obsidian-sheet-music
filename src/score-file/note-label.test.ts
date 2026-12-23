import { describe, expect, it } from "@jest/globals";
import { noteName, noteNames } from "./note-label";

describe("noteName", () => {
	it("spells letters for the key", () => {
		expect(noteName(60, 0, "letters")).toBe("C");
		expect(noteName(66, 1, "letters")).toBe("F#");
		expect(noteName(70, -2, "letters")).toBe("Bb");
		expect(noteName(70, 2, "letters")).toBe("A#");
	});

	it("counts steps of the major key", () => {
		expect([60, 62, 64, 65, 67].map((pitch) => noteName(pitch, 0, "numbers"))).toEqual(["1", "2", "3", "4", "5"]);
		expect(noteName(67, 1, "numbers")).toBe("1");
		expect(noteName(66, 0, "numbers")).toBe("#4");
	});
});

describe("noteNames", () => {
	it("writes a chord from the lowest note up", () => {
		expect(noteNames([67, 60, 64], 0, "letters")).toBe("C·E·G");
		expect(noteNames([67, 60, 64], 0, "numbers")).toBe("1·3·5");
	});

	it("is empty for a rest", () => {
		expect(noteNames([], 0, "letters")).toBe("");
	});
});
