import type { model } from "@coderline/alphatab";

const DEFAULT_ACCIDENTAL_MODE = 0; // alphaTab's NoteAccidentalMode.Default: spelled from the key signature

/** Key signature as a number of sharps (negative: flats), moved by semitones and kept within six accidentals. */
export function transposeKeySignature(sharps: number, semitones: number): number {
	const moved = sharps + 7 * semitones;
	return ((((moved + 6) % 12) + 12) % 12) - 6;
}

/**
 * Shows a score in another key without touching its notes: every staff gets a display offset, every bar the
 * transposed key signature, and accidentals the file had fixed per note are left to the new key signature.
 * The written state is remembered, so going back to no transposition restores the file exactly.
 */
export class DisplayTransposer {
	private readonly staffOffsets = new Map<model.Staff, number>();
	private readonly keySignatures = new Map<model.Bar, number>();
	private readonly accidentalModes = new Map<model.Note, number>();

	constructor(scores: model.Score[]) {
		for (const score of scores) {
			for (const track of score.tracks) {
				for (const staff of track.staves) {
					if (staff.isPercussion) continue;
					this.staffOffsets.set(staff, staff.displayTranspositionPitch);
					for (const bar of staff.bars) {
						this.keySignatures.set(bar, bar.keySignature as number);
						for (const voice of bar.voices) {
							for (const beat of voice.beats) {
								for (const note of beat.notes) this.accidentalModes.set(note, note.accidentalMode as number);
							}
						}
					}
				}
			}
		}
	}

	apply(semitones: number): void {
		this.staffOffsets.forEach((offset, staff) => {
			// alphaTab subtracts this value from the sounding pitch to get the written one.
			staff.displayTranspositionPitch = offset - semitones;
		});
		this.keySignatures.forEach((sharps, bar) => {
			bar.keySignature = (semitones === 0 ? sharps : transposeKeySignature(sharps, semitones)) as model.KeySignature;
		});
		this.accidentalModes.forEach((mode, note) => {
			note.accidentalMode = (semitones === 0 ? mode : DEFAULT_ACCIDENTAL_MODE) as model.NoteAccidentalMode;
		});
	}
}
