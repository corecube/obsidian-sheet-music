import type * as AlphaTab from "@coderline/alphatab";
import { beatCount } from "./beat-count";
import { noteNames, type NameStyle } from "./note-label";

const NO_GRACE = 0; // alphaTab's GraceType.None
const TICKS_PER_WHOLE = 3840;

export interface NoteLineOptions {
	/** Note names under the notes, or null for none. */
	names: NameStyle | null;
	/** Beat counts ("1 + 2 +") under the notes. */
	counts: boolean;
	/** The transposition the score is shown in; letters follow it, numbers stay the same. */
	semitones: number;
}

/**
 * Reading aids under the notes of every staff, written as extra lines of lyrics below any the file has:
 * first the note names, then the beat counts. What the beats had before is remembered, so switching the
 * lines off restores the file exactly.
 */
export class NoteLines {
	private readonly original = new Map<AlphaTab.model.Beat, string[] | null>();

	constructor(private readonly scores: AlphaTab.model.Score[]) {}

	apply(options: NoteLineOptions): void {
		this.original.forEach((lyrics, beat) => (beat.lyrics = lyrics));
		this.original.clear();
		if (!options.names && !options.counts) return;
		for (const score of this.scores) {
			for (const track of score.tracks) {
				for (const staff of track.staves) {
					if (!staff.isPercussion) this.addTo(staff, options);
				}
			}
		}
	}

	private addTo(staff: AlphaTab.model.Staff, { names, counts, semitones }: NoteLineOptions): void {
		// The lines follow the main voice of the staff; a second voice would print over it.
		const beats = staff.bars.flatMap((bar) => bar.voices[0]?.beats ?? []).filter((beat) => (beat.graceType as number) === NO_GRACE);
		// Every added line sits below the deepest line of lyrics in this staff.
		const lines = beats.reduce((max, beat) => Math.max(max, beat.lyrics?.length ?? 0), 0);

		for (const beat of beats) {
			const bar = beat.voice.bar;
			const added: string[] = [];
			if (names) {
				// The bar's key signature is the shown one, so it already includes the transposition.
				const pitches = beat.notes.map((note) => note.realValue + semitones);
				added.push(noteNames(pitches, bar.keySignature as number, names));
			}
			if (counts) {
				const unit = TICKS_PER_WHOLE / bar.masterBar.timeSignatureDenominator;
				added.push(beatCount(beat.absolutePlaybackStart - bar.masterBar.start, unit));
			}
			if (added.every((text) => text === "")) continue;

			this.original.set(beat, beat.lyrics);
			const lyrics = [...(beat.lyrics ?? [])];
			while (lyrics.length < lines) lyrics.push("");
			beat.lyrics = [...lyrics, ...added];
		}
	}
}
