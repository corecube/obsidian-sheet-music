import { describe, expect, it } from "@jest/globals";
import { parseMidiBlock } from "./player-logic";

describe("parseMidiBlock", () => {
	it("reads a file reference", () => {
		expect(parseMidiBlock("file: songs/prelude in c.mid\n")).toEqual({ kind: "file", path: "songs/prelude in c.mid" });
		expect(parseMidiBlock("\n  File:prelude.mid  ")).toEqual({ kind: "file", path: "prelude.mid" });
	});

	it("reads captured events and skips malformed lines", () => {
		expect(parseMidiBlock("0 144 60 100\nnot an event\n512 128 60 0\n7")).toEqual({
			kind: "events",
			events: [
				{ ms: 0, d: [144, 60, 100] },
				{ ms: 512, d: [128, 60, 0] },
			],
		});
	});

	it("returns no events for an empty block", () => {
		expect(parseMidiBlock("")).toEqual({ kind: "events", events: [] });
	});
});
