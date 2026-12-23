import type * as AlphaTab from "@coderline/alphatab";
import { FileView, Platform, type Plugin, type TFile, type WorkspaceLeaf } from "obsidian";
import { parseSmf } from "../midi-capture/smf-parse";
import { loadAlphaTab } from "./alphatab-loader";
import { DEFAULT_FOLLOW_MODE } from "./follow-modes";
import { HEADER_SHOWN, headerAfterScroll } from "./header-hide";
import { midiToMusicXml } from "./midi-musicxml";
import { BASE_SCALE, SCROLL_HEADROOM, renderScorePanel } from "./panel";
import { repairTies } from "./repair-ties";
import { hasMultiStaffTrack, splitStaves } from "./split-staves";

const SCORE_FILE_VIEW = "sheet-music-score-file";
const HEADER_HIDDEN_CLASS = "sheet-music-score-header-hidden";
/** Space around the score inside its area: left and right, then top and bottom. */
const SCORE_PADDING = [8, 12];
const MIDI_EXTENSIONS = ["mid", "midi"];
const EXTENSIONS = ["musicxml", "mxl", "capx", ...MIDI_EXTENSIONS];

/** A MIDI file has no notation, so it is first written out as MusicXML on a sixteenth grid. */
function scoreBytes(file: TFile, data: ArrayBuffer): Uint8Array {
	const bytes = new Uint8Array(data);
	if (!MIDI_EXTENSIONS.includes(file.extension.toLowerCase())) return bytes;
	const xml = midiToMusicXml(parseSmf(bytes), file.basename);
	if (!xml) throw new Error("No notes in MIDI file.");
	return new TextEncoder().encode(xml);
}

/** The score parts that take the theme's text colour. */
const THEMED_RESOURCES = [
	"mainGlyphColor",
	"secondaryGlyphColor",
	"staffLineColor",
	"barSeparatorColor",
	"barNumberColor",
	"scoreInfoColor",
] as const;

/**
 * The text colour of an element as `rgba(…)`. The computed style can come in notations alphaTab does not
 * read (`color(srgb …)`, `oklch(…)`), so it is painted onto a pixel and read back.
 */
function textColor(el: HTMLElement): string {
	const context = createEl("canvas", { attr: { width: "1", height: "1" } }).getContext("2d");
	if (!context) return "#000000";
	context.fillStyle = getComputedStyle(el).color;
	context.fillRect(0, 0, 1, 1);
	const [r = 0, g = 0, b = 0, a = 255] = context.getImageData(0, 0, 1, 1).data;
	return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
}

/** Trial: opens MusicXML, Capella and MIDI files as an engraved score with playback, rendered by alphaTab. */
class ScoreFileView extends FileView {
	private api: AlphaTab.AlphaTabApi | null = null;
	/** Buttons this file added to the top bar; they go when the file is closed. */
	private headerActions: HTMLElement[] = [];
	private lib: typeof AlphaTab | null = null;
	private drawnColor = "";

	async onOpen(): Promise<void> {
		await super.onOpen();
		// Switching between light and dark, or changing the theme, redraws the score in the new text colour.
		this.registerEvent(this.app.workspace.on("css-change", () => this.followTheme()));
	}

	private followTheme(): void {
		const { api, lib } = this;
		if (!api || !lib) return;
		const color = textColor(this.contentEl);
		if (color === this.drawnColor) return;
		this.drawnColor = color;
		const resources = api.settings.display.resources;
		for (const name of THEMED_RESOURCES) {
			const parsed = lib.model.Color.fromJson(color);
			if (parsed) resources[name] = parsed;
		}
		api.updateSettings();
		api.render();
	}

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
		// Loading and error messages; takes no space while empty.
		const status = this.contentEl.createDiv({ cls: "sheet-music-score-status", text: "Loading…" });
		const panel = this.contentEl.createDiv({ cls: "sheet-music-score-panel" });
		panel.hide();
		// The score scrolls below the panel, so playback scrolling never moves a system under it.
		const scroller = this.contentEl.createDiv({ cls: "sheet-music-score-scroll" });
		const surface = scroller.createDiv({ cls: "sheet-music-score-surface" });

		// On a phone the top and bottom bars leave while the score scrolls down, by hand or with playback, and
		// return on the way up. Obsidian does this for notes by itself; a view with its own scroll area has to
		// report its scrolling to the same handler, which also honours the user's setting for it.
		if (Platform.isMobile) {
			const navbar = (this.app as unknown as { mobileNavbar?: { onScroll?: (el: HTMLElement, top: number) => void } }).mobileNavbar;
			let header = HEADER_SHOWN;
			scroller.addEventListener(
				"scroll",
				() => {
					if (typeof navbar?.onScroll === "function") {
						navbar.onScroll(scroller, scroller.scrollTop);
						return;
					}
					// An Obsidian version without that handler: at least the top bar is hidden by the viewer itself.
					header = headerAfterScroll(header, scroller.scrollTop);
					this.containerEl.toggleClass(HEADER_HIDDEN_CLASS, header.hidden);
				},
				{ passive: true },
			);
		}

		try {
			const [{ lib, scriptUrl, fontUrl, soundFont }, data] = await Promise.all([
				loadAlphaTab(),
				this.app.vault.readBinary(file),
			]);
			if (this.file !== file) return;

			const color = textColor(this.contentEl);
			this.drawnColor = color;
			this.lib = lib;
			const api = new lib.AlphaTabApi(surface, {
				core: {
					scriptFile: scriptUrl,
					smuflFontSources: new Map([["woff2", fontUrl]]),
					// Layout on the main thread, so the score still shows where workers are not available.
					useWorkers: false,
				},
				display: {
					scale: BASE_SCALE,
					// alphaTab keeps 35 px free on every side by default; the tab is the frame here, so the width goes to the music.
					padding: SCORE_PADDING,
					resources: Object.fromEntries(THEMED_RESOURCES.map((name) => [name, color])),
				},
				player: {
					playerMode: lib.PlayerMode.EnabledSynthesizer,
					outputMode: lib.PlayerOutputMode.WebAudioScriptProcessor,
					scrollElement: scroller,
					// Headroom for notes above the top staff when a system is scrolled into view.
					scrollOffsetY: -SCROLL_HEADROOM,
					scrollMode: DEFAULT_FOLLOW_MODE.scrollMode,
					nativeBrowserSmoothScroll: DEFAULT_FOLLOW_MODE.nativeBrowserSmoothScroll,
					scrollSpeed: DEFAULT_FOLLOW_MODE.scrollSpeed,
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

			const addAction = (icon: string, title: string, onClick: () => void): HTMLElement => {
				const action = this.addAction(icon, title, onClick);
				this.headerActions.push(action);
				return action;
			};
			renderScorePanel(addAction, panel, status, { api, lib, score, parts, surface, scroller });
			api.renderScore(score, score.tracks.map((track) => track.index));
		} catch (err) {
			status.setText(err instanceof Error ? err.message : "Could not open the score.");
		}
	}

	async onUnloadFile(): Promise<void> {
		this.api?.destroy();
		this.api = null;
		this.containerEl.removeClass(HEADER_HIDDEN_CLASS);
		for (const action of this.headerActions) action.remove();
		this.headerActions = [];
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
