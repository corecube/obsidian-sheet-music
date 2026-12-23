import { describe, expect, it } from "@jest/globals";
import { beatCount } from "./beat-count";

describe("beatCount", () => {
	it("numbers the beats from one", () => {
		expect([0, 960, 1920, 2880].map((tick) => beatCount(tick, 960))).toEqual(["1", "2", "3", "4"]);
	});

	it("writes a plus halfway between two beats", () => {
		expect(beatCount(480, 960)).toBe("+");
		expect(beatCount(2400, 960)).toBe("+");
	});

	it("counts sixteenths as 1 e + a", () => {
		expect([0, 240, 480, 720, 960].map((tick) => beatCount(tick, 960))).toEqual(["1", "e", "+", "a", "2"]);
	});

	it("marks triplets and faster notes with a dot", () => {
		expect(beatCount(320, 960)).toBe("·");
		expect(beatCount(640, 960)).toBe("·");
		expect(beatCount(120, 960)).toBe("·");
	});

	it("counts eighths in 6/8", () => {
		expect([0, 480, 960, 1440, 1920, 2400].map((tick) => beatCount(tick, 480))).toEqual(["1", "2", "3", "4", "5", "6"]);
	});
});
