import type * as AlphaTab from "@coderline/alphatab";
import { setIcon } from "obsidian";
import { barInput, renderBarRange } from "./bar-range";
import { parseBar } from "./bar-range-logic";
import { ChordLabels, type ChordStyle } from "./chord-labels";
import { choice, iconButton, numberStepper, toggleChip } from "./controls";
import { formatTime } from "./controls-logic";
import { DEFAULT_FOLLOW_MODE, FOLLOW_MODES, flowHeadroom } from "./follow-modes";
import type { ScoreContext } from "./score-context";
import type { NameStyle } from "./note-label";
import { NoteLines } from "./note-lines";
import { renderTrackSelection } from "./track-selection";
import { DisplayTransposer } from "./transpose-display";

const PLAYING = 1; // alphaTab's PlayerState.Playing
const TRANSPOSE_RANGE = 12;

/** Room kept above a system that is scrolled into view, for notes above the top staff. */
export const SCROLL_HEADROOM = 48;

/** alphaTab's own scale at which the viewer shows "100%"; its native size is too large for a note pane. */
export const BASE_SCALE = 0.75;

/** Adds a button to the view's top bar, left of the ones added before; returns its element. */
export type AddHeaderAction = (icon: string, title: string, onClick: () => void) => HTMLElement;

/**
 * Puts play and the options button into the view's top bar, next to Obsidian's own actions, and fills the
 * options panel: a short list of labelled groups that is closed by default. The score keeps the whole pane.
 */
export function renderScorePanel(addAction: AddHeaderAction, panel: HTMLElement, status: HTMLElement, context: ScoreContext): void {
	const { api, lib, score, parts, scroller } = context;

	status.setText("Preparing playback…");
	// Actions are prepended, so the one added last is the leftmost: [play] [options].
	const optionsButton = addAction("sliders-horizontal", "Playback and display options", () => {
		const open = !optionsButton.hasClass("is-active");
		optionsButton.toggleClass("is-active", open);
		optionsButton.setAttr("aria-expanded", String(open));
		panel.toggle(open);
	});
	optionsButton.setAttr("aria-expanded", "false");
	let ready = false;
	const playButton = addAction("play", "Play", () => {
		if (ready) api.playPause();
	});
	playButton.addClass("is-disabled");

	// A small icon names each line instead of a word, which leaves the width to the controls.
	const group = (label: string, icon: string): HTMLElement => {
		const row = panel.createDiv({ cls: "sheet-music-score-row" });
		const mark = row.createSpan({ cls: "sheet-music-score-row-label", attr: { "aria-label": label, role: "img" } });
		setIcon(mark, icon);
		// An icon this version of Obsidian does not have: the first letter stands in.
		if (!mark.firstChild) mark.setText(label.charAt(0));
		return row.createDiv({ cls: "sheet-music-score-row-items" });
	};
	const playback = group("Playback", "circle-play");
	const loop = group("Loop", "repeat");
	const follow = group("Follow playback", "chevrons-down");
	const display = group("Display", "zoom-in");

	// --- playback ---
	const stopButton = iconButton(playback, "skip-back", "Back to start");
	stopButton.disabled = true;
	stopButton.addEventListener("click", () => api.stop());
	const time = playback.createSpan({ cls: "sheet-music-midi-time", text: "0:00 / 0:00" });
	api.playerReady.on(() => {
		ready = true;
		stopButton.disabled = false;
		playButton.removeClass("is-disabled");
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
	let chordStyle: ChordStyle | null = null;
	let transposition = 0;
	const placeChords = (staff = api.tracks[0]?.staves[0]): void => {
		if (chordStyle && staff) chordLabels.show(staff, transposition, chordStyle);
		else chordLabels.clear();
	};
	context.beforeDraw = (tracks) => placeChords(tracks[0]?.staves[0]);

	// Note names and beat counts under the notes of every staff.
	const noteLines = new NoteLines(parts === score ? [score] : [score, parts]);
	let nameStyle: NameStyle | null = null;
	let countsOn = false;
	const writeNoteLines = (): void => noteLines.apply({ names: nameStyle, counts: countsOn, semitones: transposition });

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
			writeNoteLines();
			api.render();
		},
	);

	// --- loop ---
	const loopChip = toggleChip(loop, "On", (on) => (api.isLooping = on));
	loopChip.setAttr("aria-label", "Loop");
	renderBarRange(loop, loopChip, context);

	// --- follow ---
	let followMode = DEFAULT_FOLLOW_MODE;
	const applyHeadroom = (): void => {
		let headroom = SCROLL_HEADROOM;
		if (followMode.id === "flow") {
			const lines = api.boundsLookup?.staffSystems ?? [];
			const tallest = lines.reduce((max, line) => Math.max(max, line.realBounds.h), 0);
			headroom = flowHeadroom(SCROLL_HEADROOM, tallest, scroller.clientHeight);
		}
		api.settings.player.scrollOffsetY = -headroom;
	};
	// Line heights change with zoom, layout and the shown voices.
	api.postRenderFinished.on(applyHeadroom);
	choice(
		follow,
		"Follow playback",
		FOLLOW_MODES.map((mode) => ({ value: mode, text: mode.label })),
		DEFAULT_FOLLOW_MODE,
		(mode) => {
			const player = api.settings.player;
			player.scrollMode = mode.scrollMode as AlphaTab.ScrollMode;
			player.nativeBrowserSmoothScroll = mode.nativeBrowserSmoothScroll;
			player.scrollSpeed = mode.scrollSpeed;
			followMode = mode;
			applyHeadroom();
			api.updateSettings();
		},
	);

	// Typing a bar number brings that bar to the top and continues playback from it, whatever the follow mode.
	const goTo = follow.createDiv({ cls: "sheet-music-score-range" });
	goTo.createSpan({ text: "Go to" });
	const goToInput = barInput(goTo, "bar", "Go to bar", score.masterBars.length);
	goToInput.addEventListener("change", () => {
		const bar = parseBar(goToInput.value, score.masterBars.length);
		// Emptied, so that typing the same bar again counts as a change.
		goToInput.value = "";
		if (bar === null) return;
		const bounds = api.boundsLookup?.findMasterBarByIndex(bar - 1)?.realBounds;
		if (bounds) {
			const horizontal = api.settings.display.layoutMode === lib.LayoutMode.Horizontal;
			scroller.scrollTo({ top: horizontal ? 0 : Math.max(0, bounds.y - SCROLL_HEADROOM), left: horizontal ? bounds.x : 0 });
		}
		const start = score.masterBars[bar - 1]?.start;
		if (ready && start !== undefined) api.tickPosition = start;
	});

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

	// --- notes ---
	const notes = group("Note names and counts", "music");
	choice<NameStyle | null>(
		notes,
		"Note names",
		[
			{ value: null, text: "Off" },
			{ value: "letters", text: "C D E" },
			{ value: "numbers", text: "1 2 3" },
		],
		null,
		(style) => {
			nameStyle = style;
			writeNoteLines();
			api.render();
		},
	);
	toggleChip(notes, "Counts", (on) => {
		countsOn = on;
		writeNoteLines();
		api.render();
	});

	// --- chords ---
	choice<ChordStyle | null>(
		group("Chord symbols", "layers"),
		"Chord symbols",
		[
			{ value: null, text: "Off" },
			{ value: "letters", text: "C Am G" },
			{ value: "numbers", text: "1 6m 5" },
		],
		null,
		(style) => {
			chordStyle = style;
			placeChords();
			api.render();
		},
	);

	if (parts.tracks.length > 1) renderTrackSelection(group("Voices", "users"), context);
}
