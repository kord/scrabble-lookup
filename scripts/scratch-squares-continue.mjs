// Scratch: closed word squares (rows AND cols from the dead-end sets) and how
// many "continuation plays" each leaves, where a continuation play = a longer
// CSW24 word that contains a square word with letters on BOTH sides (i.e. a
// dead-end word used as an interior substring -> you add tiles to both ends).
// Reports the closed squares with 0 or 1 total continuation plays.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, '..', 'data');
const DIFFS = join(DATA, 'csw-diffs');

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

function deadEnds(len) {
    const target = all.filter(w => w.length === len);
    const head = new Set(), tail = new Set();
    for (const w of all) if (w.length > len) { head.add(w.slice(0, len)); tail.add(w.slice(-len)); }
    return target.filter(w => !head.has(w) && !tail.has(w));
}

function prefixSet(words, n) {
    const s = new Set();
    for (const w of words) for (let l = 1; l <= n; l++) s.add(w.slice(0, l));
    return s;
}

// All squares with rows in rowWords and every column in colWords.
function allSquares(rowWords, colWords, n) {
    const colSet = new Set(colWords);
    const colPrefixSet = prefixSet(colWords, n);
    const colPrefix = new Array(n).fill('');
    const rows = [];
    const out = [];
    function dfs(depth) {
        if (depth === n) {
            for (let j = 0; j < n; j++) if (!colSet.has(colPrefix[j])) return;
            out.push([...rows]);
            return;
        }
        for (const r of rowWords) {
            const next = new Array(n);
            let ok = true;
            for (let j = 0; j < n; j++) {
                const np = colPrefix[j] + r[j];
                if (!colPrefixSet.has(np)) { ok = false; break; }
                next[j] = np;
            }
            if (!ok) continue;
            const saved = colPrefix.slice();
            for (let j = 0; j < n; j++) colPrefix[j] = next[j];
            rows.push(r);
            dfs(depth + 1);
            rows.pop();
            for (let j = 0; j < n; j++) colPrefix[j] = saved[j];
        }
    }
    dfs(0);
    return out;
}

// A longer word that contains `w` with letters on both sides. Since w is a
// dead-end (never a prefix/suffix of a longer word), every containing word
// qualifies automatically.
const usedInCache = new Map();
function usedIn(w) {
    if (usedInCache.has(w)) return usedInCache.get(w);
    const list = all.filter(x => x.length > w.length && x.includes(w));
    usedInCache.set(w, list);
    return list;
}

const L = [];
L.push(`Dictionary: CSW24 (${all.length.toLocaleString()} words)`);
L.push('');

for (const n of [3, 4]) {
    const dead = deadEnds(n);
    const squares = allSquares(dead, dead, n);

    // For each square: columns are the transposed words; total continuations =
    // sum of usedIn() over all row instances + all column instances.
    const scored = squares.map((rows) => {
        const cols = [];
        for (let j = 0; j < n; j++) cols.push(rows.map(r => r[j]).join(''));
        const instances = [...rows, ...cols];
        const total = instances.reduce((s, w) => s + usedIn(w).length, 0);
        return { rows, cols, total };
    });

    const hist = {};
    for (const s of scored) hist[s.total] = (hist[s.total] ?? 0) + 1;

    const low = scored.filter(s => s.total <= 4).sort((a, b) => a.total - b.total);

    L.push(`########## ${n}-LETTER CLOSED SQUARES (rows & cols both dead-ends) ##########`);
    L.push(`closed squares: ${squares.length}`);
    L.push(`continuation-play totals histogram (total: count): ${JSON.stringify(hist)}`);
    L.push(`squares with 0-4 continuation plays: ${low.length}`);
    for (const s of low) {
        const symmetric = s.cols.every((c, j) => c === s.rows[j]);
        L.push('');
        L.push(`  [${s.total} play${s.total === 1 ? '' : 's'}]${symmetric ? ' [symmetric]' : ''}  rows: ${s.rows.join(' / ')}`);
        for (const r of s.rows) L.push(`      ${r.split('').join(' ')}`);
        const perInstance = [...s.rows.map(w => ({ w, dir: 'row' })), ...s.cols.map(w => ({ w, dir: 'col' }))]
            .map(({ w, dir }) => `${w}(${dir}:${usedIn(w).length})`).join('  ');
        L.push(`      ${perInstance}`);
        const cont = [...new Set([...s.rows, ...s.cols].flatMap(w => usedIn(w)))].sort();
        if (cont.length) L.push(`      continuation words: ${cont.join(', ')}`);
    }
    L.push('');
}

writeFileSync(join(__dirname, 'scratch-squares-continue.txt'), L.join('\n') + '\n', 'utf-8');
console.log(L.join('\n'));
