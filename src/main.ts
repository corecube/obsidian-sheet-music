import { Plugin } from "obsidian";
import { registerAbcPackage } from "./abc";
import { registerAutoscrollFeature } from "./autoscroll";
import { registerChordsPackage } from "./chords";
import { registerMidiCapturePackage } from "./midi-capture";
import { registerScoreFilePackage } from "./score-file";
import { registerPianoMonitorPackage } from "./piano-monitor";
import { registerProgressionPackage } from "./progression";
import { registerStrummingPackage } from "./strumming";
import { registerSongImportPackage } from "./song-import";
import {
	DEFAULT_SETTINGS,
	SheetMusicSettingTab,
	SheetMusicSettings,
} from "./settings";

export default class SheetMusicPlugin extends Plugin {
	settings!: SheetMusicSettings;

	async onload() {
		await this.loadSettings();
		this.addSettingTab(new SheetMusicSettingTab(this.app, this));

		if (this.settings.packages.progression.enabled) {
			registerProgressionPackage(this);
		}

		if (this.settings.packages.strumming.enabled) {
			registerStrummingPackage(this);
		}

		if (this.settings.packages.abc.enabled) {
			registerAbcPackage(this);
		}

		if (this.settings.packages.chords.enabled) {
			registerChordsPackage(this);
		}

		if (this.settings.packages.songImport.enabled) {
			registerSongImportPackage(this);
		}

		if (this.settings.packages.midiCapture.enabled) {
			registerMidiCapturePackage(this);
		}

		registerScoreFilePackage(this);

		if (this.settings.packages.pianoMonitor.enabled) {
			registerPianoMonitorPackage(this);
		}

		registerAutoscrollFeature(this);
	}

	async loadSettings() {
		const stored =
			(await this.loadData()) as Partial<SheetMusicSettings> | null;

		this.settings = {
			packages: {
				progression: {
					...DEFAULT_SETTINGS.packages.progression,
					...stored?.packages?.progression,
				},
				strumming: {
					...DEFAULT_SETTINGS.packages.strumming,
					...stored?.packages?.strumming,
				},
				abc: {
					...DEFAULT_SETTINGS.packages.abc,
					...stored?.packages?.abc,
				},
				chords: {
					...DEFAULT_SETTINGS.packages.chords,
					...stored?.packages?.chords,
				},
				midiCapture: {
					...DEFAULT_SETTINGS.packages.midiCapture,
					...stored?.packages?.midiCapture,
				},
				pianoMonitor: {
					...DEFAULT_SETTINGS.packages.pianoMonitor,
					...stored?.packages?.pianoMonitor,
				},
				songImport: {
					...DEFAULT_SETTINGS.packages.songImport,
					...stored?.packages?.songImport,
				},
			},
		};
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
