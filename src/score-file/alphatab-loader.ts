import type * as AlphaTab from "@coderline/alphatab";
import alphaTabScript from "../../node_modules/@coderline/alphatab/dist/alphaTab.js";
import fontUrl from "../../node_modules/@coderline/alphatab/dist/font/Bravura.woff2";
import soundFont from "../../node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf3";

export type AlphaTabLib = typeof AlphaTab;

// The build embeds this import as the script's text (see esbuild.config.mjs); TypeScript sees the module's types.
const scriptText = alphaTabScript as unknown as string;

export interface LoadedAlphaTab {
	lib: AlphaTabLib;
	/** URL of the library script; alphaTab starts its synthesizer worker from it. */
	scriptUrl: string;
	fontUrl: string;
	soundFont: Uint8Array;
}

let loading: Promise<LoadedAlphaTab> | null = null;

/**
 * alphaTab is kept in main.js as text and only run when the first score file is opened.
 * The same text also runs inside the synthesizer worker, so it is shipped once instead of twice.
 */
export function loadAlphaTab(): Promise<LoadedAlphaTab> {
	loading ??= new Promise<LoadedAlphaTab>((resolve, reject) => {
		const scriptUrl = URL.createObjectURL(new Blob([scriptText], { type: "text/javascript" }));
		// Electron exposes `module` and `exports` to page scripts; hiding them makes the library attach to the window.
		const pageUrl = URL.createObjectURL(
			new Blob(["(function(exports,module,define){", scriptText, "\n}).call(globalThis);"], { type: "text/javascript" }),
		);
		const script = document.head.createEl("script");
		const finish = (): void => {
			script.remove();
			URL.revokeObjectURL(pageUrl);
		};
		script.onload = () => {
			finish();
			const lib = (window as unknown as { alphaTab?: AlphaTabLib }).alphaTab;
			if (lib) resolve({ lib, scriptUrl, fontUrl, soundFont });
			else reject(new Error("The score library did not load."));
		};
		script.onerror = () => {
			finish();
			reject(new Error("The score library could not be loaded."));
		};
		script.src = pageUrl;
	});
	return loading;
}
