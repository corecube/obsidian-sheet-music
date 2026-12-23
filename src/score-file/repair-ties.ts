import type { model } from "@coderline/alphatab";

type Note = model.Note;

const barIndex = (note: Note): number => note.beat.voice.bar.index;
const startOf = (note: Note): number => note.beat.voice.bar.masterBar.start + note.beat.playbackStart;

/** A tie can only come from the same pitch on the same staff, earlier in this bar or in the bar before. */
function isPlausibleOrigin(origin: Note, note: Note): boolean {
	const distance = barIndex(note) - barIndex(origin);
	return (
		origin.beat.voice.bar.staff === note.beat.voice.bar.staff &&
		origin.realValue === note.realValue &&
		(distance === 0 || distance === 1) &&
		startOf(origin) < startOf(note)
	);
}

/**
 * alphaTab's Capella import links some tied notes to an origin on the other staff or many bars away,
 * and its renderer then fails. Such a note is re-linked to the nearest earlier note of the same pitch
 * on its own staff; without one it is played and drawn as a normal note.
 * Returns the number of ties that were changed.
 */
export function repairTies(score: model.Score): number {
	let changed = 0;
	for (const track of score.tracks) {
		for (const staff of track.staves) {
			const notes = staff.bars.flatMap((bar) => bar.voices.flatMap((voice) => voice.beats.flatMap((beat) => beat.notes)));
			for (const note of notes) {
				if (!note.isTieDestination) continue;
				const origin = note.tieOrigin;
				if (origin && isPlausibleOrigin(origin, note)) continue;

				changed++;
				if (origin && origin.tieDestination === note) origin.tieDestination = null;
				let best: Note | null = null;
				for (const candidate of notes) {
					if (candidate === note || !isPlausibleOrigin(candidate, note)) continue;
					if (!best || startOf(candidate) > startOf(best)) best = candidate;
				}
				note.tieOrigin = best;
				note.isTieDestination = best !== null;
				if (best) best.tieDestination = note;
			}
		}
	}
	return changed;
}
