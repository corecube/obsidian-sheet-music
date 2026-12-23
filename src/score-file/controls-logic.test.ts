import { describe, expect, it } from "@jest/globals";
import { clampWhole, formatTime, parseNumber, stepDown, stepUp, type NumberRange } from "./controls-logic";

const percent: NumberRange = { min: 10, max: 300, step: 5, initial: 100 };

describe("formatTime", () => {
	it("writes minutes and two-digit seconds", () => {
		expect(formatTime(0)).toBe("0:00");
		expect(formatTime(65_900)).toBe("1:05");
		expect(formatTime(-5)).toBe("0:00");
	});
});

describe("number fields", () => {
	it("keeps a typed value whole and inside the range", () => {
		expect(clampWhole(87.4, percent)).toBe(87);
		expect(clampWhole(5, percent)).toBe(10);
		expect(clampWhole(900, percent)).toBe(300);
	});

	it("falls back when nothing readable was typed", () => {
		expect(parseNumber("  ", 100)).toBe(100);
		expect(parseNumber("abc", 100)).toBe(100);
		expect(parseNumber("-3", 0)).toBe(-3);
	});

	it("steps from a typed value onto the step grid", () => {
		expect(stepUp(87, 5)).toBe(90);
		expect(stepDown(87, 5)).toBe(85);
		expect(stepUp(90, 5)).toBe(95);
		expect(stepDown(90, 5)).toBe(85);
		expect(stepDown(-2, 1)).toBe(-3);
	});
});
