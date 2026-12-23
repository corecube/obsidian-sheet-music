import { describe, expect, it } from "@jest/globals";
import { DEFAULT_FOLLOW_MODE, FOLLOW_MODES, flowHeadroom } from "./follow-modes";

describe("follow modes", () => {
	it("starts with page turn and has no animation in the two cutting modes", () => {
		expect(DEFAULT_FOLLOW_MODE.id).toBe("page");
		for (const id of ["page", "line"]) {
			const mode = FOLLOW_MODES.find((entry) => entry.id === id);
			expect(mode).toMatchObject({ nativeBrowserSmoothScroll: false, scrollSpeed: 0 });
		}
	});
});

describe("flowHeadroom", () => {
	it("starts a line one line height lower, so it is still in view when it ends", () => {
		expect(flowHeadroom(48, 150, 800)).toBe(198);
	});

	it("starts as low as the line still fits on a short view", () => {
		expect(flowHeadroom(48, 150, 300)).toBe(150);
	});

	it("never goes below the usual headroom", () => {
		expect(flowHeadroom(48, 280, 300)).toBe(48);
		expect(flowHeadroom(48, 0, 800)).toBe(48);
	});
});
