/**
 * Import public hard classic 9×9 sudokus into puzzles.json.
 *
 * Source: MagicTour Top 1465 (hard-sudoku benchmark)
 *   https://magictour.free.fr/sudoku.htm
 * Local copy: data/top1465.txt
 *
 * Personal / non-commercial use.
 *
 * Usage: node tools/import-public.mjs
 */

import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const ALL = 0x1ff;
const bit = (d) => 1 << (d - 1);
const popcount = (m) => {
  let n = 0;
  while (m) {
    m &= m - 1;
    n++;
  }
  return n;
};

function solveClassic(givens81) {
  const grid = Array(81).fill(0);
  const row = Array(9).fill(0);
  const col = Array(9).fill(0);
  const box = Array(9).fill(0);
  const boxId = (r, c) => Math.floor(r / 3) * 3 + Math.floor(c / 3);

  function place(i, d) {
    const r = Math.floor(i / 9);
    const c = i % 9;
    grid[i] = d;
    const b = bit(d);
    row[r] |= b;
    col[c] |= b;
    box[boxId(r, c)] |= b;
  }
  function unplace(i, d) {
    const r = Math.floor(i / 9);
    const c = i % 9;
    grid[i] = 0;
    const b = bit(d);
    row[r] &= ~b;
    col[c] &= ~b;
    box[boxId(r, c)] &= ~b;
  }
  function maskAt(i) {
    if (grid[i]) return 0;
    const r = Math.floor(i / 9);
    const c = i % 9;
    return ALL & ~row[r] & ~col[c] & ~box[boxId(r, c)];
  }

  for (let i = 0; i < 81; i++) {
    const ch = givens81[i];
    if (ch && ch !== "." && ch !== "0") place(i, +ch);
  }

  let count = 0;
  const first = Array(81).fill(0);

  function dfs() {
    if (count >= 2) return;
    let best = -1;
    let bestMask = 0;
    let bestPc = 99;
    for (let i = 0; i < 81; i++) {
      if (grid[i]) continue;
      const m = maskAt(i);
      const pc = popcount(m);
      if (pc === 0) return;
      if (pc < bestPc) {
        bestPc = pc;
        best = i;
        bestMask = m;
        if (pc === 1) break;
      }
    }
    if (best < 0) {
      count++;
      if (count === 1) for (let i = 0; i < 81; i++) first[i] = grid[i];
      return;
    }
    for (let d = 1; d <= 9; d++) {
      if (!(bestMask & bit(d))) continue;
      place(best, d);
      dfs();
      unplace(best, d);
      if (count >= 2) return;
    }
  }

  dfs();
  return count === 1 ? first.join("") : null;
}

function clueCount(s) {
  let n = 0;
  for (const ch of s) if (ch !== "." && ch !== "0") n++;
  return n;
}

function normalize(line) {
  const s = line.trim().replace(/0/g, ".");
  if (s.length !== 81) return null;
  if (![...s].every((c) => (c >= "1" && c <= "9") || c === ".")) return null;
  return s;
}

const listPath = join(root, "data", "top1465.txt");
const lines = readFileSync(listPath, "utf8")
  .split(/\r?\n/)
  .map(normalize)
  .filter(Boolean);

console.log(`Loaded ${lines.length} puzzles from data/top1465.txt`);

// Ordered hardest → easier. Prefer fewer clues; skip dense outliers.
const bands = {
  5: { from: 0, to: 80, maxClues: 20, want: 6 },
  4: { from: 80, to: 400, maxClues: 21, want: 6 },
  3: { from: 400, to: 1200, maxClues: 24, want: 6 },
};

const imported = { 3: [], 4: [], 5: [] };
const used = new Set();

for (const [stars, band] of Object.entries(bands)) {
  const st = +stars;
  for (let idx = band.from; idx < band.to && imported[st].length < band.want; idx++) {
    const givens = lines[idx];
    if (!givens || used.has(givens)) continue;
    const clues = clueCount(givens);
    if (clues > band.maxClues) continue;

    process.stdout.write(`  ★${st} #${idx} (${clues} clues)... `);
    const solution = solveClassic(givens);
    if (!solution) {
      console.log("skip");
      continue;
    }

    used.add(givens);
    const num = imported[st].length + 1;
    const label = st === 5 ? "Expert" : st === 4 ? "Hard" : "Challenging";
    imported[st].push({
      id: `classic-9-${st}-pub${num}`,
      variant: "classic",
      size: 9,
      stars: st,
      title: `Classic 9×9 ${label} #${num}`,
      givens,
      solution,
      source: "MagicTour Top1465",
      sourceIndex: idx,
      clues,
    });
    console.log("ok");
  }
  console.log(`  → ${imported[st].length} puzzles for ★${st}`);
}

const bankPath = join(root, "puzzles.json");
const bank = JSON.parse(readFileSync(bankPath, "utf8"));
const classic9 = bank.classic?.[9] || bank.classic?.["9"] || {};

bank.classic = bank.classic || {};
bank.classic[9] = {
  1: classic9[1] || classic9["1"] || [],
  2: classic9[2] || classic9["2"] || [],
  3: imported[3],
  4: imported[4],
  5: imported[5],
};

writeFileSync(bankPath, JSON.stringify(bank, null, 0));
console.log("\nUpdated puzzles.json — run: node tools/embed.mjs");
