// What is written under a note: its name, as a letter or as a step of the key. Pure: no DOM, no Obsidian.

import { spellPitch } from "../midi-capture/grid";
import { scaleDegree } from "./chord-detect";

/** Note names as letters (C, F#) or as steps of the major key (1, #4). */
export type NameStyle = "letters" | "numbers";

/** Several notes on one stem are written from the lowest up, with a dot between them. */
const CHORD_SEPARATOR = "·";

/** The name of a pitch in a key signature (sharps; negative: flats). */
export function noteName(pitch: number, sharps: number, style: NameStyle): string {
	if (style === "numbers") return scaleDegree(pitch, sharps);
	const { step, alter } = spellPitch(pitch, sharps);
	return step + (alter > 0 ? "#" : "b").repeat(Math.abs(alter));
}

/** The names of everything on one stem; empty for a rest. */
export function noteNames(pitches: number[], sharps: number, style: NameStyle): string {
	return [...pitches]
		.sort((a, b) => a - b)
		.map((pitch) => noteName(pitch, sharps, style))
		.join(CHORD_SEPARATOR);
}
