import type * as AlphaTab from "@coderline/alphatab";
import { barChords, chordName, chordNumber, type ChordChange, type TimedSoundingNote } from "./chord-detect";

const CHORD_ID_PREFIX = "sheet-music-bar-";
const NO_GRACE = 0; // alphaTab's GraceType.None
const MIDDLE_C = 60;
/** The harmony usually lies in the accompaniment, so notes below middle C count double against the melody. */
const LOW_REGISTER_EMPHASIS = 2;
const TICKS_PER_WHOLE = 3840;

/** Chord symbols as letters (C, Am) or as steps of the key (1, 6m). */
export type ChordStyle = "letters" | "numbers";

/** Length of one beat in ticks: the denominator's note value, or a dotted quarter in 6/8, 9/8 and 12/8. */
function beatTicks(bar: AlphaTab.model.MasterBar): number {
	const unit = TICKS_PER_WHOLE / bar.timeSignatureDenominator;
	const compound = bar.timeSignatureDenominator === 8 && bar.timeSignatureNumerator >= 6 && bar.timeSignatureNumerator % 3 === 0;
	return compound ? unit * 3 : unit;
}

/**
 * Chord symbols over the bars, worked out from the notes of all voices together. They are written into
 * the score as alphaTab chords on the beats of one staff where each chord starts, and taken out again when
 * hidden. Bars for which the file brings its own chord symbols are left alone.
 */
export class ChordLabels {
	/** Per bar: the chords and the tick, from the start of the bar, at which each begins. */
	private readonly chords: ChordChange[][];
	private placed: { beat: AlphaTab.model.Beat; staff: AlphaTab.model.Staff; id: string }[] = [];

	constructor(
		private readonly lib: typeof AlphaTab,
		score: AlphaTab.model.Score,
	) {
		this.chords = score.masterBars.map((masterBar, index) => {
			const sounding: TimedSoundingNote[] = [];
			for (const track of score.tracks) {
				for (const staff of track.staves) {
					if (staff.isPercussion) continue;
					for (const voice of staff.bars[index]?.voices ?? []) {
						for (const beat of voice.beats) {
							if ((beat.graceType as number) !== NO_GRACE) continue;
							const start = beat.absolutePlaybackStart - masterBar.start;
							for (const note of beat.notes) {
								sounding.push({
									pitch: note.realValue,
									start,
									end: start + beat.playbackDuration,
									emphasis: note.realValue < MIDDLE_C ? LOW_REGISTER_EMPHASIS : 1,
								});
							}
						}
					}
				}
			}
			return barChords(sounding, masterBar.calculateDuration(), beatTicks(masterBar));
		});
	}

	/** Shows the symbols above a staff, named for the transposition and key the score is shown in. */
	show(staff: AlphaTab.model.Staff, semitones: number, style: ChordStyle): void {
		this.clear();
		staff.bars.forEach((bar, index) => {
			const changes = this.chords[index] ?? [];
			const beats = bar.voices
				.filter((voice) => !voice.isEmpty)
				.flatMap((voice) => voice.beats)
				.filter((beat) => (beat.graceType as number) === NO_GRACE);
			if (changes.length === 0 || beats.some((beat) => beat.hasChord)) return;
			const barStart = bar.masterBar.start;

			changes.forEach((change, order) => {
				// A symbol can only hang on a beat of this staff: the one that starts with the chord, or else the
				// next one before the following chord. A chord that falls inside a held note of this staff is skipped.
				const until = changes[order + 1]?.at ?? Number.POSITIVE_INFINITY;
				const beat = beats
					.filter((candidate) => !candidate.hasChord)
					.map((candidate) => ({ candidate, at: candidate.absolutePlaybackStart - barStart }))
					.filter(({ at }) => at >= change.at && at < until)
					.sort((a, b) => a.at - b.at)[0]?.candidate;
				if (!beat) return;

				const symbol = new this.lib.model.Chord();
				// The bar's key signature is the shown one, so it already includes the transposition.
				const sharps = bar.keySignature as number;
				symbol.name =
					style === "numbers"
						? chordNumber({ ...change.chord, root: change.chord.root + semitones, bass: change.chord.bass === null ? null : change.chord.bass + semitones }, sharps)
						: chordName(change.chord, semitones, sharps);
				symbol.showDiagram = false;
				const id = `${CHORD_ID_PREFIX}${index}-${order}`;
				staff.addChord(id, symbol);
				beat.chordId = id;
				this.placed.push({ beat, staff, id });
			});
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
