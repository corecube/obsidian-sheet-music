// Files that esbuild embeds into main.js (see esbuild.config.mjs).
declare module "*.woff2" {
	const dataUrl: string;
	export default dataUrl;
}
declare module "*.sf3" {
	const bytes: Uint8Array;
	export default bytes;
}
