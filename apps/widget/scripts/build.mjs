// Builds widget.js and copies it to apps/web/public, so the web app serves it at /widget.js.
// That copy is gitignored: every build makes it fresh.
import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outfile = resolve(here, "../dist/widget.js");
const served = resolve(here, "../../web/public/widget.js");

await build({
  entryPoints: [resolve(here, "../src/widget.ts")],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2020",
  outfile,
  // The served copy sits inside apps/web, where ESLint would lint minified code.
  banner: { js: "/* eslint-disable */" },
  logLevel: "warning",
});

mkdirSync(dirname(served), { recursive: true });
copyFileSync(outfile, served);
