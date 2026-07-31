/**
 * Embed puzzles.json into ../index.html so the game works as a single file.
 * Run from anywhere: node tools/embed.mjs
 */

import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bank = readFileSync(join(root, "puzzles.json"), "utf8");
let html = readFileSync(join(root, "index.html"), "utf8");

// Strip any previous embedded bank
html = html.replace(/\n\s*window\.__PUZZLES__ = [\s\S]*?;\n/, "\n");

const marker = "    let PUZZLE_BANK = null;";
if (!html.includes(marker)) {
  console.error("Could not find injection marker in index.html");
  process.exit(1);
}

html = html.replace(marker, `    window.__PUZZLES__ = ${bank};\n    let PUZZLE_BANK = null;`);
writeFileSync(join(root, "index.html"), html);
console.log("Embedded puzzles.json → index.html");
