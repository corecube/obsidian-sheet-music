import type * as AlphaTab from "@coderline/alphatab";
import { chordName, detectChord, type DetectedChord, type SoundingNote } from "./chord-detect";

const CHORD_ID_PREFIX = "sheet-music-bar-";
const NO_GRACE = 0; // alphaTab's GraceType.None
const MIDDLE_C = 60;
/** The harmony usually lies in the accompaniment, so notes below middle C count double against the melody. */
const LOW_REGISTER_WEIGHT = 2;

/**
 * Chord symbols over the bars, worked out from the notes of all voices together. They are written into
 * the score as alphaTab chords on the first beat of each bar of one staff, and taken out again when hidden.
 * Bars for which the file brings its own chord symbols are left alone.
 */
export class ChordLabels {
	private readonly chords: (DetectedChord | null)[];
	private placed: { beat: AlphaTab.model.Beat; staff: AlphaTab.model.Staff; id: string }[] = [];

	constructor(
		private readonly lib: typeof AlphaTab,
		score: AlphaTab.model.Score,
	) {
		this.chords = score.masterBars.map((_, index) => {
			const sounding: SoundingNote[] = [];
			for (const track of score.tracks) {
				for (const staff of track.staves) {
					if (staff.isPercussion) continue;
					for (const voice of staff.bars[index]?.voices ?? []) {
						for (const beat of voice.beats) {
							if ((beat.graceType as number) !== NO_GRACE) continue;
							for (const note of beat.notes) {
								const weight = beat.playbackDuration * (note.realValue < MIDDLE_C ? LOW_REGISTER_WEIGHT : 1);
								sounding.push({ pitch: note.realValue, weight });
							}
						}
					}
				}
			}
			return detectChord(sounding);
		});
	}

	/** Shows the symbols above a staff, named for the transposition and key the score is shown in. */
	show(staff: AlphaTab.model.Staff, semitones: number): void {
		this.clear();
		staff.bars.forEach((bar, index) => {
			const chord = this.chords[index];
			if (!chord) return;
			const beats = bar.voices.flatMap((voice) => voice.beats);
			if (beats.some((beat) => beat.hasChord)) return;
			const beat = (bar.voices.find((voice) => !voice.isEmpty) ?? bar.voices[0])?.beats[0];
			if (!beat) return;

			const symbol = new this.lib.model.Chord();
			symbol.name = chordName(chord, semitones, bar.keySignature as number);
			symbol.showDiagram = false;
			const id = `${CHORD_ID_PREFIX}${index}`;
			staff.addChord(id, symbol);
			beat.chordId = id;
			this.placed.push({ beat, staff, id });
		});
	}

	clear(): void {
		for (const { beat, staff, id } of this.placed) {
			beat.chordId = null;
			staff.chords?.delete(id);
		}
		this.placed = [];
	}
}
