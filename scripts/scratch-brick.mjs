// Scratch: "brick" / Z shape (staircase with the third row back at the left)
//   XXX.
//   .XXX
//   XXX.
// Rows:  r0 = cols 0,1,2   (H0)
//        r1 = cols 1,2,3   (H1)
//        r2 = cols 0,1,2   (H2)
// Vertical words formed:
//   col1 = r0[1] r1[0] r2[1]   (3 letters)  <- full column word
//   col2 = r0[2] r1[1] r2[2]   (3 letters)  <- full column word
// Not in any word vertically (singletons):
//   (0,0), (2,0)  -- separated by the HOLE at (1,0)
//   (1,3)         -- sticking out to the right
// So the shape is 5 words: 3 horizontal + 2 vertical, plus a hole at (1,0).
// Enumerate bricks whose 3 rows are 3-letter dead-ends and whose 2 vertical
// words are real words; test single-tile continuations.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, '..', 'data');
const DIFFS = join(DATA, 'csw-diffs');
const readList = (p) => readFileSync(p, 'utf-8').split(/\r?\n/).map(w => w.trim().toLowerCase()).filter(Boolean);
const wordSet = new Set(readList(join(DATA, 'CSW22.txt')));
if (existsSync(DIFFS)) {
    for (const f of readdirSync(DIFFS).filter(f => /\.(added|removed)\.txt$/i.test(f)).sort()) {
        const removing = /\.removed\.txt$/i.test(f);
        for (const w of readList(join(DIFFS, f))) removing ? wordSet.delete(w) : wordSet.add(w);
    }
}
const all = [...wordSet];
// 3-letter dead ends: no longer word starts or ends with the 3-letter string
const de3 = (() => {
    const t = all.filter(w => w.length === 3);
    const head = new Set(), tail = new Set();
    for (const w of all) if (w.length > 3) { head.add(w.slice(0, 3)); tail.add(w.slice(-3)); }
    return t.filter(w => !head.has(w) && !tail.has(w));
})();
const de3set = new Set(de3);
const isWord = (w) => w.length >= 2 && wordSet.has(w);

function boardValid(cells) { // cells: Map "r,c" -> letter
    const covered = new Set();
    const byRow = new Map(), byCol = new Map();
    for (const [k, ch] of cells) {
        const [r, c] = k.split(',').map(Number);
        if (!byRow.has(r)) byRow.set(r, []); byRow.get(r).push([c, ch]);
        if (!byCol.has(c)) byCol.set(c, []); byCol.get(c).push([r, ch]);
    }
    const checkLine = (arr, key) => {
        arr.sort((x, y) => x[0] - y[0]);
        let i = 0;
        while (i < arr.length) {
            let j = i, w = '';
            while (j < arr.length && (j === i || arr[j][0] === arr[j - 1][0] + 1)) { w += arr[j][1]; j++; }
            if (j - i >= 2) {
                if (!isWord(w)) return false;
                for (let k = i; k < j; k++) covered.add(key(arr[k][0]));
            }
            i = j;
        }
        return true;
    };
    for (const [r, arr] of byRow) if (!checkLine(arr, (c) => `${r},${c}`)) return false;
    for (const [c, arr] of byCol) if (!checkLine(arr, (r) => `${r},${c}`)) return false;
    for (const k of cells.keys()) if (!covered.has(k)) return false; // every tile must be in a word
    return true;
}

function hasSingleTileMove(cells) {
    const filled = new Set(cells.keys());
    const frontier = new Set();
    for (const k of filled) {
        const [r, c] = k.split(',').map(Number);
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nk = `${r + dr},${c + dc}`;
            if (!filled.has(nk)) frontier.add(nk);
        }
    }
    for (const fk of frontier) {
        for (let ci = 0; ci < 26; ci++) {
            const X = String.fromCharCode(97 + ci);
            const trial = new Map(cells); trial.set(fk, X);
            if (boardValid(trial)) return { cell: fk, letter: X };
        }
    }
    return null;
}

// build cell map for the brick layout
function brickCells(H0, H1, H2) {
    const cells = new Map();
    [0, 1, 2].forEach((c) => cells.set(`0,${c}`, H0[c]));          // r0: cols 0,1,2
    [0, 1, 2].forEach((c) => cells.set(`1,${c + 1}`, H1[c]));      // r1: cols 1,2,3
    [0, 1, 2].forEach((c) => cells.set(`2,${c}`, H2[c]));          // r2: cols 0,1,2
    return cells;
}

const bricks = [];
for (const H0 of de3) for (const H1 of de3) for (const H2 of de3) {
    const col1 = H0[1] + H1[0] + H2[1];
    const col2 = H0[2] + H1[1] + H2[2];
    if (!isWord(col1) || !isWord(col2)) continue;
    const cells = brickCells(H0, H1, H2);
    if (!boardValid(cells)) continue;
    bricks.push({ rows: [H0, H1, H2], cols: [col1, col2], cells, allDead: de3set.has(col1) && de3set.has(col2) });
}

let extendable = 0, extendableAllDead = 0;
const deadList = [], allDeadBricks = [], shown = [];
const reasons = new Map();
for (const b of bricks) {
    if (b.allDead) allDeadBricks.push(b);
    const m = hasSingleTileMove(b.cells);
    if (m) {
        extendable++;
        if (b.allDead) extendableAllDead++;
        const key = m.cell;
        reasons.set(key, (reasons.get(key) || 0) + 1);
        shown.push(`   ${b.rows.join(' / ')}  cols=${b.cols.join(',')}  escape=(${key})'${m.letter}'`);
    } else deadList.push(b);
}

const L = [];
L.push(`3-letter dead-ends: ${de3.join(', ')}`);
L.push(`valid bricks (3 dead-end rows + 2 real 3-letter columns): ${bricks.length}`);
L.push(`  of those, all five words are dead-ends: ${allDeadBricks.length}`);
L.push(`  have a legal single-tile continuation (NOT dead): ${extendable}`);
L.push(`  ...of the all-dead ones, extendable: ${extendableAllDead}`);
L.push(`  candidates needing deeper check (no single-tile move): ${deadList.length}`);
L.push('');
L.push(`single-tile escape cell histogram:`);
for (const [k, v] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) L.push(`   (${k}): ${v}`);
L.push('');
for (const b of deadList) L.push(`   DEAD-CANDIDATE ${b.rows.join(' / ')}  cols=${b.cols.join(',')}`);
L.push('');
L.push('all bricks and their cheapest escape:');
L.push(...shown);
const text = L.join('\n');
writeFileSync(join(__dirname, 'scratch-brick.txt'), text + '\n', 'utf-8');
console.log(text);
