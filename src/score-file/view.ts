import type * as AlphaTab from "@coderline/alphatab";
import { FileView, type Plugin, type TFile, type WorkspaceLeaf } from "obsidian";
import { parseSmf } from "../midi-capture/smf-parse";
import { loadAlphaTab } from "./alphatab-loader";
import { midiToMusicXml } from "./midi-musicxml";
import { BASE_SCALE, renderScorePanel } from "./panel";
import { repairTies } from "./repair-ties";
import { hasMultiStaffTrack, splitStaves } from "./split-staves";

const SCORE_FILE_VIEW = "sheet-music-score-file";
const MIDI_EXTENSIONS = ["mid", "midi"];
const EXTENSIONS = ["musicxml", "mxl", "capx", ...MIDI_EXTENSIONS];
const SCROLL_HEADROOM = 48;

/** A MIDI file has no notation, so it is first written out as MusicXML on a sixteenth grid. */
function scoreBytes(file: TFile, data: ArrayBuffer): Uint8Array {
	const bytes = new Uint8Array(data);
	if (!MIDI_EXTENSIONS.includes(file.extension.toLowerCase())) return bytes;
	const xml = midiToMusicXml(parseSmf(bytes), file.basename);
	if (!xml) throw new Error("No notes in MIDI file.");
	return new TextEncoder().encode(xml);
}

/** Trial: opens MusicXML, Capella and MIDI files as an engraved score with playback, rendered by alphaTab. */
class ScoreFileView extends FileView {
	private api: AlphaTab.AlphaTabApi | null = null;

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
	}

	getViewType(): string {
		return SCORE_FILE_VIEW;
	}

	getDisplayText(): string {
		return this.file?.basename ?? "Score";
	}

	getIcon(): string {
		return "music";
	}

	async onLoadFile(file: TFile): Promise<void> {
		this.contentEl.addClass("sheet-music-score-view");
		const controls = this.contentEl.createDiv({ cls: "sheet-music-score-controls" });
		const status = controls.createSpan({ cls: "sheet-music-midi-status", text: "Loading…" });
		const panel = this.contentEl.createDiv({ cls: "sheet-music-score-panel" });
		panel.hide();
		// The score scrolls below the controls, so playback scrolling never moves a system under them.
		const scroller = this.contentEl.createDiv({ cls: "sheet-music-score-scroll" });
		const surface = scroller.createDiv({ cls: "sheet-music-score-surface" });

		try {
			const [{ lib, scriptUrl, fontUrl, soundFont }, data] = await Promise.all([
				loadAlphaTab(),
				this.app.vault.readBinary(file),
			]);
			if (this.file !== file) return;

			const color = getComputedStyle(this.contentEl).color;
			const api = new lib.AlphaTabApi(surface, {
				core: {
					scriptFile: scriptUrl,
					smuflFontSources: new Map([["woff2", fontUrl]]),
					// Layout on the main thread, so the score still shows where workers are not available.
					useWorkers: false,
				},
				display: {
					scale: BASE_SCALE,
					resources: {
						mainGlyphColor: color,
						secondaryGlyphColor: color,
						staffLineColor: color,
						barSeparatorColor: color,
						barNumberColor: color,
						scoreInfoColor: color,
					},
				},
				player: {
					playerMode: lib.PlayerMode.EnabledSynthesizer,
					outputMode: lib.PlayerOutputMode.WebAudioScriptProcessor,
					scrollElement: scroller,
					// Headroom for notes above the top staff when a system is scrolled into view.
					scrollOffsetY: -SCROLL_HEADROOM,
				},
			});
			this.api = api;
			api.error.on((error) => status.setText(error.message));

			api.loadSoundFont(soundFont, false);
			const bytes = scoreBytes(file, data);
			const loadScore = (): AlphaTab.model.Score => {
				const loaded = lib.importer.ScoreLoader.loadScoreFromBytes(bytes, api.settings);
				repairTies(loaded);
				return loaded;
			};
			const score = loadScore();
			// A second copy in which every staff is a track, used when only some staves are selected.
			let parts = score;
			if (hasMultiStaffTrack(score)) {
				parts = loadScore();
				splitStaves(lib, parts);
			}

			renderScorePanel(controls, panel, status, { api, lib, score, parts });
			api.renderScore(score, score.tracks.map((track) => track.index));
		} catch (err) {
			status.setText(err instanceof Error ? err.message : "Could not open the score.");
		}
	}

	async onUnloadFile(): Promise<void> {
		this.api?.destroy();
		this.api = null;
		this.contentEl.empty();
		await Promise.resolve();
	}
}

export function registerScoreFilePackage(plugin: Plugin): void {
	plugin.registerView(SCORE_FILE_VIEW, (leaf) => new ScoreFileView(leaf));
	try {
		plugin.registerExtensions(EXTENSIONS, SCORE_FILE_VIEW);
	} catch {
		// Another plugin already opens these files.
	}
}
