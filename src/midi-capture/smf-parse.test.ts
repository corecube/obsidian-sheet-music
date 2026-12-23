import { describe, expect, it } from "@jest/globals";
import { parseSmf } from "./smf-parse";

const ascii = (text: string) => Array.from(text, (ch) => ch.charCodeAt(0));
const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const u32 = (n: number) => [(n >> 24) & 0xff, (n >> 16) & 0xff, ...u16(n)];
const END_OF_TRACK = [0x00, 0xff, 0x2f, 0x00];

const header = (format: number, tracks: number, division: number) => [
	...ascii("MThd"), ...u32(6), ...u16(format), ...u16(tracks), ...u16(division),
];
const track = (...events: number[]) => [
	...ascii("MTrk"), ...u32(events.length + END_OF_TRACK.length), ...events, ...END_OF_TRACK,
];
const smf = (...parts: number[][]) => parseSmf(new Uint8Array(parts.flat()));

describe("parseSmf — header", () => {
	it("reads format and ticks per quarter", () => {
		const file = smf(header(1, 1, 480), track());
		expect(file.format).toBe(1);
		expect(file.ticksPerQuarter).toBe(480);
		expect(file.notes).toEqual([]);
	});

	it("rejects data that is not a MIDI file", () => {
		expect(() => parseSmf(new Uint8Array(ascii("RIFF0000WAVEfmt ")))).toThrow("Not a MIDI file.");
		expect(() => parseSmf(new Uint8Array([]))).toThrow("Not a MIDI file.");
	});

	it("rejects SMPTE timing", () => {
		expect(() => smf(header(0, 1, 0xe728), track())).toThrow("SMPTE");
	});

	it("rejects a truncated track", () => {
		const bytes = [...header(0, 1, 480), ...track(0x00, 0x90, 60, 100)];
		expect(() => parseSmf(new Uint8Array(bytes.slice(0, -3)))).toThrow("ends unexpectedly");
	});
});

describe("parseSmf — notes", () => {
	it("pairs note-on with note-off", () => {
		const file = smf(header(0, 1, 480), track(
			0x00, 0x90, 60, 100,
			0x83, 0x60, 0x80, 60, 0, // delta 480
		));
		expect(file.notes).toEqual([
			{ tick: 0, durationTicks: 480, pitch: 60, velocity: 100, channel: 0, track: 0 },
		]);
		expect(file.durationTicks).toBe(480);
	});

	it("follows running status and treats velocity 0 as note-off", () => {
		const file = smf(header(0, 1, 96), track(
			0x00, 0x91, 60, 100,
			0x60, 60, 0,
			0x00, 64, 90,
			0x60, 64, 0,
		));
		expect(file.notes.map((n) => [n.tick, n.durationTicks, n.pitch, n.channel])).toEqual([
			[0, 96, 60, 1],
			[96, 96, 64, 1],
		]);
	});

	it("keeps the same pitch on different channels apart", () => {
		const file = smf(header(0, 1, 96), track(
			0x00, 0x90, 60, 100,
			0x00, 0x91, 60, 100,
			0x30, 0x81, 60, 0,
			0x30, 0x80, 60, 0,
		));
		expect(file.notes.map((n) => [n.channel, n.durationTicks])).toEqual([[0, 96], [1, 48]]);
	});

	it("ends a note without note-off at the end of the track", () => {
		const file = smf(header(0, 1, 96), track(0x00, 0x90, 60, 100, 0x60, 0xb0, 64, 0));
		expect(file.notes[0]?.durationTicks).toBe(96);
	});

	it("skips program changes, sysex and unknown chunks", () => {
		const file = smf(
			header(0, 1, 96),
			[...ascii("XFIH"), ...u32(2), 1, 2],
			track(
				0x00, 0xc0, 5,
				0x00, 0xf0, 0x03, 0x7e, 0x7f, 0xf7,
				0x00, 0x90, 62, 80,
				0x60, 0x80, 62, 0,
			),
		);
		expect(file.notes.map((n) => n.pitch)).toEqual([62]);
	});

	it("reads track names and the first program of each track", () => {
		const file = smf(
			header(1, 2, 96),
			track(0x00, 0xff, 0x03, 0x05, ...ascii("Piano"), 0x00, 0xc0, 0, 0x00, 0xc0, 40),
			track(0x00, 0x90, 48, 100, 0x60, 0x80, 48, 0),
		);
		expect(file.tracks).toEqual([
			{ name: "Piano", program: 0 },
			{ name: "", program: null },
		]);
	});

	it("numbers tracks and sorts notes by time", () => {
		const file = smf(
			header(1, 2, 96),
			track(0x60, 0x90, 72, 100, 0x60, 0x80, 72, 0),
			track(0x00, 0x90, 48, 100, 0x60, 0x80, 48, 0),
		);
		expect(file.notes.map((n) => [n.tick, n.pitch, n.track])).toEqual([
			[0, 48, 1],
			[96, 72, 0],
		]);
	});
});

describe("parseSmf — meta events", () => {
	it("reads tempo, time signature and key signature", () => {
		const file = smf(header(1, 1, 480), track(
			0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, // 500000
			0x00, 0xff, 0x58, 0x04, 6, 3, 24, 8, // 6/8
			0x00, 0xff, 0x59, 0x02, 0xfd, 1, // 3 flats, minor
			0x83, 0x60, 0xff, 0x59, 0x02, 2, 0, // 2 sharps, major at tick 480
		));
		expect(file.tempos).toEqual([{ tick: 0, microsPerQuarter: 500000 }]);
		expect(file.timeSignatures).toEqual([{ tick: 0, numerator: 6, denominator: 8 }]);
		expect(file.keySignatures).toEqual([
			{ tick: 0, sharps: -3, minor: true },
			{ tick: 480, sharps: 2, minor: false },
		]);
	});
});
