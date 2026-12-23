import type * as AlphaTab from "@coderline/alphatab";

/** What the viewer's controls work on. */
export interface ScoreContext {
	api: AlphaTab.AlphaTabApi;
	lib: typeof AlphaTab;
	/** The score as the file has it. */
	score: AlphaTab.model.Score;
	/**
	 * A copy in which every staff of a multi-staff track is its own track, so one hand of a piano
	 * can be shown or heard alone; the same object as `score` when no track has several staves.
	 */
	parts: AlphaTab.model.Score;
	/** The element alphaTab draws the score into, and the scrolling element around it. */
	surface: HTMLElement;
	scroller: HTMLElement;
	/** Called with the tracks about to be drawn whenever the voice selection changes what is shown. */
	beforeDraw?: (tracks: AlphaTab.model.Track[]) => void;
}
