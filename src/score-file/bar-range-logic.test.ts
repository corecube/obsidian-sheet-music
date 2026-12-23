import { describe, expect, it } from "@jest/globals";
import { barAtTick, barRangeFromTicks, parseBar, parseBarRange } from "./bar-range-logic";

describe("parseBar", () => {
	it("keeps a typed bar inside the piece", () => {
		expect(parseBar("12", 20)).toBe(12);
		expect(parseBar("0", 20)).toBe(1);
		expect(parseBar("500", 20)).toBe(20);
	});

	it("gives nothing for an empty or unreadable field", () => {
		expect(parseBar(" ", 20)).toBeNull();
		expect(parseBar("abc", 20)).toBeNull();
	});
});

describe("parseBarRange", () => {
	it("means the whole piece when both fields are empty", () => {
		expect(parseBarRange("", " ", 20)).toBeNull();
	});

	it("fills an empty field with the first or last bar", () => {
		expect(parseBarRange("5", "", 20)).toEqual({ from: 5, to: 20 });
		expect(parseBarRange("", "8", 20)).toEqual({ from: 1, to: 8 });
	});

	it("keeps the range inside the piece and in order", () => {
		expect(parseBarRange("0", "99", 20)).toEqual({ from: 1, to: 20 });
		expect(parseBarRange("9", "4", 20)).toEqual({ from: 9, to: 9 });
		expect(parseBarRange("2.6", "x", 20)).toEqual({ from: 3, to: 20 });
	});
});

describe("bars from ticks", () => {
	const starts = [0, 3840, 7680, 11520];

	it("finds the bar a tick lies in", () => {
		expect(barAtTick(starts, 0)).toBe(1);
		expect(barAtTick(starts, 3839)).toBe(1);
		expect(barAtTick(starts, 3840)).toBe(2);
		expect(barAtTick(starts, 99999)).toBe(4);
	});

	it("does not count the bar an end tick only touches", () => {
		expect(barRangeFromTicks(starts, 3840, 11520)).toEqual({ from: 2, to: 3 });
		expect(barRangeFromTicks(starts, 3840, 3840)).toEqual({ from: 2, to: 2 });
	});
});
