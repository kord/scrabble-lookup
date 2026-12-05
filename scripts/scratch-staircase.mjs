// Scratch: staircase shape
//   XXX..
//   .XXX.
//   ..XXX
// Three 3-letter rows, each shifted right by one, joined by vertical words:
//   col1 = r0[1] r1[0]         (2 letters)
//   col2 = r0[2] r1[1] r2[0]   (3 letters)
//   col3 = r1[2] r2[1]         (2 letters)
// Acute corners (0,0) and (2,4) are single cells in their column/row -> likely
// give a 2-letter perpendicular hook. Enumerate staircases with rows from the
// 3-letter dead-ends and a valid connector set, and test single-tile continuations.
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
const de3 = (() => {
    const t = all.filter(w => w.length === 3);
    const head = new Set(), tail = new Set();
    for (const w of all) if (w.length > 3) { head.add(w.slice(0, 3)); tail.add(w.slice(-3)); }
    return t.filter(w => !head.has(w) && !tail.has(w));
})();
const isWord = (w) => w.length >= 2 && wordSet.has(w);

function boardValid(cells) { // cells: Map "r,c" -> letter
    // horizontal + vertical runs
    const covered = new Set();
    // group by row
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
    for (const k of cells.keys()) if (!covered.has(k)) return false; // every tile in a word
    return true;
}

function hasSingleTileMove(cells) {
    // frontier = empty cells adjacent to a filled cell, within bbox+1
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

// Enumerate staircases: rows H0,H1,H2 from de3; connectors must be words.
const staircases = [];
for (const H0 of de3) for (const H1 of de3) for (const H2 of de3) {
    const conn1 = H0[1] + H1[0];
    const conn2 = H0[2] + H1[1] + H2[0];
    const conn3 = H1[2] + H2[1];
    if (!isWord(conn1) || !isWord(conn2) || !isWord(conn3)) continue;
    const cells = new Map();
    // row0 at cols 0,1,2 ; row1 at 1,2,3 ; row2 at 2,3,4
    [0, 1, 2].forEach((c) => cells.set(`0,${c}`, H0[c]));
    [0, 1, 2].forEach((c) => cells.set(`1,${c + 1}`, H1[c]));
    [0, 1, 2].forEach((c) => cells.set(`2,${c + 2}`, H2[c]));
    staircases.push({ rows: [H0, H1, H2], cells });
}

let extendable = 0; const deadList = [];
for (const s of staircases) {
    if (!boardValid(s.cells)) continue; // (should be valid by construction)
    const m = hasSingleTileMove(s.cells);
    if (m) extendable++; else deadList.push(s);
}

const L = [];
L.push(`3-letter dead-ends: ${de3.join(', ')}`);
L.push(`valid staircases (rows from dead-ends, connectors valid): ${staircases.length}`);
L.push(`  have a legal single-tile continuation (NOT dead): ${extendable}`);
L.push(`  candidates needing deeper check (no single-tile move): ${deadList.length}`);
for (const s of deadList) L.push(`   ${s.rows.join(' / ')}`);
const text = L.join('\n');
writeFileSync(join(__dirname, 'scratch-staircase.txt'), text + '\n', 'utf-8');
console.log(text);
