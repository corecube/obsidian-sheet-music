import { barRangeFromTicks, parseBarRange, type BarRange } from "./bar-range-logic";
import type { ScoreContext } from "./score-context";

export function barInput(parent: HTMLElement, placeholder: string, label: string, barCount: number): HTMLInputElement {
	return parent.createEl("input", {
		cls: "sheet-music-score-bar",
		attr: { type: "number", inputmode: "numeric", min: "1", max: String(barCount), placeholder, "aria-label": label },
	});
}

/**
 * Limits playback to a range of bars, which the Loop chip then repeats. The range can be typed as bar numbers
 * or dragged on the score with the mouse; both stay in step. Empty fields mean the whole piece.
 */
export function renderBarRange(parent: HTMLElement, loopChip: HTMLButtonElement, { api, score }: ScoreContext): void {
	const barCount = score.masterBars.length;
	const barStarts = score.masterBars.map((bar) => bar.start);
	const wrap = parent.createDiv({ cls: "sheet-music-score-range" });
	const fromInput = barInput(wrap, "bar", "Play from bar", barCount);
	wrap.createSpan({ text: "–" });
	const toInput = barInput(wrap, "bar", "Play to bar", barCount);

	let range: BarRange | null = null;
	const highlight = (): void => {
		if (!range) return;
		// The range is marked on whatever is drawn right now, so it is set again after each redraw.
		const staff = api.tracks[0]?.staves[0];
		const first = staff?.bars[range.from - 1]?.voices[0]?.beats[0];
		const lastVoice = staff?.bars[range.to - 1]?.voices[0];
		const last = lastVoice?.beats[lastVoice.beats.length - 1];
		if (!first || !last) return;
		api.highlightPlaybackRange(first, last);
		api.applyPlaybackRangeFromHighlight();
	};

	const onInput = (): void => {
		range = parseBarRange(fromInput.value, toInput.value, barCount);
		if (!range) {
			api.clearPlaybackRangeHighlight();
			api.playbackRange = null;
			return;
		}
		highlight();
		if (!loopChip.hasClass("is-active")) loopChip.click();
	};
	fromInput.addEventListener("change", onInput);
	toInput.addEventListener("change", onInput);
	api.postRenderFinished.on(highlight);

	// A range dragged on the score shows up as bar numbers.
	api.playbackRangeChanged.on((args) => {
		const selected = args.playbackRange;
		if (!selected) return;
		range = barRangeFromTicks(barStarts, selected.startTick, selected.endTick);
		fromInput.value = String(range.from);
		toInput.value = String(range.to);
	});
}
