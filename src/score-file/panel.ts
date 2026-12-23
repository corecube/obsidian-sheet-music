import { setIcon } from "obsidian";
import { renderBarRange } from "./bar-range";
import { ChordLabels } from "./chord-labels";
import { choice, iconButton, numberStepper, toggleChip } from "./controls";
import { formatTime } from "./controls-logic";
import type { ScoreContext } from "./score-context";
import { renderTrackSelection } from "./track-selection";
import { DisplayTransposer } from "./transpose-display";

const PLAYING = 1; // alphaTab's PlayerState.Playing
const TRANSPOSE_RANGE = 12;

/** alphaTab's own scale at which the viewer shows "100%"; its native size is too large for a note pane. */
export const BASE_SCALE = 0.75;

/**
 * Fills the bar above the score (play, time, status, options button) and the options panel,
 * a short list of labelled groups that is closed by default to leave the space to the score.
 */
export function renderScorePanel(controls: HTMLElement, panel: HTMLElement, status: HTMLElement, context: ScoreContext): void {
	const { api, lib, score, parts } = context;

	const playButton = iconButton(controls, "play", "Play");
	const time = controls.createSpan({ cls: "sheet-music-midi-time", text: "0:00 / 0:00" });
	controls.append(status);
	status.setText("Preparing playback…");
	const optionsButton = iconButton(controls, "sliders-horizontal", "Playback and display options");
	optionsButton.addClass("sheet-music-score-options");
	optionsButton.setAttr("aria-expanded", "false");
	optionsButton.addEventListener("click", () => {
		const open = !optionsButton.hasClass("is-active");
		optionsButton.toggleClass("is-active", open);
		optionsButton.setAttr("aria-expanded", String(open));
		panel.toggle(open);
	});

	const group = (label: string): HTMLElement => {
		const row = panel.createDiv({ cls: "sheet-music-score-row" });
		row.createSpan({ cls: "sheet-music-score-row-label", text: label });
		return row.createDiv({ cls: "sheet-music-score-row-items" });
	};
	const playback = group("Playback");
	const loop = group("Loop");
	const display = group("Display");

	// --- playback ---
	const stopButton = iconButton(playback, "skip-back", "Back to start");
	stopButton.disabled = true;
	playButton.disabled = true;
	stopButton.addEventListener("click", () => api.stop());
	playButton.addEventListener("click", () => api.playPause());
	api.playerReady.on(() => {
		stopButton.disabled = false;
		playButton.disabled = false;
		status.setText("");
	});
	api.playerStateChanged.on((args) => {
		const playing = (args.state as number) === PLAYING;
		setIcon(playButton, playing ? "pause" : "play");
		playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
	});
	let shownSecond = -1;
	api.playerPositionChanged.on((args) => {
		const second = Math.floor(args.currentTime / 1000);
		if (second === shownSecond) return;
		shownSecond = second;
		time.setText(`${formatTime(args.currentTime)} / ${formatTime(args.endTime)}`);
	});

	toggleChip(playback, "Count-in", (on) => (api.countInVolume = on ? 1 : 0));
	toggleChip(playback, "Metronome", (on) => (api.metronomeVolume = on ? 1 : 0));
	numberStepper(playback, "Playback speed", { min: 10, max: 300, step: 5, initial: 100, suffix: "%" }, (speed) => {
		api.playbackSpeed = speed / 100;
	});

	// Chord symbols sit above the top staff that is drawn, and follow the voice selection and the transposition.
	const chordLabels = new ChordLabels(lib, score);
	let chordsOn = false;
	let transposition = 0;
	const placeChords = (staff = api.tracks[0]?.staves[0]): void => {
		if (chordsOn && staff) chordLabels.show(staff, transposition);
		else chordLabels.clear();
	};
	context.beforeDraw = (tracks) => placeChords(tracks[0]?.staves[0]);

	// Sound and notes move together: playback by channel, the score by display offset and key signature.
	const transposer = new DisplayTransposer(parts === score ? [score] : [score, parts]);
	numberStepper(
		playback,
		"Transpose",
		{ min: -TRANSPOSE_RANGE, max: TRANSPOSE_RANGE, step: 1, initial: 0, prefix: "Key" },
		(semitones) => {
			api.changeTrackTranspositionPitch(
				parts.tracks.filter((track) => !track.isPercussion),
				semitones,
			);
			transposer.apply(semitones);
			transposition = semitones;
			placeChords();
			api.render();
		},
	);

	// --- loop ---
	const loopChip = toggleChip(loop, "On", (on) => (api.isLooping = on));
	loopChip.setAttr("aria-label", "Loop");
	renderBarRange(loop, loopChip, context);

	// --- display ---
	const relayout = (): void => {
		api.updateSettings();
		api.render();
	};
	numberStepper(display, "Zoom", { min: 25, max: 300, step: 10, initial: 100, suffix: "%" }, (zoom) => {
		api.settings.display.scale = (zoom / 100) * BASE_SCALE;
		relayout();
	});
	choice(
		display,
		"Layout",
		[
			{ value: lib.LayoutMode.Page, text: "Page" },
			{ value: lib.LayoutMode.Horizontal, text: "Horizontal" },
		],
		lib.LayoutMode.Page,
		(layout) => {
			api.settings.display.layoutMode = layout;
			relayout();
		},
	);

	toggleChip(display, "Chords", (on) => {
		chordsOn = on;
		placeChords();
		api.render();
	});

	if (parts.tracks.length > 1) renderTrackSelection(group("Voices"), context);
}
