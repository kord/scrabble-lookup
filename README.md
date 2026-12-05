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

A *dead board* is a legal position from which no further play exists: no
arrangement of 1–7 tiles can be added without creating an illegal word. This is
pure lexicographic research — the app doesn't need it, but the search code is a
useful stress test of the dictionary and lives in `scripts/scratch-*.mjs` (all
run against the compiled CSW24 lexicon).

Two questions have different answers, and it's worth keeping them apart:

1. **Smallest stalemated board** — geometry + lexicon only. Tile availability
   is ignored entirely.
2. **Smallest constructable stalemate** — the board must additionally be
   *reachable in a real game*: every letter must come from the 100-tile
   inventory (at most **two blanks**), and there must be an actual sequence of
   legal plays that builds it.

### What a dead board requires

For a **solid** (hole-free) rectangle every legal play necessarily lies outside
it, so each row and column word must be unextendable. Note a play may add up to
**seven** tiles, not one, so a word is only dead if no word of length `L+1 … L+7`
has it as a prefix or suffix. That stricter test is what makes 4×4 work and kills
3×3, 3×4, 3×5 and every 2×N.

Non-solid shapes add two more constraints:

- A **lone tile on the edge of the bounding box is impossible**: the word just
  outside would need that letter word-initial or word-final, and every letter in
  the lexicon is both. This single rule eliminates the overwhelming majority of
  candidate shapes (4,384,076 → 11,669 in the largest sweep).
- A **2-letter run on a box edge is nearly forced**: it must be `xu` — the only
  2-letter word with no `L+1 … L+7` extension at either end — or `qi` when the
  only open end is the one *before* it (nothing in the lexicon ends in `qi`).

### Smallest stalemated boards (constructability ignored)

Exhaustive sweep: **every** shape with ≤13 tiles whose bounding box has area ≤22
and ≤12 holes — 6,372,557 hole-sets → 4,384,076 tight-bbox shapes → 11,669 that
survive the edge rules → 9 shapes that admit a dead board, with **0 inconclusive**
results. The solver stops at the first witness it finds, so 9 is a count of
*shapes*, not boards: re-running those shapes with `ALL=1` enumerates every
assignment and finds **24 distinct dead boards** among them.
(`scripts/scratch-min-stalemate4.mjs`, 6m52s.)

| tiles | box | board (rows) | transpose (columns) | buildable | min score | blanks spent |
|---|---|---|---|---|---|---|
| **9** | 4×4 | `.q.. / qis. / .sox / ..xu` | *same* | yes | 43 | `q`, `x` (forced) |
| 10 | 4×4 | `.fy. / faan / yae. / .n..` | *same* | yes | **32** | `f`, `f` |
| 10 | 4×4 | `.j.. / jeux / .uwu / .xu.` | *same* | **no** | — | |
| 11 | 4×4 | `heh. / eeew / heh. / .w..` | *same* | yes | 40 | `h`, `h` (forced) |
| 11 | 4×4 | `..c. / .ois / ciao / .sox` | *same* | **no** | — | |
| 12 | 4×5 | `.sez. / aweel / .yea. / ..w..` | `.a.. / swy. / eeew / zea. / .l..` | yes | **32** | `z`, `w` |
| 12 | 4×5 | `.j... / kaes. / .pews / .swy.` | `.k.. / japs / .eew / .swy / ..s.` | yes | 48 | `j`, `y` |
| 12 | 4×5 | `..c.. / .ois. / jiaos / .sox.` | `..j. / .ois / ciao / .sox / ..s.` | **no** | — | |
| 13 | 4×5 | `.fe.. / kaes. / .dewy / .swy.` | `.k.. / fads / eeew / .swy / ..y.` | yes | 52 | `f`, `w` |
| 14 | 4×4 | `twp. / whoa / posy / .ays` | *same* | yes | 63 | `p`, `h` |
| 15 | 4×4 | `.twp / taos / wofs / psst` | *same* | yes | 49 | `w`, `w` |
| 15 | 4×4 | `kefs / euoi / folx / six.` | *same* | **no** | — | |

(The 14- and 15-tile boards come from the earlier ≤4-hole sweep; the sizes in
between are what closed the gap. "Buildable" means a legal sequence of plays
exists where **every intermediate board** is also a valid position.)

#### Reading the boards

`.` is a missing tile, and each board is listed row by row, so the *transpose*
column is the same grid read downwards — every final word appears horizontally in
one of the two columns. Most boards are their own transpose, i.e. a **word
square**, and are marked *same*: 27 of the 29 solid 4×4s and all eight small
square boards. The only solid 4×4s that are not are a transposed *pair*,
`tefs / euoi / lolz / dixy` ↔ `teld / euoi / folx / sizy`, both at 54 points.

#### Blanks are spent for the score, not just for the shortage

A blank scores **0** whichever letter it stands for, so the cheapest build may
spend blanks on expensive tiles even when the bag could supply them. Every
reported score therefore minimises over all assignments of at most two cells to
blanks (subject to the remaining real tiles fitting the 100-tile bag), over all
distinct premium-square placements (deduplicated — the score depends only on
which premium class each cell lands on), and over all legal build orders.

A blank still **occupies** its square, so word multipliers apply to it normally;
only its letter value is 0. That distinction is worth real points: blanking a
cell on a double-word square removes the letter but not the doubling.

This is worth up to 41 points on a single board: `tefs / euoi / lolz / dixy`
drops from 95 to 54, `qats / asea / teld / sads` from 68 to 40, and the 4×4
`anew / navy / evoe / wyes` from 85 to 63. It also changes *which* blank cells are
wanted — usually the two highest-scoring tiles, not the scarce ones.

There is a genuine tension here. A blank does two different jobs: it can satisfy
the **inventory** (a second `q` or `x` that the bag cannot supply) or it can act
as a **score lever** (a 0-value stand-in for an expensive tile). Boards that need
blanks structurally get none of the saving — the smallest stalemate spends both
on its missing `q` and `x` and still costs 43, while the cheapest board
(`.fy. / faan / yae. / .n..`) needs no blanks at all and spends both on `f`s to
reach 32. That is the whole reason "smallest" and "cheapest" are different
questions rather than the same one.

**The smallest known stalemate is 9 tiles**, and it is constructable:

```
. q . .        rows: (lone q), qis, sox, xu
q i s .        cols: (lone q), qis, sox, xu
. s o x
. . x u
```

All three words — `qis`, `sox`, `xu` — run in both directions, and `xu` is the
only 2-letter word with no extension at either end. Two `q` and two `x` are
needed, so both blanks are *forced* here (that is why it scores 43 despite being
the smallest). Build order: `qis` → `sox` → `xu` → the isolated `q`, four plays.

That ladder shape is the only one at 9 tiles, and it admits exactly **two** dead
boards: this one and `.q.. / qat. / .tix / ..xu` (44 points), which swaps
`qis`/`sox` for `qat`/`tix` while keeping the same `xu` tail and the same two
forced blanks. Nothing in the geometry hinges on which pair you pick — both are
dead for the same reason, and `xu` at the end carries the stalemate.

The **cheapest** stalemates found are the 10-tile `.fy. / faan / yae. / .n..` and
the 12-tile `.sez. / aweel / .yea. / ..w..`, both at **32 points**. Here is the
full construction of the first, showing how 32 is reached — placement centred on
H8 (the double-word square, which the first play must cover):

```
        G   H   I   J   K
H       .   f*  y   .   .        f* = blank        H8 = centre, double word
I       f*  a   a   n   .        a on I9 = double letter
J       y   a   e   .   .        f* on I7 = double letter
K       .   n   .   .   .
```

| play | tiles | words scored | points |
|---|---|---|---|
| 1 | `H8=f(blank)` on DW, `I8=a` | `fa` = (0 + 1) ×2 word = **2** | 2 |
| 2 | `I7=f(blank)` on DL | `fa` = 0 + 1 (on board) = **1** | 1 |
| 3 | `I9=a` on DL, `I10=n` | `faan` = 0 + 1 + 1×2(DL) + 1 = **4** | 4 |
| 4 | `J7=y` | `fy` = 0 + 4 = **4** | 4 |
| 5 | `J9=e` | `ae` = 1 + 1 = **2** | 2 |
| 6 | `J8=a`, `K8=n` | `yae` = 4 + 1 + 1 = **6**; `faan` = 0 + 1 + 1 + 1 = **3** | 9 |
| 7 | `H9=y` | `fy` = 0 + 4 = **4**; `yae` = 4 + 1 + 1 = **6** | 10 |

Total **32**. Both `f`s are blanked (they are worth 4 each and sit on premium
squares), every premium is a *letter* bonus except the forced centre double, and
the build deliberately dwells in `a`/`e` to keep the running total down. The last
play is the biggest because `H9=y` forms two words at once.

`heh. / eeew / heh. / .w..` is also worth a look: `eeew` is a genuine CSW
interjection, and the board needs four `h` against two in the bag — exactly at the
blank limit. Anything needing **three** over-quota tiles (e.g. a board with five
`m`s) is unreachable no matter what.

Note that being dead and being constructible are independent: three of the nine
dead boards cannot be built at all, even though they use only common letters.

Open: boards with ≤13 tiles in a bounding box **larger than 22 cells** were not
enumerated (the search space explodes combinatorially), so 9 is an upper bound on
the minimum, not a proven one.

### The 4×4 census (all solid 4×4 stalemates)

There are exactly **29** dead solid 4×4 boards. Applying the real tile inventory
and a build-order search, **24 of 29 are constructable**. The five that are not
fail in two different ways:

- **unbuildable** — no legal sequence of plays produces them, even ignoring tile
  counts: `areg/rivo/evoe/goey`, `awfy/whoa/fozy/yays`, `they/hiya/eyry/yays`,
  `welp/emys/lyms/psst`.
- **too many tiles of one letter** — `shhh/hmmm/hmmm/hmmm` needs **11 blanks**
  (it wants four `h` and nine `m` against two of each in the bag). Dead on paper,
  unreachable in practice — the case that first suggested the whole distinction.

| board | min score | blanks spent |
|---|---|---|
| `asea / savs / evoe / asea` | **39** | `v`, `v` |
| `asea / sevs / evoe / asea` | **39** | `v`, `v` |
| `asea / sovs / evoe / asea` | **39** | `v`, `v` |
| `qats / asea / teld / sads` | 40 | `q`, `t` |
| `eeew / evoe / eoan / wena` | 43 | `w`, `v` |
| `welp / emus / luvs / psst` | 53 | `w`, `v` |
| `brap / rebs / abbs / psst` | 54 | `b`, `b` |
| `tefs / euoi / lolz / dixy` | 54 | `z`, `x` |
| `teld / euoi / folx / sizy` | 54 | `x`, `z` |
| `maty / asea / tedy / yays` | 58 | `y`, `y` |
| `paty / asea / tedy / yays` | 58 | `y`, `y` |
| `deek / eyne / enuf / kefs` | 62 | `k`, `f` |
| `nyed / yebo / ebbs / dost` | 62 | `y`, `b` |
| `syed / yebo / ebbs / dost` | 62 | `y`, `b` |
| `anew / navy / evoe / wyes` | 63 | `w`, `v` |
| `sjoe / jasy / osar / eyry` | 64 | `j`, `y` |
| `hyed / yebo / ebbs / dost` | 68 | `y`, `b` |
| `tecs / elhi / chez / sizy` | 72 | `z`, `z` |
| `fady / asea / dexy / yays` | 77 | `y`, `y` |
| `wady / asea / dexy / yays` | 77 | `y`, `y` |
| `whys / hugy / ygoe / syed` | 83 | `y`, `y` |
| `gjus / jivy / uvae / syed` | 84 | `j`, `j` |
| `yuch / uvae / cazh / hehs` | 104 | `h`, `h` |
| **`awfy / whoa / foxy / yays`** | **111** | `y`, `y` |

Every board in that table is its own transpose except for the pair
`tefs / euoi / lolz / dixy` ↔ `teld / euoi / folx / sizy`, so reading each one
down as well as across gives the complete word set.

The `awfy / whoa / foxy / yays` board that first looked like *the* answer is the
**most expensive** of the 24. Its four `y` force both blanks just to stay inside
the bag, leaving nothing to spend on an expensive tile — the cheapest 4×4 is
instead the `asea / ? / evoe / asea` family at **39**, blanking both `v`s. Most of
the 24 need 5–7 plays to build.

Minimum scores above come from a bitmask DP over every legal intermediate board
(each intermediate position must itself be a valid one), crossed with every
distinct premium-square assignment of the pattern and every feasible pair of
blanks. Placements are deduplicated: the score depends only on which premium
square each cell lands on, which collapses 128 centre-aligned placements to 16
distinct configurations. Standard premiums apply: a square counts only for the
tile placed on it that turn, and the first play must cover the centre (a
double-word).

**Caveat:** it is fair to describe "min score" as *the smallest total two
colluding players can produce* in a game that ends in that stalemate. The figure
we minimise is a sum over plays, and that sum doesn't depend on how the plays are
split between the two racks — a player may pass at any time, so one side can score
nothing at all and the sum is still the whole of the scoring. Two qualifiers: it
counts only points won **by plays**, excluding the end-of-game rack adjustment
(see below); and it assumes the tiles are actually dealt in the right order,
which is guaranteed to be possible but not guaranteed to happen.

#### What the final game score would be

A game ends here because no play is possible, so no one can go out and collect
the opponent's rack — each player simply loses the value of their own unplayed
tiles. Both racks hold seven tiles, so up to fourteen tiles can be deducted, and
a colluding pair would hold the most valuable tiles the board did not consume
(legal, since trading is always allowed, but laborious — it takes a lot of turns
to manufacture both hands). That turns the play totals into:

| board | plays | max rack | final (max rack) | final (−7 each) |
|---|---|---|---|---|
| `.fy. / faan / yae. / .n..` | 32 | 76 | **−44** | **18** |
| `.sez. / aweel / .yea. / ..w..` | 32 | 76 | **−44** | **18** |
| `heh. / eeew / heh. / .w..` | 40 | 74 | −34 | 26 |
| `.q.. / qis. / .sox / ..xu` | 43 | 66 | −23 | 29 |
| `.j... / kaes. / .pews / .swy.` | 48 | 74 | −26 | 34 |
| `.twp / taos / wofs / psst` | 49 | 77 | −28 | 35 |
| `.fe.. / kaes. / .dewy / .swy.` | 52 | 73 | −21 | 38 |
| `twp. / whoa / posy / .ays` | 63 | 74 | −11 | 49 |

So the lowest final score found is **−44** if the pair may farm the deduction, or
**18** if both players instead trade down to seven 1-point tiles each — the tactic
Frank used — which caps the deduction at 7 per player.

The two columns rank the boards differently, and for a clear reason. A flat −7 each
is a constant, so that column is just the play scores shifted down by 14, and it
reproduces the play-score order exactly. Once the rack can be farmed, the ranking
depends on *what the board eats*: `.twp / taos / wofs / psst` is a cheap board but
an expensive build (49 plays), yet it climbs from sixth to fourth because it
consumes `W`×2, `S`×4 and `P`×2 and so leaves the fattest rack of the set (77).
`.q.. / qis. / .sox / ..xu` moves the other way, fourth to sixth, for the opposite
reason — its forced `q`/`x` blanks mean the real `Q` and `X` end up on the board
instead of in a hand, so its rack is the leanest (66). `heh. / eeew / heh. / .w..`
holds third place either way.

[Alan Frank's *Low-Scoring Scrabble Games*][frank] (*Word Ways*, p. 184) asks the
same question and reaches 21 — 28 points of plays, less a rack of seven 1-point
tiles. Applying a flat −7 to *both* racks here gives 18, but that is not quite the
same arithmetic: his figure deducts one rack, this column deducts two. Deducting a
single rack, as his seems to, would give 25 for our cheapest board. So the honest
reading is that the two land in the same region rather than one beating the other —
and his extra rule, that neither player may refuse an allowable play or trade, is
not modelled in this column at all and would rule out the pure-pass build entirely.
His no-trade case, where both players are dealt unplayable racks and pass three
times each, lands at −28 to −49 — the same range as the max-rack column, which is
exactly the loophole his main question closes.

[frank]: https://digitalcommons.butler.edu/cgi/viewcontent.cgi?article=2610&context=wordways

His build is *cheaper than any board here*: 28 points of plays against 32 for the
cheapest board in this table. That is not a like-for-like loss, because his board
is probably not in the search space at all — `tutus`, `wud`, `duo` and `ut` are
all valid CSW24 words, but a word spanning five columns plus short perpendicular
runs needs a bounding box wider than the 22 cells this sweep enumerated (see
*Smallest stalemated boards* above), so a Frank-style board is likely in-lexicon
but out of bounds rather than absent. Widening the box is the way to settle it.

The two searches are optimising different things, and the lexicon pushes them
apart. Minimising *tiles* drives a board onto the **hard-dead** words — those with
no extension at either end, at any length up to seven letters — and CSW24 has only
ten 3-letter ones (`aue pst qis swy twp vly yae eww owo uwu`), all rare-letter
junk. So every minimal board comes out expensive. A cheap-letter stalemate has to
be dead by the **perpendicular** mechanism instead: ordinary words whose open ends
are blocked by the geometry around them. None of Frank's short words (`ut`, `tut`,
`wud`, `duo`, `us`) is hard-dead, which is exactly why his board scores 28 using
`t/u/s/w/d/o` while the smallest boards here need a `q`, `x`, `z` or `j`
somewhere. Boards built that way are sparser and wider — which is what a
tile-count bound, by construction, excludes.

### Reproducing

```
node scripts/scratch-min-stalemate4.mjs 22 13 12 14400       # area<=22, tiles<=13, holes<=12
node scripts/scratch-min-score.mjs                           # 4x4 census, optimal blanks
node scripts/scratch-min-score.mjs ".q../qis./.sox/..xu"     # any specific board(s)
node scripts/scratch-best-play.mjs ".fy./faan/yae./.n.."    # replay the cheapest build
node scripts/scratch-draw.mjs ".sez./aweel/.yea./..w.."     # board + transpose, both ways
node scripts/scratch-board-report.mjs ".q../qis./.sox/..xu" # validity/deadness/inventory
```

Sweeps print progress every 5 s (percentage of a pre-counted total, current
box/hole-count, rate, ETA) and flag any single shape that takes over 2 s, so a
long run can be watched rather than guessed at.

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
- `scripts/scratch-*.mjs` — dictionary/geometry research: stalemate searches, minimal-score analysis, per-board reports (see *Stalemate research* above).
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
