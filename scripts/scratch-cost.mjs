// Scratch: cost model for the "smallest stalemate" sweep.
// Measures the real cost of ONE exact deadness test (existsMove) and the size of
// the dictionaries involved, so the sweep's feasibility can be computed instead
// of guessed.
import { readFileSync, readdirSync, existsSync } from 'fs';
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

// dictionary sizes relevant to the sweep
const rows = [];
for (let L = 2; L <= 9; L++) {
    const seenPre = new Set(), seenSuf = new Set();
    for (const w of wordSet) if (w.length > L && w.length <= L + 7) {
        seenPre.add(w.slice(0, L)); seenSuf.add(w.slice(w.length - L));
    }
    const all = wordsOf(L);
    const noPre = all.filter(w => !seenPre.has(w)).length;
    const noSuf = all.filter(w => !seenSuf.has(w)).length;
    const hard = all.filter(w => !seenPre.has(w) && !seenSuf.has(w)).length;
    rows.push(`${String(L).padStart(2)} | ${String(all.length).padStart(6)} | ${String(noPre).padStart(6)} | ${String(noSuf).padStart(6)} | ${String(hard).padStart(6)}`);
}

// ---- exact move enumerator, instrumented --------------------------------
let spanCount = 0, wordScan = 0;
function wordsMatching(L, fixed) {
    const out = [];
    outer: for (const w of wordsOf(L)) {
        wordScan++;
        for (const [i, ch] of fixed) if (w[i] !== ch) continue outer;
        out.push(w);
    }
    return out;
}
function boardValid(cells) {
    const byRow = new Map(), byCol = new Map();
    for (const [k, ch] of cells) {
        const [r, c] = k.split(',').map(Number);
        if (!byRow.has(r)) byRow.set(r, []); byRow.get(r).push([c, ch]);
        if (!byCol.has(c)) byCol.set(c, []); byCol.get(c).push([r, ch]);
    }
    const covered = new Set();
    const checkLine = (arr, key) => {
        arr.sort((x, y) => x[0] - y[0]);
        let i = 0;
        while (i < arr.length) {
            let j = i, w = '';
            while (j < arr.length && (j === i || arr[j][0] === arr[j - 1][0] + 1)) { w += arr[j][1]; j++; }
            if (j - i >= 2) {
                if (!wordSet.has(w)) return false;
                for (let k = i; k < j; k++) covered.add(key(arr[k][0]));
            }
            i = j;
        }
        return true;
    };
    for (const [r, arr] of byRow) if (!checkLine(arr, (c) => `${r},${c}`)) return false;
    for (const [c, arr] of byCol) if (!checkLine(arr, (r) => `${r},${c}`)) return false;
    for (const k of cells.keys()) if (!covered.has(k)) return false;
    return true;
}
function existsMove(cells) {
    const coords = [...cells.keys()].map(k => k.split(',').map(Number));
    const minR = Math.min(...coords.map(x => x[0])) - 7, maxR = Math.max(...coords.map(x => x[0])) + 7;
    const minC = Math.min(...coords.map(x => x[1])) - 7, maxC = Math.max(...coords.map(x => x[1])) + 7;
    const scan = (positions, posKey) => {
        const n = positions.length;
        const letters = positions.map(p => cells.get(posKey(p)));
        let firstF = -1, lastF = -1;
        for (let i = 0; i < n; i++) if (letters[i] !== undefined) { if (firstF < 0) firstF = i; lastF = i; }
        if (firstF < 0) return false;
        for (let s = Math.max(0, firstF - 7); s <= lastF; s++) {
            if (s > 0 && letters[s - 1] !== undefined) continue;
            for (let e = s + 1; e < Math.min(n, lastF + 8); e++) {
                if (e + 1 < n && letters[e + 1] !== undefined) continue;
                let empties = 0, hasF = false;
                for (let i = s; i <= e; i++) { if (letters[i] === undefined) empties++; else hasF = true; }
                if (!hasF || empties < 1 || empties > 7) continue;
                const L = e - s + 1;
                if (L < 2) continue;
                spanCount++;
                const fixed = [];
                for (let i = s; i <= e; i++) if (letters[i] !== undefined) fixed.push([i - s, letters[i]]);
                for (const w of wordsMatching(L, fixed)) {
                    const trial = new Map(cells);
                    for (let i = s; i <= e; i++) if (letters[i] === undefined) trial.set(posKey(positions[i]), w[i - s]);
                    if (boardValid(trial)) return true;
                }
            }
        }
        return false;
    };
    for (let r = minR; r <= maxR; r++) {
        const positions = []; for (let c = minC; c <= maxC; c++) positions.push(c);
        if (scan(positions, (c) => `${r},${c}`)) return true;
    }
    for (let c = minC; c <= maxC; c++) {
        const positions = []; for (let r = minR; r <= maxR; r++) positions.push(r);
        if (scan(positions, (r) => `${r},${c}`)) return true;
    }
    return false;
}

const mk = (rowsArr) => {
    const m = new Map();
    rowsArr.forEach((w, r) => { for (let c = 0; c < w.length; c++) m.set(`${r},${c}`, w[c]); });
    return m;
};
const dead4 = mk(['awfy', 'whoa', 'foxy', 'yays']);
const live4 = mk(['awfy', 'whoa', 'foxy', 'yayz'.replace('z', 's')]); // likely not a valid board, just for timing

const bench = (cells, label) => {
    spanCount = 0; wordScan = 0;
    const t = process.hrtime.bigint();
    const hasMove = existsMove(cells);
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    return { label, hasMove, ms, spanCount, wordScan };
};

const results = [bench(dead4, '4x4 dead board (must scan everything)'), bench(live4, '4x4 altered board')];

const out = [];
out.push('dictionary sizes: len | words | no-pre-ext | no-suf-ext | hard (both)');
out.push(...rows);
out.push('');
out.push('one exact deadness test (existsMove):');
for (const r of results) {
    out.push(`  ${r.label}: moveFound=${r.hasMove}  ${r.ms.toFixed(1)} ms  spans=${r.spanCount}  wordScans=${r.wordScan}`);
}
out.push('');
out.push('sweep size:');
const sweepRows = [];
let totalRaw = 0;
const boxes = [];
for (let h = 2; h <= 19; h++) for (let w = h; w <= 19; w++) if (h * w <= 19) boxes.push([h, w]);
const C = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
for (const [h, w] of boxes) {
    const A = h * w;
    const kMin = Math.max(0, A - 15), kMax = Math.min(4, A - 2);
    let n = 0;
    for (let k = kMin; k <= kMax; k++) n += C(A, k);
    totalRaw += n;
    sweepRows.push(`  ${h}x${w} (area ${A}): ${n} hole-sets`);
}
out.push(...sweepRows);
out.push(`  total candidate shapes: ${totalRaw}`);
const perCall = results[0].ms;
out.push('');
out.push(`if every shape needed only ONE full deadness test at ${perCall.toFixed(1)} ms:`);
out.push(`  ${totalRaw} x ${perCall.toFixed(1)} ms = ${(totalRaw * perCall / 1000).toFixed(0)} s  (best case, and that is just the leaf test)`);
out.push(`  but each shape needs one test per complete word assignment - that count is unbounded (thousands+),`);
out.push(`  so the real figure is ${(totalRaw * perCall / 1000).toFixed(0)} s x (solutions per shape) - infeasible.`);
console.log(out.join('\n'));
