import { describe, expect, it } from "@jest/globals";
import type { SmfFile, SmfNote } from "../midi-capture/smf-parse";
import { midiToMusicXml } from "./midi-musicxml";

const note = (tick: number, durationTicks: number, pitch: number, track = 0, channel = 0): SmfNote => ({
	tick, durationTicks, pitch, velocity: 90, channel, track,
});
const smf = (notes: SmfNote[], extra: Partial<SmfFile> = {}): SmfFile => ({
	format: 1, ticksPerQuarter: 480, durationTicks: 0, tracks: [], notes, tempos: [], timeSignatures: [], keySignatures: [], ...extra,
});
const xmlFor = (notes: SmfNote[], extra: Partial<SmfFile> = {}) => midiToMusicXml(smf(notes, extra), "Song") ?? "";
const count = (xml: string, needle: string) => xml.split(needle).length - 1;

describe("midiToMusicXml", () => {
	it("returns null without notes, and ignores drums", () => {
		expect(midiToMusicXml(smf([]), "Song")).toBeNull();
		expect(midiToMusicXml(smf([note(0, 480, 36, 0, 9)]), "Song")).toBeNull();
	});

	it("writes meter, key, tempo and title", () => {
		const xml = xmlFor([note(0, 480, 64)], {
			tempos: [{ tick: 0, microsPerQuarter: 600000 }],
			timeSignatures: [{ tick: 0, numerator: 3, denominator: 4 }],
			keySignatures: [{ tick: 0, sharps: -2, minor: false }],
		});
		expect(xml).toContain("<work-title>Song</work-title>");
		expect(xml).toContain("<key><fifths>-2</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time>");
		expect(xml).toContain('<sound tempo="100"/>');
	});

	it("writes a quarter note and fills the bar with a rest", () => {
		const xml = xmlFor([note(0, 480, 61)]);
		expect(xml).toContain(
			"<note><pitch><step>C</step><alter>1</alter><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>",
		);
		expect(xml).toContain("<note><rest/><duration>12</duration><voice>1</voice><type>half</type><dot/><staff>1</staff></note>");
	});

	it("ties a note across the barline at both ends", () => {
		const xml = xmlFor([note(480 * 3, 480 * 2, 60)]);
		expect(xml).toContain('<tie type="start"/><voice>1</voice><type>quarter</type><staff>1</staff><notations><tied type="start"/></notations>');
		expect(xml).toContain('<tie type="stop"/><voice>1</voice><type>quarter</type><staff>1</staff><notations><tied type="stop"/></notations>');
	});

	it("marks the upper notes of a chord", () => {
		const xml = xmlFor([note(0, 480, 60), note(0, 480, 64), note(0, 480, 67)]);
		expect(count(xml, "<chord/>")).toBe(2);
	});

	it("makes one part per track with its name and instrument", () => {
		const xml = xmlFor([note(0, 480, 72, 1), note(0, 480, 43, 2)], {
			tracks: [{ name: "", program: null }, { name: "Flute & Co", program: 73 }, { name: "", program: null }],
		});
		expect(count(xml, "<score-part ")).toBe(2);
		expect(xml).toContain("<part-name>Flute &#38; Co</part-name>");
		expect(xml).toContain("<midi-program>74</midi-program>");
		expect(xml).toContain("<part-name>Track 2</part-name>");
		// A high and a low track each get the clef that fits them.
		expect(xml).toContain('<clef number="1"><sign>G</sign><line>2</line></clef>');
		expect(xml).toContain('<clef number="1"><sign>F</sign><line>4</line></clef>');
	});

	it("puts a wide-ranging track on two staves", () => {
		const xml = xmlFor([note(0, 480, 76), note(0, 480, 40)]);
		expect(xml).toContain("<staves>2</staves>");
		expect(xml).toContain("<backup><duration>16</duration></backup>");
		expect(xml).toContain("<octave>2</octave></pitch><duration>4</duration><voice>2</voice><type>quarter</type><staff>2</staff>");
		expect(xml).toContain("<part-name>Song</part-name>");
	});
});
