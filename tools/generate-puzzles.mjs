/**
 * Generate Classic / Thermo / Killer puzzle bank → ../puzzles.json
 * Sizes: 6×6 (1–6, 2×3 boxes) and 9×9 (1–9, 3×3 boxes)
 *
 * Usage: node tools/generate-puzzles.mjs
 */

import { writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function popcount(m) {
  let n = 0;
  while (m) {
    m &= m - 1;
    n++;
  }
  return n;
}

function shuffle(a) {
  const x = a.slice();
  for (let i = x.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}

function randInt(a, b) {
  return a + ((Math.random() * (b - a + 1)) | 0);
}

function bit(d) {
  return 1 << (d - 1);
}

const SIZES = {
  6: { n: 6, boxR: 2, boxC: 3, maxDigit: 6, allMask: 0x3f, cells: 36 },
  9: { n: 9, boxR: 3, boxC: 3, maxDigit: 9, allMask: 0x1ff, cells: 81 },
};

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function makeEngine(cfg) {
  const { n, boxR, boxC, maxDigit, allMask, cells } = cfg;
  const idx = (r, c) => r * n + c;
  const rc = (i) => [Math.floor(i / n), i % n];
  const boxId = (r, c) => Math.floor(r / boxR) * (n / boxC) + Math.floor(c / boxC);
  const numBoxes = (n / boxR) * (n / boxC);

  function digitsFromMask(m) {
    const out = [];
    for (let d = 1; d <= maxDigit; d++) if (m & bit(d)) out.push(d);
    return out;
  }

  function neighbors(pos) {
    const [r, c] = rc(pos);
    const out = [];
    for (const [dr, dc] of DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < n && nc >= 0 && nc < n) out.push(idx(nr, nc));
    }
    return out;
  }

  function thermoBounds(thermos) {
    const minB = Array(cells).fill(1);
    const maxB = Array(cells).fill(maxDigit);
    for (const t of thermos || []) {
      const L = t.length;
      for (let i = 0; i < L; i++) {
        minB[t[i]] = Math.max(minB[t[i]], 1 + i);
        maxB[t[i]] = Math.min(maxB[t[i]], maxDigit - (L - 1 - i));
      }
    }
    return { minB, maxB };
  }

  /**
   * constraints: { thermos?: number[][], cages?: { cells: number[], sum: number }[] }
   */
  class Solver {
    constructor(constraints = {}) {
      this.thermos = constraints.thermos || [];
      this.cages = constraints.cages || [];
      this.grid = Array(cells).fill(0);
      this.row = Array(n).fill(0);
      this.col = Array(n).fill(0);
      this.box = Array(numBoxes).fill(0);
      const bounds = thermoBounds(this.thermos);
      this.minB = bounds.minB;
      this.maxB = bounds.maxB;
      this.cellThermos = Array.from({ length: cells }, () => []);
      this.thermos.forEach((t, ti) =>
        t.forEach((c, pi) => this.cellThermos[c].push({ ti, pi }))
      );
      this.cellCages = Array(cells).fill(-1);
      this.cages.forEach((cg, ci) => cg.cells.forEach((c) => (this.cellCages[c] = ci)));
    }

    reset() {
      this.grid.fill(0);
      this.row.fill(0);
      this.col.fill(0);
      this.box.fill(0);
    }

    maskAt(pos) {
      if (this.grid[pos]) return 0;
      const [r, c] = rc(pos);
      let m = allMask & ~this.row[r] & ~this.col[c] & ~this.box[boxId(r, c)];

      for (let d = 1; d <= maxDigit; d++) {
        if (d < this.minB[pos] || d > this.maxB[pos]) m &= ~bit(d);
      }

      for (const { ti, pi } of this.cellThermos[pos]) {
        const t = this.thermos[ti];
        for (let j = 0; j < pi; j++) {
          const v = this.grid[t[j]];
          if (v) {
            const need = v + (pi - j);
            for (let d = 1; d < need; d++) m &= ~bit(d);
          }
        }
        for (let j = pi + 1; j < t.length; j++) {
          const v = this.grid[t[j]];
          if (v) {
            const needMax = v - (j - pi);
            for (let d = needMax + 1; d <= maxDigit; d++) m &= ~bit(d);
          }
        }
      }

      // Killer cages: no repeat in cage; sum feasibility
      const ci = this.cellCages[pos];
      if (ci >= 0) {
        const cg = this.cages[ci];
        let filledSum = 0;
        let empty = 0;
        const usedInCage = new Set();
        for (const cell of cg.cells) {
          const v = this.grid[cell];
          if (v) {
            filledSum += v;
            usedInCage.add(v);
          } else if (cell !== pos) empty++;
          else empty++; // include self as empty
        }
        // self is empty, so empty count includes pos
        // recount properly:
        filledSum = 0;
        empty = 0;
        usedInCage.clear();
        for (const cell of cg.cells) {
          const v = this.grid[cell];
          if (v) {
            filledSum += v;
            usedInCage.add(v);
          } else empty++;
        }

        for (const d of usedInCage) m &= ~bit(d);

        const remainSlots = empty; // including pos
        const remainSum = cg.sum - filledSum;
        if (remainSum < 0) return 0;

        // min sum if place d: d + sum of smallest distinct remaining digits
        // max sum if place d: d + sum of largest...
        for (let d = 1; d <= maxDigit; d++) {
          if (!(m & bit(d))) continue;
          if (remainSlots === 1) {
            if (d !== remainSum) m &= ~bit(d);
            continue;
          }
          // other empty cells: remainSlots - 1, digits != d and not usedInCage
          const others = [];
          for (let x = 1; x <= maxDigit; x++) {
            if (x !== d && !usedInCage.has(x)) others.push(x);
          }
          if (others.length < remainSlots - 1) {
            m &= ~bit(d);
            continue;
          }
          let minRest = 0;
          let maxRest = 0;
          for (let i = 0; i < remainSlots - 1; i++) {
            minRest += others[i];
            maxRest += others[others.length - 1 - i];
          }
          if (d + minRest > remainSum || d + maxRest < remainSum) m &= ~bit(d);
        }
      }

      return m;
    }

    place(pos, d) {
      const [r, c] = rc(pos);
      this.grid[pos] = d;
      const b = bit(d);
      this.row[r] |= b;
      this.col[c] |= b;
      this.box[boxId(r, c)] |= b;
    }

    unplace(pos, d) {
      const [r, c] = rc(pos);
      this.grid[pos] = 0;
      const b = bit(d);
      this.row[r] &= ~b;
      this.col[c] &= ~b;
      this.box[boxId(r, c)] &= ~b;
    }

    loadGivens(givens) {
      this.reset();
      for (let i = 0; i < cells; i++) {
        const d =
          typeof givens === "string" ? (givens[i] === "." ? 0 : +givens[i]) : givens[i];
        if (d) this.place(i, d);
      }
    }

    countSolutions(limit = 2, storeFirst = null) {
      let count = 0;
      const self = this;
      function dfs() {
        if (count >= limit) return;
        let best = -1;
        let bestMask = 0;
        let bestCount = 99;
        for (let i = 0; i < cells; i++) {
          if (self.grid[i]) continue;
          const m = self.maskAt(i);
          const pc = popcount(m);
          if (pc === 0) return;
          if (pc < bestCount) {
            bestCount = pc;
            best = i;
            bestMask = m;
            if (pc === 1) break;
          }
        }
        if (best < 0) {
          count++;
          if (storeFirst && count === 1) {
            for (let i = 0; i < cells; i++) storeFirst[i] = self.grid[i];
          }
          return;
        }
        for (const d of digitsFromMask(bestMask)) {
          self.place(best, d);
          dfs();
          self.unplace(best, d);
          if (count >= limit) return;
        }
      }
      dfs();
      return count;
    }

    generateFilled() {
      this.reset();
      const self = this;
      function dfs() {
        let best = -1;
        let bestMask = 0;
        let bestCount = 99;
        for (let i = 0; i < cells; i++) {
          if (self.grid[i]) continue;
          const m = self.maskAt(i);
          const pc = popcount(m);
          if (pc === 0) return false;
          if (pc < bestCount) {
            bestCount = pc;
            best = i;
            bestMask = m;
            if (pc === 1) break;
          }
        }
        if (best < 0) return true;
        for (const d of shuffle(digitsFromMask(bestMask))) {
          self.place(best, d);
          if (dfs()) return true;
          self.unplace(best, d);
        }
        return false;
      }
      if (!dfs()) return null;
      return this.grid.slice();
    }
  }

  function countFilled(grid) {
    let nFilled = 0;
    for (let i = 0; i < cells; i++) if (grid[i]) nFilled++;
    return nFilled;
  }

  /**
   * Remove as many clues as possible while keeping a unique solution.
   * One thorough dig + optional extra passes if still denser than aimMax.
   */
  function digUnique(solution, constraints, aimMax = 0, extraPasses = 2) {
    const solver = new Solver(constraints);
    let best = solution.slice();
    let bestFilled = cells;
    const totalPasses = 1 + extraPasses;

    for (let pass = 0; pass < totalPasses; pass++) {
      if (pass > 0 && bestFilled <= aimMax) break;
      const puzzle = solution.slice();
      for (const pos of shuffle([...Array(cells).keys()])) {
        if (!puzzle[pos]) continue;
        // Skip work if already at/under aim on a later pass
        if (pass > 0 && countFilled(puzzle) <= aimMax) break;
        const saved = puzzle[pos];
        puzzle[pos] = 0;
        solver.loadGivens(puzzle);
        if (solver.countSolutions(2) !== 1) puzzle[pos] = saved;
      }
      // Second reverse-ish cleanup sweep only on first pass
      if (pass === 0) {
        for (const pos of shuffle([...Array(cells).keys()])) {
          if (!puzzle[pos]) continue;
          const saved = puzzle[pos];
          puzzle[pos] = 0;
          solver.loadGivens(puzzle);
          if (solver.countSolutions(2) !== 1) puzzle[pos] = saved;
        }
      }
      const filled = countFilled(puzzle);
      if (filled < bestFilled) {
        bestFilled = filled;
        best = puzzle.slice();
      }
    }
    return best;
  }

  /** Re-add solution digits until at least minGivens (keeps uniqueness). */
  function padGivens(puzzle, solution, minGivens) {
    const out = puzzle.slice();
    const empties = shuffle(
      [...Array(cells).keys()].filter((i) => !out[i])
    );
    let filled = countFilled(out);
    for (const i of empties) {
      if (filled >= minGivens) break;
      out[i] = solution[i];
      filled++;
    }
    return out;
  }

  function extractThermos(solution, targetCount, minLen, maxLen) {
    const used = new Set();
    const thermos = [];
    for (const start of shuffle([...Array(cells).keys()])) {
      if (thermos.length >= targetCount) break;
      if (used.has(start)) continue;
      const maxWant = minLen + ((Math.random() * (maxLen - minLen + 1)) | 0);
      const path = [start];
      let cur = start;
      while (path.length < maxWant) {
        const cands = neighbors(cur).filter(
          (nb) => !path.includes(nb) && !used.has(nb) && solution[nb] > solution[cur]
        );
        if (!cands.length) break;
        cands.sort((a, b) => solution[a] - solution[b]);
        const pick = cands[(Math.random() * Math.min(3, cands.length)) | 0];
        path.push(pick);
        cur = pick;
      }
      if (path.length >= minLen) {
        path.forEach((p) => used.add(p));
        thermos.push(path);
      }
    }
    return thermos;
  }

  /**
   * Partition grid into killer cages (connected, no repeated digits from solution).
   */
  function makeCages(solution, maxCageSize) {
    const remaining = new Set([...Array(cells).keys()]);
    const cages = [];

    while (remaining.size) {
      const start = [...remaining][(Math.random() * remaining.size) | 0];
      const want = 1 + ((Math.random() * maxCageSize) | 0);
      const cage = [start];
      const usedDigits = new Set([solution[start]]);
      remaining.delete(start);

      while (cage.length < want) {
        const border = [];
        for (const c of cage) {
          for (const nb of neighbors(c)) {
            if (remaining.has(nb) && !usedDigits.has(solution[nb])) border.push(nb);
          }
        }
        if (!border.length) break;
        const pick = border[(Math.random() * border.length) | 0];
        cage.push(pick);
        usedDigits.add(solution[pick]);
        remaining.delete(pick);
      }

      const sum = cage.reduce((s, c) => s + solution[c], 0);
      cages.push({ cells: cage, sum });
    }
    return cages;
  }

  function validateClassic(solution) {
    for (let r = 0; r < n; r++) {
      const s = new Set();
      for (let c = 0; c < n; c++) s.add(solution[idx(r, c)]);
      if (s.size !== n) return false;
    }
    for (let c = 0; c < n; c++) {
      const s = new Set();
      for (let r = 0; r < n; r++) s.add(solution[idx(r, c)]);
      if (s.size !== n) return false;
    }
    for (let br = 0; br < n; br += boxR) {
      for (let bc = 0; bc < n; bc += boxC) {
        const s = new Set();
        for (let dr = 0; dr < boxR; dr++) {
          for (let dc = 0; dc < boxC; dc++) s.add(solution[idx(br + dr, bc + dc)]);
        }
        if (s.size !== n) return false;
      }
    }
    return true;
  }

  function validateThermo(solution, thermos) {
    if (!validateClassic(solution)) return false;
    for (const t of thermos) {
      for (let i = 1; i < t.length; i++) {
        if (solution[t[i]] <= solution[t[i - 1]]) return false;
      }
    }
    return true;
  }

  function validateKiller(solution, cages) {
    if (!validateClassic(solution)) return false;
    for (const cg of cages) {
      const digits = cg.cells.map((c) => solution[c]);
      if (new Set(digits).size !== digits.length) return false;
      if (digits.reduce((a, b) => a + b, 0) !== cg.sum) return false;
    }
    return true;
  }

  return {
    Solver,
    digUnique,
    padGivens,
    extractThermos,
    makeCages,
    validateClassic,
    validateThermo,
    validateKiller,
    n,
    maxDigit,
    cells,
  };
}

/**
 * givens: [targetMin, maxAllowed]
 * - dig aims for targetMin (or lower when possible)
 * - puzzle is REJECTED if final clue count > maxAllowed
 * This keeps hard/expert from shipping with "medium" density.
 */
const PROFILES = {
  classic: {
    6: {
      1: { givens: [20, 24], name: "Easy" },
      2: { givens: [15, 18], name: "Medium" },
      3: { givens: [12, 14], name: "Challenging" },
      4: { givens: [9, 11], name: "Hard" },
      5: { givens: [7, 9], name: "Expert" },
    },
    9: {
      // Hard/expert caps are strict — old bank was landing ~25 clues on "hard"
      1: { givens: [38, 44], name: "Easy" },
      2: { givens: [30, 34], name: "Medium" },
      3: { givens: [24, 27], name: "Challenging" },
      4: { givens: [21, 24], name: "Hard" },
      5: { givens: [18, 22], name: "Expert" },
    },
  },
  thermo: {
    6: {
      1: { thermos: [2, 3], minLen: 2, maxLen: 3, givens: [14, 18], name: "Easy" },
      2: { thermos: [3, 4], minLen: 2, maxLen: 4, givens: [11, 14], name: "Medium" },
      3: { thermos: [3, 5], minLen: 3, maxLen: 4, givens: [8, 11], name: "Challenging" },
      4: { thermos: [4, 5], minLen: 3, maxLen: 4, givens: [6, 9], name: "Hard" },
      5: { thermos: [4, 6], minLen: 3, maxLen: 5, givens: [4, 7], name: "Expert" },
    },
    9: {
      1: { thermos: [3, 4], minLen: 3, maxLen: 4, givens: [28, 34], name: "Easy" },
      2: { thermos: [4, 5], minLen: 3, maxLen: 5, givens: [20, 26], name: "Medium" },
      3: { thermos: [5, 6], minLen: 3, maxLen: 5, givens: [14, 19], name: "Challenging" },
      4: { thermos: [5, 7], minLen: 4, maxLen: 6, givens: [10, 15], name: "Hard" },
      5: { thermos: [6, 8], minLen: 4, maxLen: 6, givens: [7, 12], name: "Expert" },
    },
  },
  killer: {
    6: {
      1: { maxCage: 3, givens: [6, 10], name: "Easy" },
      2: { maxCage: 3, givens: [3, 6], name: "Medium" },
      3: { maxCage: 4, givens: [1, 4], name: "Challenging" },
      4: { maxCage: 4, givens: [0, 2], name: "Hard" },
      5: { maxCage: 5, givens: [0, 1], name: "Expert" },
    },
    9: {
      1: { maxCage: 3, givens: [12, 18], name: "Easy" },
      2: { maxCage: 4, givens: [6, 11], name: "Medium" },
      3: { maxCage: 4, givens: [2, 6], name: "Challenging" },
      4: { maxCage: 5, givens: [0, 3], name: "Hard" },
      5: { maxCage: 5, givens: [0, 1], name: "Expert" },
    },
  },
};

function clueCount(puzzle) {
  let n = 0;
  for (let i = 0; i < puzzle.length; i++) if (puzzle[i]) n++;
  return n;
}

function finalize(eng, cfg, constraints, puzzle, validateFn, extra) {
  const solver = new eng.Solver(constraints);
  solver.loadGivens(puzzle);
  const sol = Array(cfg.cells).fill(0);
  if (solver.countSolutions(2, sol) !== 1) return null;
  if (!validateFn(sol)) return null;
  return {
    solution: sol.join(""),
    givens: puzzle.map((x) => (x ? String(x) : ".")).join(""),
    ...extra,
  };
}

/**
 * Dig sparsely, enforce max clues, optionally pad for easier tiers.
 * stars 1–2: pad up into [minGivens, maxGivens] so "easy" stays easy
 * stars 3–5: never pad — sparse is good; only reject if denser than maxGivens
 */
function shapeClues(eng, solution, constraints, stars, minGivens, maxGivens) {
  const extra = stars >= 4 ? 3 : stars === 3 ? 2 : 1;
  let puzzle = eng.digUnique(solution, constraints, maxGivens, extra);
  let n = clueCount(puzzle);
  if (n > maxGivens) return null; // not sparse enough for this star
  if (stars <= 2 && n < minGivens) {
    puzzle = eng.padGivens(puzzle, solution, minGivens);
  } else if (stars === 3 && n < Math.max(0, minGivens - 2)) {
    puzzle = eng.padGivens(puzzle, solution, Math.max(0, minGivens - 2));
  }
  return puzzle;
}

function generateClassic(size, stars) {
  const cfg = SIZES[size];
  const eng = makeEngine(cfg);
  const p = PROFILES.classic[size][stars];
  const base = new eng.Solver({});
  const solution = base.generateFilled();
  if (!solution || !eng.validateClassic(solution)) return null;
  const puzzle = shapeClues(eng, solution, {}, stars, p.givens[0], p.givens[1]);
  if (!puzzle) return null;
  return finalize(eng, cfg, {}, puzzle, (s) => eng.validateClassic(s), {
    variant: "classic",
    size,
    stars,
  });
}

function generateThermo(size, stars) {
  const cfg = SIZES[size];
  const eng = makeEngine(cfg);
  const p = PROFILES.thermo[size][stars];
  const base = new eng.Solver({});
  const solution = base.generateFilled();
  if (!solution) return null;
  const tCount = randInt(p.thermos[0], p.thermos[1]);
  const thermos = eng.extractThermos(solution, tCount, p.minLen, p.maxLen);
  if (thermos.length < p.thermos[0]) return null;
  if (!eng.validateThermo(solution, thermos)) return null;
  const constraints = { thermos };
  const puzzle = shapeClues(eng, solution, constraints, stars, p.givens[0], p.givens[1]);
  if (!puzzle) return null;
  return finalize(eng, cfg, constraints, puzzle, (s) => eng.validateThermo(s, thermos), {
    variant: "thermo",
    size,
    stars,
    thermos,
  });
}

function generateKiller(size, stars) {
  const cfg = SIZES[size];
  const eng = makeEngine(cfg);
  const p = PROFILES.killer[size][stars];
  const base = new eng.Solver({});
  const solution = base.generateFilled();
  if (!solution) return null;
  const cages = eng.makeCages(solution, p.maxCage);
  if (!eng.validateKiller(solution, cages)) return null;
  const constraints = { cages };
  const puzzle = shapeClues(eng, solution, constraints, stars, p.givens[0], p.givens[1]);
  if (!puzzle) return null;
  return finalize(eng, cfg, constraints, puzzle, (s) => eng.validateKiller(s, cages), {
    variant: "killer",
    size,
    stars,
    cages,
  });
}

const GENERATORS = {
  classic: generateClassic,
  thermo: generateThermo,
  killer: generateKiller,
};

const VARIANT_LABEL = {
  classic: "Classic",
  thermo: "Thermo",
  killer: "Killer",
};

const PER_STAR = 4;
const VARIANTS = ["classic", "thermo", "killer"];
const bank = {};

console.log("Generating multi-variant sudoku bank...");
const t0 = Date.now();

for (const variant of VARIANTS) {
  bank[variant] = {};
  console.log(`\n══ ${VARIANT_LABEL[variant]} ══`);
  for (const size of [6, 9]) {
    bank[variant][size] = {};
    console.log(`  ── ${size}×${size} ──`);
    for (let stars = 1; stars <= 5; stars++) {
      bank[variant][size][stars] = [];
      let tries = 0;
      const name = PROFILES[variant][size][stars].name;
      const tryLimit = stars >= 4 ? 1200 : 600;
      while (bank[variant][size][stars].length < PER_STAR && tries < tryLimit) {
        tries++;
        process.stdout.write(
          `\r    ★${stars}: ${bank[variant][size][stars].length}/${PER_STAR} (try ${tries})   `
        );
        const pz = GENERATORS[variant](size, stars);
        if (!pz) continue;
        const fp =
          pz.givens +
          JSON.stringify(pz.thermos || "") +
          JSON.stringify(pz.cages || "");
        if (
          bank[variant][size][stars].some(
            (x) =>
              x.givens +
                JSON.stringify(x.thermos || "") +
                JSON.stringify(x.cages || "") ===
              fp
          )
        )
          continue;
        const num = bank[variant][size][stars].length + 1;
        bank[variant][size][stars].push({
          id: `${variant}-${size}-${stars}-${num}`,
          variant,
          size,
          stars,
          title: `${VARIANT_LABEL[variant]} ${size}×${size} ${name} #${num}`,
          givens: pz.givens,
          solution: pz.solution,
          ...(pz.thermos ? { thermos: pz.thermos } : {}),
          ...(pz.cages ? { cages: pz.cages } : {}),
        });
      }
      console.log(`\n    ★${stars}: ${bank[variant][size][stars].length} puzzles`);
    }
  }
}

writeFileSync(join(ROOT, "puzzles.json"), JSON.stringify(bank));
const total = VARIANTS.reduce(
  (acc, v) =>
    acc +
    [6, 9].reduce(
      (a, s) => a + [1, 2, 3, 4, 5].reduce((b, st) => b + bank[v][s][st].length, 0),
      0
    ),
  0
);
console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s → ${total} puzzles in puzzles.json`);
console.log("Next: node tools/import-public.mjs  (optional hard classics)");
console.log("Then:  node tools/embed.mjs");
