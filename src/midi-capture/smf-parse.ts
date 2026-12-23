// Reads a Standard MIDI File (formats 0 and 1) into notes with tick positions
// plus the tempo, time signature and key signature changes. Pure: no DOM, no Obsidian.

export interface SmfNote {
	tick: number;
	durationTicks: number;
	pitch: number;
	velocity: number;
	channel: number;
	track: number;
}

export interface SmfTempo {
	tick: number;
	microsPerQuarter: number;
}

export interface SmfTimeSignature {
	tick: number;
	numerator: number;
	denominator: number;
}

export interface SmfKeySignature {
	tick: number;
	/** Number of sharps; negative for flats. */
	sharps: number;
	minor: boolean;
}

export interface SmfTrack {
	/** Track name from the file; empty when it has none. */
	name: string;
	/** First program change (General MIDI instrument, 0-based); null when the track sets none. */
	program: number | null;
}

export interface SmfFile {
	format: number;
	ticksPerQuarter: number;
	durationTicks: number;
	/** One entry per track chunk, indexed like `SmfNote.track`. */
	tracks: SmfTrack[];
	notes: SmfNote[];
	tempos: SmfTempo[];
	timeSignatures: SmfTimeSignature[];
	keySignatures: SmfKeySignature[];
}

interface Cursor {
	bytes: Uint8Array;
	pos: number;
	end: number;
}

function readByte(c: Cursor): number {
	const value = c.pos < c.end ? c.bytes[c.pos] : undefined;
	if (value === undefined) throw new Error("MIDI file ends unexpectedly.");
	c.pos++;
	return value;
}

function readUint(c: Cursor, length: number): number {
	let value = 0;
	for (let i = 0; i < length; i++) value = value * 256 + readByte(c);
	return value;
}

function readVarLen(c: Cursor): number {
	let value = 0;
	for (let i = 0; i < 4; i++) {
		const byte = readByte(c);
		value = value * 128 + (byte & 0x7f);
		if ((byte & 0x80) === 0) return value;
	}
	throw new Error("Invalid variable-length value in MIDI file.");
}

function readChunkId(c: Cursor): string {
	return String.fromCharCode(readByte(c), readByte(c), readByte(c), readByte(c));
}

function skip(c: Cursor, length: number): void {
	if (c.pos + length > c.end) throw new Error("MIDI file ends unexpectedly.");
	c.pos += length;
}

function readMeta(c: Cursor, tick: number, file: SmfFile, info: SmfTrack): void {
	const type = readByte(c);
	const length = readVarLen(c);
	const data: Cursor = { bytes: c.bytes, pos: c.pos, end: c.pos + length };
	skip(c, length);

	if (type === 0x03 && info.name === "") {
		let name = "";
		while (data.pos < data.end) name += String.fromCharCode(readByte(data));
		info.name = name.trim();
	} else if (type === 0x51 && length >= 3) {
		file.tempos.push({ tick, microsPerQuarter: readUint(data, 3) });
	} else if (type === 0x58 && length >= 2) {
		const numerator = readByte(data);
		file.timeSignatures.push({ tick, numerator, denominator: 2 ** readByte(data) });
	} else if (type === 0x59 && length >= 2) {
		const sf = readByte(data);
		file.keySignatures.push({
			tick,
			sharps: sf > 127 ? sf - 256 : sf,
			minor: readByte(data) === 1,
		});
	}
}

/** Returns the tick at which the track ends. */
function readTrack(c: Cursor, track: number, file: SmfFile): number {
	const info: SmfTrack = { name: "", program: null };
	file.tracks.push(info);
	const open = new Map<number, SmfNote[]>();
	let tick = 0;
	let status = 0;

	const noteOff = (key: number): void => {
		const note = open.get(key)?.shift();
		if (note) note.durationTicks = tick - note.tick;
	};

	while (c.pos < c.end) {
		tick += readVarLen(c);
		let first = readByte(c);

		if (first === 0xff) {
			readMeta(c, tick, file, info);
			continue;
		}
		if (first === 0xf0 || first === 0xf7) {
			skip(c, readVarLen(c));
			continue;
		}

		if (first & 0x80) {
			status = first;
			first = readByte(c);
		} else if (status === 0) {
			throw new Error("MIDI track starts with a data byte.");
		}

		const kind = status & 0xf0;
		const channel = status & 0x0f;
		const second = kind === 0xc0 || kind === 0xd0 ? 0 : readByte(c);
		const key = channel * 128 + first;

		if (kind === 0x90 && second > 0) {
			const note: SmfNote = { tick, durationTicks: 0, pitch: first, velocity: second, channel, track };
			file.notes.push(note);
			const stack = open.get(key);
			if (stack) stack.push(note);
			else open.set(key, [note]);
		} else if (kind === 0x80 || kind === 0x90) {
			noteOff(key);
		} else if (kind === 0xc0 && info.program === null) {
			info.program = first;
		}
	}

	// Notes without a note-off last until the end of the track.
	open.forEach((stack) => {
		for (const note of stack) note.durationTicks = tick - note.tick;
	});
	return tick;
}

export function parseSmf(bytes: Uint8Array): SmfFile {
	const c: Cursor = { bytes, pos: 0, end: bytes.length };

	if (bytes.length < 14 || readChunkId(c) !== "MThd") {
		throw new Error("Not a MIDI file.");
	}
	const headerLength = readUint(c, 4);
	const format = readUint(c, 2);
	skip(c, 2); // declared track count; the chunks themselves are authoritative
	const division = readUint(c, 2);
	skip(c, headerLength - 6);

	if (division & 0x8000) {
		throw new Error("MIDI files with SMPTE timing are not supported.");
	}
	if (division === 0) throw new Error("MIDI file has no time division.");

	const file: SmfFile = {
		format,
		ticksPerQuarter: division,
		durationTicks: 0,
		tracks: [],
		notes: [],
		tempos: [],
		timeSignatures: [],
		keySignatures: [],
	};

	let track = 0;
	while (c.pos < c.end) {
		const id = readChunkId(c);
		const length = readUint(c, 4);
		if (c.pos + length > c.end) throw new Error("MIDI file ends unexpectedly.");
		if (id === "MTrk") {
			const endTick = readTrack({ bytes, pos: c.pos, end: c.pos + length }, track, file);
			file.durationTicks = Math.max(file.durationTicks, endTick);
			track++;
		}
		c.pos += length;
	}

	file.notes.sort((a, b) => a.tick - b.tick || a.pitch - b.pitch);
	file.tempos.sort((a, b) => a.tick - b.tick);
	file.timeSignatures.sort((a, b) => a.tick - b.tick);
	file.keySignatures.sort((a, b) => a.tick - b.tick);
	return file;
}
