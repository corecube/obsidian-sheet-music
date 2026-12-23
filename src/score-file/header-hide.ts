// When the top bar gets out of the way while a score scrolls. Pure: no DOM, no Obsidian.

/** Scrolling this far in one direction hides or shows the bar; smaller wobbles change nothing. */
const TRAVEL = 24;
/** At the very top of the score the bar is always shown. */
const TOP_ZONE = 8;

export interface HeaderState {
	hidden: boolean;
	/** The scroll position the travel is measured from: the turning point of the current direction. */
	anchor: number;
}

export const HEADER_SHOWN: HeaderState = { hidden: false, anchor: 0 };

/** Scrolling down hides the bar, scrolling up or reaching the top brings it back, as in a note on a phone. */
export function headerAfterScroll(state: HeaderState, scrollTop: number): HeaderState {
	if (scrollTop <= TOP_ZONE) return { hidden: false, anchor: scrollTop };
	if (!state.hidden) {
		if (scrollTop - state.anchor > TRAVEL) return { hidden: true, anchor: scrollTop };
		return { hidden: false, anchor: Math.min(state.anchor, scrollTop) };
	}
	if (state.anchor - scrollTop > TRAVEL) return { hidden: false, anchor: scrollTop };
	return { hidden: true, anchor: Math.max(state.anchor, scrollTop) };
}
