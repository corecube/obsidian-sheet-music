// Which voices are shown and heard, and what that means for drawing. Pure: no DOM, no Obsidian.

export interface VoiceState {
	shown: boolean;
	heard: boolean;
	/** 0 to 1. */
	volume: number;
}

/** Shown, heard and volume per voice; everything starts on at full volume. */
export class VoiceSelection {
	readonly voices: VoiceState[];

	constructor(count: number) {
		this.voices = Array.from({ length: count }, () => ({ shown: true, heard: true, volume: 1 }));
	}

	get allShown(): boolean {
		return this.voices.every((voice) => voice.shown);
	}

	get allHeard(): boolean {
		return this.voices.every((voice) => voice.heard);
	}

	/** Nothing differs from the file as it is. */
	get untouched(): boolean {
		return this.allShown && this.allHeard && this.voices.every((voice) => voice.volume === 1);
	}

	/** Indexes of the voices that match. */
	indexes(match: (voice: VoiceState) => boolean): number[] {
		return this.voices.flatMap((voice, index) => (match(voice) ? [index] : []));
	}

	get noneShown(): boolean {
		return this.voices.every((voice) => !voice.shown);
	}

	toggleShown(index: number): void {
		const voice = this.voices[index];
		if (voice) voice.shown = !voice.shown;
	}

	toggleHeard(index: number): void {
		const voice = this.voices[index];
		if (voice) voice.heard = !voice.heard;
	}

	setVolume(index: number, volume: number): void {
		const voice = this.voices[index];
		if (voice) voice.volume = volume;
	}

	/** Hides everything, or shows everything when something is already hidden. */
	toggleShowAll(): void {
		const shown = !this.allShown;
		for (const voice of this.voices) voice.shown = shown;
	}

	/** Mutes everything, or unmutes everything when something is already muted. */
	toggleHearAll(): void {
		const heard = !this.allHeard;
		for (const voice of this.voices) voice.heard = heard;
	}

	/** Everything shown and heard at full volume. */
	reset(): void {
		for (const voice of this.voices) Object.assign(voice, { shown: true, heard: true, volume: 1 });
	}

	/** Shows and plays one voice alone; on the voice that is already alone, brings everything back. */
	solo(index: number): void {
		const alone = this.voices.every((voice, i) => (i === index) === voice.shown && (i === index) === voice.heard);
		this.voices.forEach((voice, i) => {
			voice.shown = alone || i === index;
			voice.heard = alone || i === index;
		});
	}
}

/** What is laid out: the file's own score or the split copy, and which voices. */
export interface DrawnState {
	split: boolean;
	shown: string;
}

export interface DrawPlan {
	drawn: DrawnState;
	/** "score" loads the other copy, "tracks" only changes which voices are drawn. */
	action: "score" | "tracks" | "none";
	/** Indexes of the voices to lay out, when the split copy is used. */
	voices: number[];
	/** No voice is shown: the score is blanked instead of redrawn, since a score needs at least one voice. */
	blank: boolean;
}

export const INITIAL_DRAWN: DrawnState = { split: false, shown: "" };

/**
 * What has to be redrawn for a selection. Staves of one track share a sound channel, so anything but
 * "everything on" needs the split copy; the file's own score is kept otherwise, so a piano keeps its grand staff.
 * With nothing shown, what is laid out stays as it is (playback goes on), only the copy is switched if needed.
 */
export function planDraw(drawn: DrawnState, selection: VoiceSelection): DrawPlan {
	const split = !selection.untouched;
	const blank = selection.noneShown;
	let voices = selection.indexes((voice) => voice.shown);
	if (blank) voices = drawn.split ? drawn.shown.split(",").map(Number) : selection.indexes(() => true);
	const next: DrawnState = { split, shown: split ? voices.join(",") : "" };
	const action = next.split !== drawn.split ? "score" : next.shown !== drawn.shown ? "tracks" : "none";
	return { drawn: next, action, voices, blank };
}
