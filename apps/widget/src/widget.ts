// The entry point: esbuild bundles this file into widget.js (scripts/build.mjs).
import { boot } from "./loader";

// `currentScript` is only set while this script first runs, so read it now.
const script = document.currentScript instanceof HTMLScriptElement ? document.currentScript : null;
void boot(document, script, window.fetch.bind(window));
