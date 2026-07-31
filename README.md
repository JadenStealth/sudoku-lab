# Sudoku Lab

Browser sudoku: **Classic**, **Thermo**, and **Killer** — 6×6 or 9×9, five difficulty stars.

## Play

Open **`index.html`** in your browser (double-click is fine). No install, no server.

### Variants

| Variant | Extra rules |
|---------|-------------|
| **Classic** | Rows, columns, boxes |
| **Thermo** | Digits increase along thermometers (bulb → tip) |
| **Killer** | Cages with sums; no repeats inside a cage |

### Controls

| Action | Keyboard |
|--------|----------|
| Digits | `1`–`9` |
| Notes | `N` |
| Erase | `Backspace` / `0` |
| Undo | `Ctrl+Z` |
| Hint | `H` |
| Move | Arrow keys |

## Folder layout

```
sudoku-game/
  index.html       ← play this (puzzles embedded)
  puzzles.json     ← puzzle bank
  README.md
  data/
    top1465.txt    ← public hard classic list (for re-import)
  tools/
    generate-puzzles.mjs
    import-public.mjs
    embed.mjs
```

## Puzzle sources

- **Classic 9×9 ★3–★5** — MagicTour Top 1465 hard benchmark (`data/top1465.txt`)
- **Everything else** — generated locally with uniqueness checks

## Rebuild bank (optional)

```bash
node tools/generate-puzzles.mjs
node tools/import-public.mjs
node tools/embed.mjs
```
