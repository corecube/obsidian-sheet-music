import { describe, expect, it } from "@jest/globals";
import { INITIAL_DRAWN, VoiceSelection, planDraw } from "./track-selection-logic";

const shown = (selection: VoiceSelection) => selection.indexes((voice) => voice.shown);
const heard = (selection: VoiceSelection) => selection.indexes((voice) => voice.heard);

describe("VoiceSelection", () => {
	it("starts with everything on", () => {
		const selection = new VoiceSelection(3);
		expect(selection.untouched).toBe(true);
		expect(shown(selection)).toEqual([0, 1, 2]);
	});

	it("never hides the last shown voice", () => {
		const selection = new VoiceSelection(2);
		expect(selection.toggleShown(0)).toBe(true);
		expect(selection.toggleShown(1)).toBe(false);
		expect(shown(selection)).toEqual([1]);
	});

	it("mutes a voice without hiding it", () => {
		const selection = new VoiceSelection(2);
		selection.toggleHeard(1);
		expect(heard(selection)).toEqual([0]);
		expect(selection.allShown).toBe(true);
		expect(selection.untouched).toBe(false);
	});

	it("solos a voice and brings everything back on the second tap", () => {
		const selection = new VoiceSelection(3);
		selection.solo(1);
		expect(shown(selection)).toEqual([1]);
		expect(heard(selection)).toEqual([1]);
		selection.solo(1);
		expect(shown(selection)).toEqual([0, 1, 2]);
		expect(heard(selection)).toEqual([0, 1, 2]);
	});

	it("moves the solo to another voice", () => {
		const selection = new VoiceSelection(3);
		selection.solo(1);
		selection.solo(2);
		expect(shown(selection)).toEqual([2]);
	});

	it("mutes all, then unmutes all", () => {
		const selection = new VoiceSelection(2);
		selection.toggleHearAll();
		expect(heard(selection)).toEqual([]);
		selection.toggleHeard(0);
		selection.toggleHearAll();
		expect(heard(selection)).toEqual([0, 1]);
	});

	it("resets shown, heard and volume", () => {
		const selection = new VoiceSelection(2);
		selection.toggleShown(0);
		selection.toggleHeard(1);
		selection.setVolume(1, 0.4);
		selection.reset();
		expect(selection.untouched).toBe(true);
	});
});

describe("planDraw", () => {
	it("draws nothing new while everything is on", () => {
		expect(planDraw(INITIAL_DRAWN, new VoiceSelection(2)).action).toBe("none");
	});

	it("switches to the split copy on the first change, and back when everything is on again", () => {
		const selection = new VoiceSelection(2);
		selection.setVolume(0, 0.5);
		const first = planDraw(INITIAL_DRAWN, selection);
		expect(first).toEqual({ drawn: { split: true, shown: "0,1" }, action: "score" });

		selection.reset();
		expect(planDraw(first.drawn, selection)).toEqual({ drawn: INITIAL_DRAWN, action: "score" });
	});

	it("only changes the drawn voices while staying on the split copy", () => {
		const selection = new VoiceSelection(3);
		selection.toggleHeard(0);
		const first = planDraw(INITIAL_DRAWN, selection);
		selection.toggleShown(2);
		const second = planDraw(first.drawn, selection);
		expect(second).toEqual({ drawn: { split: true, shown: "0,1" }, action: "tracks" });

		selection.toggleHeard(1);
		expect(planDraw(second.drawn, selection).action).toBe("none");
	});
});
