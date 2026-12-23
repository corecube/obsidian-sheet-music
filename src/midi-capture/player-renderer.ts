import { renderAbc } from "abcjs";
import type { TuneObject } from "abcjs";
import type { MarkdownPostProcessorContext, Plugin, TFile } from "obsidian";
import { AbcPlaybackController, renderPlaybackControls } from "../abc";
import type SheetMusicPlugin from "../main";
import { clampNumber } from "../utils/clamp";
import { MidiPlayerEngine } from "./player-engine";
import { parseMidiBlock } from "./player-logic";
import { buildMidiAbc, scoreFromEvents, scoreFromSmf } from "./score-abc";
import { exportToMidiFile } from "./smf-export";
import { parseSmf } from "./smf-parse";

function renderMessage(el: HTMLElement, text: string): void {
	el.createEl("p", { text, cls: "sheet-music-midi-empty" });
}

function renderScore(container: HTMLElement, abc: string, plugin: SheetMusicPlugin): { scoreEl: HTMLElement; tune: TuneObject } | null {
	const abcSettings = plugin.settings.packages.abc;
	const scoreEl = container.createDiv({ cls: "sheet-music-midi-score" });
	let tune: TuneObject | undefined;
	try {
		[tune] = renderAbc(scoreEl, abc, {
			add_classes: true,
			responsive: "resize",
			scale: clampNumber(abcSettings.scale, 1, 0.5, 2),
			staffwidth: clampNumber(abcSettings.staffWidth, 740, 240, 2400),
			paddingtop: 0,
			paddingbottom: 0,
		});
	} catch {
		tune = undefined;
	}
	if (!tune) {
		scoreEl.remove();
		renderMessage(container, "Could not render score.");
		return null;
	}
	return { scoreEl, tune };
}

/** A `.mid` from the vault: the score with the abc package's play button and tempo slider. */
export async function renderMidiFile(
	plugin: SheetMusicPlugin,
	file: TFile,
	el: HTMLElement,
	owner: Pick<MarkdownPostProcessorContext, "addChild">,
): Promise<void> {
	let abc: string | null;
	try {
		abc = buildMidiAbc(scoreFromSmf(parseSmf(new Uint8Array(await plugin.app.vault.readBinary(file)))));
	} catch (err) {
		renderMessage(el, err instanceof Error ? err.message : "Could not read MIDI file.");
		return;
	}
	if (!abc) {
		renderMessage(el, "No notes in MIDI file.");
		return;
	}

	const container = el.createDiv({ cls: "sheet-music-midi-player" });
	const controls = renderPlaybackControls(container);
	const score = renderScore(container, abc, plugin);
	if (!score) {
		controls.controlsRow.remove();
		return;
	}
	owner.addChild(
		new AbcPlaybackController(
			container,
			score.scoreEl,
			score.tune,
			controls.playButton,
			controls.tempoInput,
			controls.tempoValue,
			plugin.settings.packages.abc.instrument,
		),
	);
}

function formatDuration(ms: number): string {
	const seconds = Math.floor(ms / 1000);
	const mins = Math.floor(seconds / 60);
	const secs = seconds % 60;
	return `${mins.toString()}:${secs.toString().padStart(2, "0")}`;
}

export function registerMidiPlayerRenderer(plugin: Plugin): void {
	const sheetMusicPlugin = plugin as SheetMusicPlugin;

	plugin.registerMarkdownCodeBlockProcessor("midi", async (source, el, ctx) => {
		const block = parseMidiBlock(source);
		if (block.kind === "file") {
			const file = plugin.app.metadataCache.getFirstLinkpathDest(block.path, ctx.sourcePath);
			if (file) await renderMidiFile(sheetMusicPlugin, file, el, ctx);
			else renderMessage(el, `MIDI file not found: ${block.path}`);
			return;
		}

		const events = block.events;
		if (events.length === 0) {
			renderMessage(el, "No MIDI events recorded.");
			return;
		}

		const totalMs = events.reduce((max, e) => Math.max(max, e.ms), 0);

		const container = el.createDiv({ cls: "sheet-music-midi-player" });
		const controls = container.createDiv({ cls: "sheet-music-midi-controls" });
		const playBtn = controls.createEl("button", { cls: "sheet-music-midi-btn" });
		playBtn.textContent = "▶";

		const timeDisplay = controls.createSpan({ cls: "sheet-music-midi-time" });
		timeDisplay.textContent = `0:00 / ${formatDuration(totalMs)}`;

		const exportBtn = controls.createEl("button", { cls: "sheet-music-midi-btn" });
		exportBtn.textContent = "↓";
		exportBtn.title = "Export as .mid";
		exportBtn.addEventListener("click", () => { exportToMidiFile(events); });

		const status = controls.createSpan({ cls: "sheet-music-midi-status" });
		status.textContent = "…";

		const abc = buildMidiAbc(scoreFromEvents(events));
		if (abc) renderScore(container, abc, sheetMusicPlugin);

		const engine = new MidiPlayerEngine();
		let playing = false;
		let ticker: number | null = null;
		let startWallMs = 0;

		const updateStatus = (outputName: string | null): void => {
			status.textContent = outputName ?? "built-in";
		};
		const initResult: { outputName: string | null } = await engine.init(updateStatus);
		updateStatus(initResult.outputName);

		function stopPlayback(): void {
			playing = false;
			if (ticker) {
				window.clearInterval(ticker);
				ticker = null;
			}
			playBtn.textContent = "▶";
			timeDisplay.textContent = `0:00 / ${formatDuration(totalMs)}`;
			engine.stop();
		}

		playBtn.addEventListener("click", () => {
			if (playing) {
				stopPlayback();
				return;
			}

			playing = true;
			playBtn.textContent = "■";
			startWallMs = performance.now();

			ticker = window.setInterval(() => {
				const elapsed = performance.now() - startWallMs;
				timeDisplay.textContent = `${formatDuration(elapsed)} / ${formatDuration(totalMs)}`;
			}, 250);

			engine.play(events, () => {
				if (ticker) {
					window.clearInterval(ticker);
					ticker = null;
				}
				playing = false;
				playBtn.textContent = "▶";
				timeDisplay.textContent = `${formatDuration(totalMs)} / ${formatDuration(totalMs)}`;
			});
		});
	});
}
