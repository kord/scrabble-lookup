// Scratch: how small can a stalemate (dead board) be?
//
// IMPORTANT correction to earlier scripts: for a SOLID rectangle, every legal
// play is necessarily *outside* the rectangle (there are no empty cells inside),
// so the only thing that can block it is an extension of an existing row/column
// word. And a play may add up to SEVEN tiles in that line, not one. So a word is
// only truly dead if NO word of length L+1 .. L+7 has it as a prefix or suffix.
// The earlier "dead-end" notion (no L+1 extension) was too weak.
//
// Part A: count weak-dead vs hard-dead words by length.
// Part C: exhaustive solid-rectangle search with hard-dead dictionaries.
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
const byLen = new Map();
for (const w of wordSet) {
    if (!byLen.has(w.length)) byLen.set(w.length, []);
    byLen.get(w.length).push(w);
}
const wordsOf = (L) => byLen.get(L) || [];

// ---- Part A: dictionary notions of "dead" --------------------------------
// weak: no word of length L+1 with it as prefix, and none as suffix
// hard: no word of length L+1..L+7 with it as prefix or suffix
const weakCache = new Map(), hardCache = new Map();
function weakDead(L) {
    if (weakCache.has(L)) return weakCache.get(L);
    const seen = new Set();
    for (const w of wordsOf(L + 1)) { seen.add(w.slice(0, L)); seen.add(w.slice(w.length - L)); }
    const r = new Set(wordsOf(L).filter(w => !seen.has(w)));
    weakCache.set(L, r);
    return r;
}
function hardDead(L) {
    if (hardCache.has(L)) return hardCache.get(L);
    const seen = new Set();
    for (const w of wordSet) {
        if (w.length > L && w.length <= L + 7) { seen.add(w.slice(0, L)); seen.add(w.slice(w.length - L)); }
    }
    const r = new Set(wordsOf(L).filter(w => !seen.has(w)));
    hardCache.set(L, r);
    return r;
}

const L_ = [];
L_.push('=== Part A: extensions that must NOT exist for a word to be dead ===');
L_.push('len   words     weak-dead (no L+1 ext)   hard-dead (no L+1..L+7 ext)');
for (let L = 2; L <= 7; L++) {
    L_.push(`${String(L).padStart(3)}   ${String(wordsOf(L).length).padStart(6)}    ${String(weakDead(L).size).padStart(6)}                  ${String(hardDead(L).size).padStart(6)}`);
}
L_.push('');
L_.push(`hard-dead 2-letter: ${[...hardDead(2)].join(' ') || '(none)'}`);
L_.push(`hard-dead 3-letter: ${[...hardDead(3)].join(' ') || '(none)'}`);
L_.push(`hard-dead 4-letter count: ${hardDead(4).size}`);

// ---- Part C: solid rectangles -------------------------------------------
// A solid hole-free rectangle is dead iff every row word and every column word
// is hard-dead (all plays lie outside it and must extend a word along a line).
function prefixSetOf(setObj, len) {
    const s = new Set();
    for (const w of setObj) for (let i = 1; i <= len; i++) s.add(w.slice(0, i));
    return s;
}
function findDeadRect(h, w, budget = 4000000) {
    const rowDict = [...hardDead(w)];
    const colSet = hardDead(h);
    if (rowDict.length === 0 || colSet.size === 0) return { found: [], truncated: false };
    const colPrefix = prefixSetOf(colSet, h);
    const found = [];
    let nodes = 0, truncated = false;
    const grid = [];
    const dfs = (r) => {
        if (truncated) return;
        if (++nodes > budget) { truncated = true; return; }
        if (r === h) { found.push(grid.slice()); return; }
        for (const word of rowDict) {
            let ok = true;
            for (let c = 0; c < w && ok; c++) {
                const pref = grid.map(row => row[c]).join('') + word[c];
                if (!colPrefix.has(pref)) ok = false;
            }
            if (ok) { grid.push(word); dfs(r + 1); grid.pop(); }
        }
    };
    dfs(0);
    return { found, truncated };
}

L_.push('');
L_.push('=== Part C: solid rectangles, exhaustive over hard-dead words ===');
L_.push('area  h x w    dead rectangles found');
const rectDead = [];
for (let area = 4; area <= 16; area++) {
    for (let h = 2; h <= area; h++) {
        if (area % h) continue;
        const w = area / h;
        if (w < 2) continue;
        if (h > w) continue; // symmetry
        const { found, truncated } = findDeadRect(h, w);
        L_.push(`${String(area).padStart(4)}  ${h}x${w}      ${found.length}${truncated ? ' (SEARCH TRUNCATED)' : ''}`);
        for (const g of found.slice(0, 6)) rectDead.push({ h, w, rows: g });
        if (found.length > 6) L_.push(`          ... ${found.length - 6} more`);
        for (const g of found.slice(0, 6)) L_.push(`          ${g.join(' / ')}`);
    }
}
L_.push('');
L_.push(`total dead solid rectangles with area <= 16: ${rectDead.length}(first 6 per size listed)`);

const text = L_.join('\n');
writeFileSync(join(__dirname, 'scratch-min-stalemate.txt'), text + '\n', 'utf-8');
console.log(text);
