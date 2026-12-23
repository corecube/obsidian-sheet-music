// MIDI file → MusicXML, so alphaTab can show and play it like any other score file.
// Every MIDI track becomes a part; note times are snapped to a sixteenth grid. Pure: no DOM, no Obsidian.

import {
	MIDDLE_C,
	barSteps,
	gridBars,
	guessSharps,
	isCompound,
	pitchedNotes,
	quantise,
	smfSetup,
	spellPitch,
	timed,
	type GridChord,
	type GridNote,
} from "../midi-capture/grid";
import type { SmfFile, SmfNote } from "../midi-capture/smf-parse";

/** A track reaching below G3 and above F4 is written on two staves, like a piano. */
const GRAND_STAFF_LOW = 55;
const GRAND_STAFF_HIGH = 65;

/** Note type and dot for a length in sixteenths. */
const NOTE_TYPES = new Map<number, [string, boolean]>([
	[16, ["whole", false]],
	[12, ["half", true]],
	[8, ["half", false]],
	[6, ["quarter", true]],
	[4, ["quarter", false]],
	[3, ["eighth", true]],
	[2, ["eighth", false]],
	[1, ["16th", false]],
]);

interface Staff {
	clef: "G" | "F";
	notes: GridNote[];
}

interface Part {
	name: string;
	program: number;
	staves: Staff[];
}

/** Escapes markup and replaces control characters, which XML does not allow. */
const escapeXml = (text: string): string =>
	Array.from(text, (ch) => {
		if (ch.charCodeAt(0) < 0x20) return " ";
		return "<>&\"'".includes(ch) ? `&#${ch.charCodeAt(0)};` : ch;
	}).join("");

function buildPart(notes: SmfNote[], ticksPerQuarter: number, name: string, program: number): Part {
	const pitches = notes.map((n) => n.pitch);
	const lowest = Math.min(...pitches);
	const highest = Math.max(...pitches);
	const mean = pitches.reduce((sum, pitch) => sum + pitch, 0) / pitches.length;

	const toGrid = (selected: SmfNote[]): GridNote[] => quantise(selected.map((n) => timed(n, ticksPerQuarter)));

	if (lowest < GRAND_STAFF_LOW && highest > GRAND_STAFF_HIGH) {
		return {
			name,
			program,
			staves: [
				{ clef: "G", notes: toGrid(notes.filter((n) => n.pitch >= MIDDLE_C)) },
				{ clef: "F", notes: toGrid(notes.filter((n) => n.pitch < MIDDLE_C)) },
			],
		};
	}
	return { name, program, staves: [{ clef: mean >= MIDDLE_C ? "G" : "F", notes: toGrid(notes) }] };
}

/** The notes of one staff in one measure; `tiedIn` carries the pitches tied over from the chord before. */
function chordXml(chord: GridChord, staff: number, sharps: number, tiedIn: Set<number>): string {
	const [type, dotted] = NOTE_TYPES.get(chord.value) ?? ["16th", false];
	const tail = `<duration>${chord.value}</duration>`;
	const shape = `<voice>${staff}</voice><type>${type}</type>${dotted ? "<dot/>" : ""}<staff>${staff}</staff>`;
	if (chord.notes.length === 0) return `<note><rest/>${tail}${shape}</note>`;

	return chord.notes
		.map((note, index) => {
			const { step, alter, octave } = spellPitch(note.pitch, sharps);
			const stop = tiedIn.has(note.pitch);
			const ties = (stop ? '<tie type="stop"/>' : "") + (note.tied ? '<tie type="start"/>' : "");
			const tied = (stop ? '<tied type="stop"/>' : "") + (note.tied ? '<tied type="start"/>' : "");
			return (
				`<note>${index > 0 ? "<chord/>" : ""}` +
				`<pitch><step>${step}</step>${alter !== 0 ? `<alter>${alter}</alter>` : ""}<octave>${octave}</octave></pitch>` +
				`${tail}${ties}${shape}${tied ? `<notations>${tied}</notations>` : ""}</note>`
			);
		})
		.join("");
}

/** Returns null when the file has no notes to show. */
export function midiToMusicXml(file: SmfFile, title: string): string | null {
	const byTrack = new Map<number, SmfNote[]>();
	for (const note of pitchedNotes(file)) {
		const list = byTrack.get(note.track);
		if (list) list.push(note);
		else byTrack.set(note.track, [note]);
	}
	const trackIds = Array.from(byTrack.keys()).sort((a, b) => a - b);
	if (trackIds.length === 0) return null;

	const parts = trackIds.map((id, index) => {
		const info = file.tracks[id];
		const fallback = trackIds.length === 1 ? title : `Track ${index + 1}`;
		return buildPart(byTrack.get(id) ?? [], file.ticksPerQuarter, info?.name || fallback, info?.program ?? 0);
	});

	const setup = smfSetup(file);
	const { beats, unit } = setup.meter;
	const barLength = barSteps(setup.meter);
	const compound = isCompound(setup.meter);

	const allNotes = parts.flatMap((part) => part.staves.flatMap((staff) => staff.notes));
	const barCount = Math.ceil(allNotes.reduce((max, n) => Math.max(max, n.end), 0) / barLength);
	const sharps = setup.sharps ?? guessSharps(allNotes);
	const bpm = setup.bpm;

	const partList = parts
		.map(
			(part, index) =>
				`<score-part id="P${index + 1}"><part-name>${escapeXml(part.name)}</part-name>` +
				`<score-instrument id="P${index + 1}-I1"><instrument-name>${escapeXml(part.name)}</instrument-name></score-instrument>` +
				`<midi-instrument id="P${index + 1}-I1"><midi-program>${part.program + 1}</midi-program></midi-instrument></score-part>`,
		)
		.join("");

	const partsXml = parts.map((part, partIndex) => {
		const staffBars = part.staves.map((staff) => gridBars(staff.notes, barLength, barCount, compound));
		const tiedIn = part.staves.map(() => new Set<number>());
		const measures: string[] = [];

		for (let bar = 0; bar < barCount; bar++) {
			let xml = `<measure number="${bar + 1}">`;
			if (bar === 0) {
				const clefs = part.staves
					.map((staff, i) => `<clef number="${i + 1}"><sign>${staff.clef}</sign><line>${staff.clef === "G" ? 2 : 4}</line></clef>`)
					.join("");
				xml +=
					`<attributes><divisions>4</divisions><key><fifths>${sharps}</fifths></key>` +
					`<time><beats>${beats}</beats><beat-type>${unit}</beat-type></time>` +
					`${part.staves.length > 1 ? `<staves>${part.staves.length}</staves>` : ""}${clefs}</attributes>`;
				if (partIndex === 0) {
					xml +=
						`<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>` +
						`<per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;
				}
			}
			part.staves.forEach((_, staffIndex) => {
				if (staffIndex > 0) xml += `<backup><duration>${barLength}</duration></backup>`;
				for (const chord of staffBars[staffIndex]?.[bar] ?? []) {
					const carried = tiedIn[staffIndex] ?? new Set<number>();
					xml += chordXml(chord, staffIndex + 1, sharps, carried);
					tiedIn[staffIndex] = new Set(chord.notes.filter((note) => note.tied).map((note) => note.pitch));
				}
			});
			measures.push(`${xml}</measure>`);
		}
		return `<part id="P${partIndex + 1}">${measures.join("")}</part>`;
	});

	return (
		`<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">` +
		`<work><work-title>${escapeXml(title)}</work-title></work>` +
		`<part-list>${partList}</part-list>${partsXml.join("")}</score-partwise>`
	);
}
