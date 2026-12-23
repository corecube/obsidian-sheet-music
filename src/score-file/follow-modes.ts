// How the score follows the playback cursor. Pure: no DOM, no Obsidian.

/** The alphaTab player settings one way of following comes down to. */
export interface FollowMode {
	id: string;
	label: string;
	/** alphaTab's ScrollMode: 0 off, 1 on every new line, 2 when the cursor leaves the view, 3 constantly. */
	scrollMode: number;
	/** True lets the browser animate the scroll; false makes alphaTab scroll itself in `scrollSpeed` ms. */
	nativeBrowserSmoothScroll: boolean;
	/** Duration of alphaTab's own scroll in milliseconds; 0 cuts to the new place without animation. */
	scrollSpeed: number;
}

/** From the least to the most movement on screen, then off. */
export const FOLLOW_MODES: FollowMode[] = [
	// The score stands still until the cursor leaves the visible part, then cuts to the next screenful.
	{ id: "page", label: "Page turn", scrollMode: 2, nativeBrowserSmoothScroll: false, scrollSpeed: 0 },
	// Cuts to every new line as the cursor reaches it.
	{ id: "line", label: "Line", scrollMode: 1, nativeBrowserSmoothScroll: false, scrollSpeed: 0 },
	// A short animated scroll to every new line.
	{ id: "glide", label: "Glide", scrollMode: 1, nativeBrowserSmoothScroll: true, scrollSpeed: 300 },
	// Moves all the time, at the speed of the music.
	{ id: "flow", label: "Flow", scrollMode: 3, nativeBrowserSmoothScroll: false, scrollSpeed: 300 },
	{ id: "off", label: "Off", scrollMode: 0, nativeBrowserSmoothScroll: false, scrollSpeed: 0 },
];

/**
 * Room above the line being played in Flow mode. alphaTab starts a line at this distance from the top and
 * then scrolls up by the line's height while it plays, so with only the usual headroom the line would slide
 * out of view before it ends. Starting one line height lower keeps it visible to its last note; on a view too
 * short for that, the line starts as low as it can while still fitting.
 */
export function flowHeadroom(headroom: number, lineHeight: number, viewHeight: number): number {
	return Math.max(headroom, Math.min(headroom + lineHeight, viewHeight - lineHeight));
}

/** Page turn: the calmest way that still keeps the music in view. */
export const DEFAULT_FOLLOW_MODE: FollowMode = FOLLOW_MODES[0] as FollowMode;
