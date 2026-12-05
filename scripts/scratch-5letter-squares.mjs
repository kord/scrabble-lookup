// Scratch: 5-letter closed word squares (rows AND columns from the 5-letter
// dead-end set) + continuation-play counts. Writes a full listing to
// scripts/scratch-5letter-squares.txt and prints a summary + low-tail squares.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, '..', 'data');
const DIFFS = join(DATA, 'csw-diffs');
const N = 5;

const readList = (p) =>
    readFileSync(p, 'utf-8').split(/\r?\n/).map(w => w.trim().toLowerCase()).filter(Boolean);

const wordSet = new Set(readList(join(DATA, 'CSW22.txt')));
if (existsSync(DIFFS)) {
    for (const f of readdirSync(DIFFS).filter(f => /\.(added|removed)\.txt$/i.test(f)).sort()) {
        const removing = /\.removed\.txt$/i.test(f);
        for (const w of readList(join(DIFFS, f))) removing ? wordSet.delete(w) : wordSet.add(w);
    }
}
const all = [...wordSet].sort();

// Dead-end N-letter words: not the head and not the tail of any longer word.
function deadEnds(len) {
    const target = all.filter(w => w.length === len);
    const head = new Set(), tail = new Set();
    for (const w of all) if (w.length > len) { head.add(w.slice(0, len)); tail.add(w.slice(-len)); }
    return target.filter(w => !head.has(w) && !tail.has(w));
}

// gramCount[g] = number of words longer than N containing g as a substring.
// For a dead-end word w this equals its continuation-play count (a longer word
// can only contain w interior, i.e. letters on both sides).
const gramCount = new Map();
for (const x of all) {
    if (x.length <= N) continue;
    const seen = new Set();
    for (let i = 0; i + N <= x.length; i++) seen.add(x.slice(i, i + N));
    for (const g of seen) gramCount.set(g, (gramCount.get(g) || 0) + 1);
}
const plays = (w) => gramCount.get(w) || 0;

const dead = deadEnds(N);
const deadSet = new Set(dead);
const prefixSet = new Set();
for (const w of dead) for (let l = 1; l <= N; l++) prefixSet.add(w.slice(0, l));

// Enumerate closed NxN squares (rows and columns both in `dead`).
const rows = [];
const colPrefix = new Array(N).fill('');
let count = 0, nodes = 0;
const hist = new Map();
const low = [];              // squares with total <= 4
const fileLines = [];
const MAX_LINES = 400000;    // safety cap for the full dump
let fileTruncated = false;
const NODE_CAP = 300_000_000;
let aborted = false;

function totalPlays(rs) {
    const cols = [];
    for (let j = 0; j < N; j++) cols.push(rs.map(r => r[j]).join(''));
    let t = 0;
    for (const w of rs) t += plays(w);
    for (const w of cols) t += plays(w);
    return { t, cols };
}

function dfs(depth) {
    if (aborted) return;
    if (++nodes > NODE_CAP) { aborted = true; return; }
    if (depth === N) {
        for (let j = 0; j < N; j++) if (!deadSet.has(colPrefix[j])) return;
        count++;
        const rs = [...rows];
        const { t, cols } = totalPlays(rs);
        hist.set(t, (hist.get(t) || 0) + 1);
        if (t <= 4) low.push({ t, rs: rs.slice(), cols });
        if (fileLines.length < MAX_LINES) {
            fileLines.push(`${rs.join(' / ')}   [${t}]`);
        } else {
            fileTruncated = true;
        }
        return;
    }
    for (const r of dead) {
        const next = new Array(N);
        let ok = true;
        for (let j = 0; j < N; j++) {
            const np = colPrefix[j] + r[j];
            if (!prefixSet.has(np)) { ok = false; break; }
            next[j] = np;
        }
        if (!ok) continue;
        const saved = colPrefix.slice();
        for (let j = 0; j < N; j++) colPrefix[j] = next[j];
        rows.push(r);
        dfs(depth + 1);
        rows.pop();
        for (let j = 0; j < N; j++) colPrefix[j] = saved[j];
        if (aborted) return;
    }
}
dfs(0);

// Sort histogram keys numerically for display.
const histObj = {};
for (const k of [...hist.keys()].sort((a, b) => a - b)) histObj[k] = hist.get(k);

low.sort((a, b) => a.t - b.t);

// Full listing file: low squares with grids first, then all squares.
const L = [];
L.push(`Dictionary: CSW24 (${all.length.toLocaleString()} words)`);
L.push(`${N}-letter dead-end words: ${dead.length.toLocaleString()}`);
L.push(`Closed ${N}x${N} squares (rows & cols both dead-ends): ${count.toLocaleString()}${aborted ? ' (ABORTED at node cap)' : ''}`);
L.push(`continuation-play totals histogram (total: count): ${JSON.stringify(histObj)}`);
L.push('');
L.push(`=== squares with 0-4 continuation plays: ${low.length} ===`);
for (const { t, rs, cols } of low) {
    L.push('');
    L.push(`  [${t} play${t === 1 ? '' : 's'}] rows: ${rs.join(' / ')}  | cols: ${cols.join(' / ')}`);
    for (const r of rs) L.push(`      ${r.split('').join(' ')}`);
    const per = [...rs, ...cols].map(w => `${w}:${plays(w)}`).join('  ');
    L.push(`      ${per}`);
}
L.push('');
L.push(`=== all squares (rows / [plays])${fileTruncated ? ' — TRUNCATED at ' + MAX_LINES : ''} ===`);
L.push(...fileLines);
writeFileSync(join(__dirname, 'scratch-5letter-squares.txt'), L.join('\n') + '\n', 'utf-8');

// Console summary.
console.log(`Dictionary: CSW24 (${all.length.toLocaleString()} words)`);
console.log(`${N}-letter words: ${all.filter(w => w.length === N).length}`);
console.log(`${N}-letter dead-end words: ${dead.length}`);
console.log(`Closed ${N}x${N} squares: ${count.toLocaleString()}${aborted ? ' (ABORTED at node cap)' : ''}`);
console.log(`plays histogram: ${JSON.stringify(histObj)}`);
console.log(`squares with 0-4 plays: ${low.length}`);
for (const { t, rs } of low) console.log(`  [${t}] ${rs.join(' / ')}`);
console.log(`\nFull listing -> scripts/scratch-5letter-squares.txt${fileTruncated ? ' (truncated)' : ''}`);
