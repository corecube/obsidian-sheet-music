import { describe, expect, it } from "@jest/globals";
import { HEADER_SHOWN, headerAfterScroll, type HeaderState } from "./header-hide";

const scroll = (...positions: number[]): HeaderState => positions.reduce(headerAfterScroll, HEADER_SHOWN);

describe("headerAfterScroll", () => {
	it("hides after scrolling down a little way", () => {
		expect(scroll(10, 20).hidden).toBe(false);
		expect(scroll(10, 20, 40).hidden).toBe(true);
	});

	it("comes back after scrolling up a little way", () => {
		expect(scroll(100, 300, 290).hidden).toBe(true);
		expect(scroll(100, 300, 270).hidden).toBe(false);
	});

	it("measures the way back from the lowest point reached", () => {
		expect(scroll(100, 300, 500, 490, 480).hidden).toBe(true);
		expect(scroll(100, 300, 500, 470).hidden).toBe(false);
	});

	it("ignores small wobbles in both directions", () => {
		expect(scroll(10, 20, 12, 22, 15).hidden).toBe(false);
		expect(scroll(300, 290, 305, 285, 300).hidden).toBe(true);
	});

	it("is always shown at the top", () => {
		expect(scroll(100, 300, 0).hidden).toBe(false);
		expect(scroll(100, 300, 8).hidden).toBe(false);
	});

	it("hides on a jump down and shows on a jump back up, as playback does at a loop", () => {
		expect(scroll(900).hidden).toBe(true);
		expect(scroll(900, 200).hidden).toBe(false);
	});
});
