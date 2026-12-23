import { iconButton, setSwitch } from "./controls";
import type { ScoreContext } from "./score-context";
import { INITIAL_DRAWN, VoiceSelection, planDraw } from "./track-selection-logic";

/**
 * One row per track or staff with two independent switches: shown in the score, and heard in playback.
 * Tapping the name selects that part alone for both; tapping it again brings everything back.
 */
export function renderTrackSelection(parent: HTMLElement, context: ScoreContext): void {
	const { api, score, parts, surface } = context;
	const list = parent.createDiv({ cls: "sheet-music-score-tracks" });
	// The first row acts on every part at once.
	const allRow = list.createDiv({ cls: "sheet-music-score-track sheet-music-score-track-all" });
	const showAllButton = iconButton(allRow, "eye", "Hide all");
	const hearAllButton = iconButton(allRow, "volume-2", "Mute all");
	const allButton = allRow.createEl("button", {
		cls: "sheet-music-score-track-name",
		text: "All",
		attr: { type: "button", "aria-label": "Show and hear all at full volume" },
	});

	const selection = new VoiceSelection(parts.tracks.length);
	const rows = parts.tracks.map((track) => {
		const name = track.name || `Track ${track.index + 1}`;
		const row = list.createDiv({ cls: "sheet-music-score-track" });
		return {
			track,
			name,
			showButton: iconButton(row, "eye", `Hide ${name}`),
			hearButton: iconButton(row, "volume-2", `Mute ${name}`),
			nameButton: row.createEl("button", {
				cls: "sheet-music-score-track-name",
				text: name,
				attr: { type: "button", "aria-label": `Only ${name}` },
			}),
			volumeInput: row.createEl("input", {
				cls: "sheet-music-score-volume",
				attr: { type: "range", min: "0", max: "100", step: "5", value: "100", "aria-label": `Volume of ${name}` },
			}),
		};
	});
	const tracksWhere = (match: Parameters<VoiceSelection["indexes"]>[0]) =>
		selection.indexes(match).flatMap((index) => rows[index]?.track ?? []);

	let drawn = INITIAL_DRAWN;
	const apply = (): void => {
		rows.forEach((row, index) => {
			const voice = selection.voices[index];
			if (!voice) return;
			setSwitch(row.showButton, voice.shown, voice.shown ? "eye" : "eye-off", `${voice.shown ? "Hide" : "Show"} ${row.name}`);
			setSwitch(row.hearButton, voice.heard, voice.heard ? "volume-2" : "volume-x", `${voice.heard ? "Mute" : "Unmute"} ${row.name}`);
			row.volumeInput.value = String(Math.round(voice.volume * 100));
		});
		const { allShown, allHeard } = selection;
		setSwitch(showAllButton, allShown, allShown ? "eye" : "eye-off", allShown ? "Hide all" : "Show all");
		setSwitch(hearAllButton, allHeard, allHeard ? "volume-2" : "volume-x", allHeard ? "Mute all" : "Unmute all");

		const plan = planDraw(drawn, selection);
		drawn = plan.drawn;
		const shown = drawn.split ? plan.voices.flatMap((index) => rows[index]?.track ?? []) : score.tracks;
		surface.toggleClass("is-blank", plan.blank);
		if (plan.action !== "none") context.beforeDraw?.(shown);
		if (plan.action === "score") api.renderScore(drawn.split ? parts : score, shown.map((track) => track.index));
		else if (plan.action === "tracks") api.renderTracks(shown);

		const heard = tracksWhere((voice) => voice.heard);
		const muted = tracksWhere((voice) => !voice.heard);
		if (heard.length > 0) api.changeTrackMute(heard, false);
		if (muted.length > 0) api.changeTrackMute(muted, true);
		rows.forEach((row, index) => api.changeTrackVolume([row.track], selection.voices[index]?.volume ?? 1));
	};

	// Hiding or muting everything first makes it quick to then pick the one or two parts to see or hear.
	showAllButton.addEventListener("click", () => {
		selection.toggleShowAll();
		apply();
	});
	hearAllButton.addEventListener("click", () => {
		selection.toggleHearAll();
		apply();
	});
	allButton.addEventListener("click", () => {
		selection.reset();
		apply();
	});

	rows.forEach((row, index) => {
		row.showButton.addEventListener("click", () => {
			selection.toggleShown(index);
			apply();
		});
		row.hearButton.addEventListener("click", () => {
			selection.toggleHeard(index);
			apply();
		});
		row.volumeInput.addEventListener("input", () => {
			selection.setVolume(index, Number(row.volumeInput.value) / 100);
			apply();
		});
		row.nameButton.addEventListener("click", () => {
			selection.solo(index);
			apply();
		});
	});
}
