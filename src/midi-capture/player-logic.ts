// Reads the source of a `midi` block. Pure: no DOM, no Obsidian.

import type { MidiEvent } from "./capture-session";

export type MidiBlock =
	| { kind: "file"; path: string }
	| { kind: "events"; events: MidiEvent[] };

/** A block is either `file: <path to a .mid in the vault>` or captured events, one `<ms> <bytes…>` per line. */
export function parseMidiBlock(source: string): MidiBlock {
	const lines = source.split("\n").map((line) => line.trim()).filter((line) => line.length > 0);

	const file = /^file:\s*(.+)$/i.exec(lines[0] ?? "");
	if (file?.[1]) return { kind: "file", path: file[1].trim() };

	const events = lines.flatMap((line) => {
		const parts = line.split(/\s+/).map(Number);
		if (parts.length < 2 || parts.some(Number.isNaN)) return [];
		const [ms = 0, ...d] = parts;
		return [{ ms, d }];
	});
	return { kind: "events", events };
}
