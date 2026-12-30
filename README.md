# Scrabble Helper (scrabble-lookup)

A lightweight React + TypeScript app for exploring Scrabble words: find valid prefixes/suffixes, and generate anagrams (including support for blank/wildcard tiles `?` and flexible `(xyz)` letter groups). The project ships with four wordlists (SOWPODS, CSW22, TWL06, WOW24) compiled from the raw sources in `data/`.

## Features

### Affix (prefix/suffix) analysis
- Discover valid prefixes and suffixes that form real words using the compiled dictionaries in `src/dict/compiled`.
- Character-level highlights show whether a letter position accepts prefixes, suffixes, or both.
- Results are grouped by affix length for easy scanning.

### Anagram finder
- Exact anagrams using only the provided letters.
- Wildcard support: use `?` to represent blank tiles (each `?` can match any single letter).
- Flexible groups: use `(xyz)` to allow any one of those letters once (e.g. hooking onto a word already on the board).
- If no word uses every tile, it falls back to the longest makeable words from a subset of the letters.
- Results are grouped into exact matches and wildcard matches (grouped by number of blanks used), with a result cap and a "showing first N of M" note.

### Interactive UI
- Debounced input for smooth typing (short delay before searches run).
- Mode toggle between Affix and Anagram views (implemented in the main `WordAnalyzer` component).
- Toggle between dictionaries (SOWPODS, TWL06, CSW24 and WOW24).
- Clear/reset controls, helpful empty states, and a small stats bar with counts and dictionary status.
- Hovering on a word in one of the results pane will attempt to lookup a definition of the word.

## Dictionary compression

To keep the bundle small, the raw wordlists in `data/` (~16 MB of TypeScript arrays plus a ~2 MB text list) are never shipped directly. Instead, `scripts/build-dicts.mjs` runs during `prebuild` (and, when the compiled output is missing, on `postinstall`/`prestart` via `scripts/ensure-dicts.mjs`) and compiles them into a minimal set of chunk files.

### How it works

1. **Parse** the four raw word lists from `data/` — all plain text, one word per line: `sowpods.txt`, `CSW22.txt`, `twl06.txt` and `FINAL-WOW24-Full-Alphabetical.txt`.
2. **Compute all 15 Venn-diagram atoms** — the non-overlapping regions of the 4-set Venn diagram (A=SOWPODS, B=CSW22, C=TWL06, D=WOW24). Each atom is the set of words in exactly the labelled dictionaries.
3. **Write one chunk per non-empty atom.** With 4 sets, exhaustive partition enumeration is infeasible (Bell(15) ≈ 1.4 billion), so each non-empty atom maps 1:1 to a chunk.
4. **Write a manifest** (`src/dict/compiled/manifest.ts`) that imports the chunks and reconstitutes each dictionary as a union of the atoms that contain its letter. `scrabbledicts.ts` re-exports from the manifest.

### Current result (4 dictionaries)

10 non-empty atoms → 10 chunks:

| Chunk | Atom | Gzip |
|-------|------|------|
| `chunk-0` | A (SOWPODS-only) | 1.7 KB |
| `chunk-1` | B (CSW22-only) | 28.1 KB |
| `chunk-2` | AB | 312.7 KB |
| `chunk-3` | ABC | 0.1 KB |
| `chunk-4` | D (WOW24-only) | 16.0 KB |
| `chunk-5` | AD | 0.3 KB |
| `chunk-6` | BD | 19.6 KB |
| `chunk-7` | ABD | 32.3 KB |
| `chunk-8` | ACD | 0.9 KB |
| `chunk-9` | ABCD | 604.7 KB |

Runtime reconstitution (from `manifest.ts`):

```
SOWPODS ← chunks [0,2,3,5,7,8,9]
CSW22   ← chunks [1,2,3,6,7,9]
TWL06   ← chunks [3,8,9]
WOW24   ← chunks [4,5,6,7,8,9]
```

Verify reconstitution with:

```powershell
node scripts/validate-dicts.mjs
```


## Updating the CSW dictionary

The CSW list is built from a base list plus yearly diff files, so new editions can be tracked without replacing the whole base:

- Base: `data/CSW22.txt`
- Diffs: `data/csw-diffs/*.added.txt` (words to add) and `*.removed.txt` (words to remove), applied in filename order by `scripts/build-dicts.mjs`.

Currently `data/csw-diffs/` holds the CSW24 changes:
- `csw24.added.txt` — the **1816** words new in CSW24, extracted from the WESPA document *"CSW24 Complete New Words v1.0"* (https://wespa.org/docs/CSW24CompleteNewWords.pdf); matches that document's own totals (3–9: 1137, 10+ inflections: 195, other 10+: 484 → 1816).
- `csw24.removed.txt` — the **6** words CSW24 removed (3 offensive words + their inflections).

So the built CSW = `CSW22 ∪ csw24.added − csw24.removed` = **280,887 words**, matching the official CSW24 count.

> **Provenance (resolved):** `CSW22.txt` has exactly 279,077 words = CSW19 (279,496) minus the 419 hate-speech words deleted in CSW22 (per Wikipedia), so the base is the official **CSW22**. **CSW24** is the current official edition (7th, published 2024) — there is no newer lexicon as of this writing.
>
> **Verified exact:** the result (280,887) matches Wikipedia's CSW24 per-length word-count table at every length, and a diff against an authoritative CSW24 export yields `extra = 0` (nothing missing) with exactly these 6 removals. The offensive terms are stored only in `csw24.removed.txt` (a denylist to exclude them) and are not reproduced in this document.

## Stalemate research (dead boards)

The full report on low-tile stalemates in Scrabble — smallest and cheapest
dead boards, constructability, the solid 4×4 census, and final-score analysis —
lives in its own standalone page: [public/stalemate-report.html](public/stalemate-report.html).

The underlying data is generated from scratch by one pipeline:

```powershell
node scripts/stalemate-pipeline.mjs # full run: searches, analysis, results
```

The pipeline writes relatively large result files under `stalemate-results/`
(sweep survivor records, full dead-board analyses, build sequences, census
details, logs, and `summary.json`). The report page is edited by hand from
those outputs and is not generated by the pipeline.

## Project structure (key files)
- `src/components/WordAnalyzer.tsx` — main UI and controls.
- `src/components/WordResultChip.tsx` — individual result chips (affixes, anagrams).
- `src/components/DictionaryTooltip.tsx` — hover tooltip with definitions from the Free Dictionary API.
- `src/dict/dict.ts` — `BiDirectionalDictionary`: binary-search prefix/suffix lookup + anagram search (blanks, `(xyz)` groups, longest-makeable fallback).
- `src/dict/dict.test.ts` — unit tests for the search functions.
- `src/dict/scrabbledicts.ts` — reconstitutes dictionary instances from compiled files.
- `src/dict/compiled/` — auto-generated length-grouped wordlists (gitignored; built by `scripts/build-dicts.mjs`).
- `data/` — raw source wordlists, plain text one word per line (`sowpods.txt`, `CSW22.txt`, `twl06.txt`, `FINAL-WOW24-Full-Alphabetical.txt`).
- `scripts/build-dicts.mjs` — compiles raw wordlists into `src/dict/compiled`.
- `scripts/validate-dicts.mjs` — verifies reconstitution matches the raw wordlists.
- `scripts/ensure-dicts.mjs` — builds the compiled dictionaries on demand if missing.
- `scripts/stalemate-pipeline.mjs` — single reproducibility pipeline for the stalemate results (searches, scoring, result files).
- `public/stalemate-report.html` — hand-maintained standalone report page (also deployed with the site).
- `stalemate-results/` — generated large result files and `summary.json` for manual inspection.
- `scripts/scratch-*.mjs` — earlier exploratory dictionary/geometry scripts (superseded for reproducibility by `stalemate-pipeline.mjs`).
- `public/` and `build/` — static assets and production build output.
- `firebase.json` — Firebase hosting config.

## Tech stack

- React (functional components)
- TypeScript
- Plain CSS for styling (`src/css` / `public/static/css`)
- This was written with the substantial assistance of Deepseek and GPT-5 mini

## Getting started

### Prerequisites
- Node.js 14+ and npm (or yarn)

### Install and run locally

```powershell
# Clone
git clone <repo-url>
cd scrabble-lookup

# Install
npm install

# Start dev server
npm start
```

### Build and deploy

```powershell
# Create an optimized production build
npm run build

# If you use Firebase Hosting (project contains firebase.json)
# this project includes a deploy script you can run after configuring Firebase
npm run deploy
```

### Tests

```powershell
npm test
```

## Notes and tips
- Raw wordlists live in `data/` and are compiled into `src/dict/compiled` at build time (`scripts/build-dicts.mjs`). To add or update a dictionary, edit `data/` and re-run the build script.
- Service account keys or other secrets must never be committed. This repo keeps only client config and hosting metadata; server secrets belong in environment variables or a secret manager.

## Contributing
- PRs and issues welcome. Small fixes, updated dictionaries, and UX improvements are good first contributions.

## License
- See repository metadata for license details.
