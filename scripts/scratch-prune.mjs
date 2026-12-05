// Scratch: geometric + dictionary pruning of the shape space.
//
// A run whose first cell sits on the bbox edge can only be extended *before* it,
// so the run would be the SUFFIX of the new word  => it needs "no word of length
// L+1..L+7 ends with it" (noSuffixExt). The other end needs noPrefixExt.
//   (My earlier buildRuns had these two swapped. Harmless for solid rectangles,
//    where every run spans the full side and needs both; fatal for holes.)
//
// Length-1 runs are the killer: a lone letter on the bbox edge means a play just
// outside the box forms a 2..8 letter word with that letter word-final (or
// word-initial). So the letter must never be word-final / word-initial.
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
const ALPHA = [...'abcdefghijklmnopqrstuvwxyz'];

// sets of words / letters that cannot be extended past either end
const pre = new Map(), suf = new Map();
function buildExtSets(L) {
    if (pre.has(L)) return;
    const sp = new Set(), ss = new Set();
    for (const w of wordSet) if (w.length > L && w.length <= L + 7) { sp.add(w.slice(0, L)); ss.add(w.slice(w.length - L)); }
    if (L === 1) {
        pre.set(1, new Set(ALPHA.filter(ch => !sp.has(ch))));
        suf.set(1, new Set(ALPHA.filter(ch => !ss.has(ch))));
    } else {
        const all = wordsOf(L);
        pre.set(L, new Set(all.filter(w => !sp.has(w))));
        suf.set(L, new Set(all.filter(w => !ss.has(w))));
    }
}
for (let L = 1; L <= 9; L++) buildExtSets(L);

// allowed dict for a run: mode 0=any, 1=noPrefixExt, 2=noSuffixExt, 3=both
const allowedCache = new Map();
function allowed(L, mode) {
    if (L === 1) {
        let s = new Set(ALPHA);
        if (mode & 1) s = new Set([...s].filter(x => pre.get(1).has(x)));
        if (mode & 2) s = new Set([...s].filter(x => suf.get(1).has(x)));
        return s;
    }
    const key = L + ':' + mode;
    if (allowedCache.has(key)) return allowedCache.get(key);
    let arr = wordsOf(L);
    if (mode & 1) arr = arr.filter(w => pre.get(L).has(w));
    if (mode & 2) arr = arr.filter(w => suf.get(L).has(w));
    allowedCache.set(key, arr);
    return arr;
}

const out = [];
out.push('=== the tiny sets that do the pruning ===');
out.push(`letters never word-initial  (len 2..8): ${[...pre.get(1)].join('') || 'NONE'}`);
out.push(`letters never word-final    (len 2..8): ${[...suf.get(1)].join('') || 'NONE'}`);
for (let L = 2; L <= 5; L++) {
    out.push(`len ${L}: words=${String(wordsOf(L).length).padStart(6)}  noPrefixExt=${String(allowed(L, 1).length).padStart(6)}  noSuffixExt=${String(allowed(L, 2).length).padStart(6)}  both=${String(allowed(L, 3).length).padStart(6)}`);
}
out.push(`2-letter words usable at a left/top edge (noSuffixExt): ${allowed(2, 2).join(' ')}`);
out.push(`2-letter words usable at a right/bottom edge (noPrefixExt): ${allowed(2, 1).join(' ')}`);

// ---- shape sweep with propagation only (no isDead, no DFS) ---------------
function analyseShape(cellList) {
    const minR = Math.min(...cellList.map(x => x[0])), maxR = Math.max(...cellList.map(x => x[0]));
    const minC = Math.min(...cellList.map(x => x[1])), maxC = Math.max(...cellList.map(x => x[1]));
    const set = new Set(cellList.map(([r, c]) => `${r},${c}`));
    const runs = [];
    const collect = (line, horiz, lo, hi) => {
        if (line.length === 0) return;
        const L = line.length;
        const firstV = horiz ? line[0][1] : line[0][0];
        const lastV = horiz ? line[L - 1][1] : line[L - 1][0];
        let mode = 0;
        if (firstV === lo) mode |= 2;  // extend before => run is a suffix
        if (lastV === hi) mode |= 1;   // extend after  => run is a prefix
        runs.push({ cells: line, L, mode, allowed: allowed(L, mode) });
    };
    for (let r = minR; r <= maxR; r++) {
        const row = cellList.filter(x => x[0] === r).map(x => x[1]).sort((a, b) => a - b);
        let cur = [];
        for (const c of row) {
            if (cur.length && c !== cur[cur.length - 1] + 1) { collect(cur.map(cc => [r, cc]), true, minC, maxC); cur = []; }
            cur.push(c);
        }
        collect(cur.map(cc => [r, cc]), true, minC, maxC);
    }
    for (let c = minC; c <= maxC; c++) {
        const col = cellList.filter(x => x[1] === c).map(x => x[0]).sort((a, b) => a - b);
        let cur = [];
        for (const r of col) {
            if (cur.length && r !== cur[cur.length - 1] + 1) { collect(cur.map(rr => [rr, c]), false, minR, maxR); cur = []; }
            cur.push(r);
        }
        collect(cur.map(rr => [rr, c]), false, minR, maxR);
    }
    // reason for death, if any
    for (const run of runs) if (run.allowed.size === 0) return { ok: false, why: `run len ${run.L} mode ${run.mode} has no legal word` };
    // a cell alone in both directions can never be covered
    for (const [r, c] of cellList) {
        const h = set.has(`${r},${c - 1}`) || set.has(`${r},${c + 1}`);
        const v = set.has(`${r - 1},${c}`) || set.has(`${r + 1},${c}`);
        if (!h && !v) return { ok: false, why: 'orphan tile' };
    }
    return { ok: true, runs, minR, maxR, minC, maxC };
}

const boxes = [];
for (let h = 2; h <= 19; h++) for (let w = h; w <= 19; w++) if (h * w <= 19) boxes.push([h, w]);
const C = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
function* combos(arr, k) {
    if (k === 0) { yield []; return; }
    if (arr.length < k) return;
    const [head, ...rest] = arr;
    for (const tail of combos(rest, k - 1)) yield [head, ...tail];
    yield* combos(rest, k);
}

out.push('');
out.push('=== propagation only: how many shapes survive? ===');
out.push('box      candidates   survivors');
let total = 0, survivorsTotal = 0;
const t0 = Date.now();
const survivorList = [];
for (const [h, w] of boxes) {
    const all = [];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) all.push([r, c]);
    const area = h * w;
    const kMin = Math.max(0, area - 15), kMax = Math.min(4, area - 2);
    let cand = 0, surv = 0;
    for (let k = kMin; k <= kMax; k++) {
        for (const holes of combos(all, k)) {
            const holeSet = new Set(holes.map(([r, c]) => `${r},${c}`));
            const cellList = all.filter(([r, c]) => !holeSet.has(`${r},${c}`));
            const rs = cellList.map(x => x[0]), cs = cellList.map(x => x[1]);
            if (Math.min(...rs) !== 0 || Math.max(...rs) !== h - 1) continue;
            if (Math.min(...cs) !== 0 || Math.max(...cs) !== w - 1) continue;
            cand++;
            const a = analyseShape(cellList);
            if (a.ok) { surv++; if (survivorList.length < 400) survivorList.push({ h, w, cellList }); }
        }
    }
    total += cand; survivorsTotal += surv;
    out.push(`${h}x${w}`.padEnd(9) + String(cand).padStart(10) + String(surv).padStart(12));
}
out.push(`TOTAL`.padEnd(9) + String(total).padStart(10) + String(survivorsTotal).padStart(12));
out.push(`propagation time: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
out.push('');
out.push('first survivors (shapes that still need a real search):');
for (const s of survivorList.slice(0, 25)) {
    const lines = [];
    for (let r = 0; r < s.h; r++) {
        let line = '';
        for (let c = 0; c < s.w; c++) line += s.cellList.some(([rr, cc]) => rr === r && cc === c) ? '#' : '.';
        lines.push(line);
    }
    out.push(`   ${s.h}x${s.w}: ${lines.join(' / ')}`);
}
const text = out.join('\n');
writeFileSync(join(__dirname, 'scratch-prune.txt'), text + '\n', 'utf-8');
console.log(text);
