// Single reproducibility pipeline for the low-tile Scrabble stalemate data.
//
// Run from scratch:
//   node scripts/stalemate-pipeline.mjs
//
// Stages:
//   1. Load CSW24 (CSW22 + data/csw-diffs) and compute lexicon "dead word" stats.
//   2. Exhaustive small-shape sweep: bbox area <= 22, tiles <= 13, holes <= 12.
//   3. Dense-shape sweep: bbox area <= 22, tiles <= 15, holes <= 4
//      (recovers the 14- and 15-tile boards from the earlier dense sweep).
//   4. Solid 4x4 census: enumerate all 29 dead solid 4x4 boards.
//   5. Analyze every discovered dead board: symmetry, buildability, inventory,
//      optimal-blank minimum score, best build sequence, and end-of-game values.
//   6. Write large result files to stalemate-results/ for manual inspection.
//
// Options:
//   --out=<dir>      output directory (default: stalemate-results)
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const DATA = join(ROOT, 'data');
const DIFFS = join(DATA, 'csw-diffs');
const ARGS = process.argv.slice(2);
const OUT_ARG = ARGS.find((a) => a.startsWith('--out='));
const OUT = OUT_ARG ? OUT_ARG.slice('--out='.length) : join(ROOT, 'stalemate-results');

const DIST = { a: 9, b: 2, c: 2, d: 4, e: 12, f: 2, g: 3, h: 2, i: 9, j: 1, k: 1, l: 4, m: 2, n: 6, o: 8, p: 2, q: 1, r: 6, s: 4, t: 6, u: 4, v: 2, w: 2, x: 1, y: 2, z: 1 };
const VAL = { a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3, n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10 };
const BLANKS = 2;
const ALPHA = [...'abcdefghijklmnopqrstuvwxyz'];

const TW = new Set(['0,0', '0,7', '0,14', '7,0', '7,14', '14,0', '14,7', '14,14']);
const DW = new Set(['1,1', '2,2', '3,3', '4,4', '10,10', '11,11', '12,12', '13,13', '1,13', '2,12', '3,11', '4,10', '13,1', '12,2', '11,3', '10,4', '7,7']);
const TL = new Set(['1,5', '1,9', '5,1', '5,5', '5,9', '5,13', '9,1', '9,5', '9,9', '9,13', '13,5', '13,9']);
const DL = new Set(['0,3', '0,11', '2,6', '2,8', '3,0', '3,7', '3,14', '6,2', '6,6', '6,8', '6,12', '7,3', '7,11', '8,2', '8,6', '8,8', '8,12', '11,0', '11,7', '11,14', '12,6', '12,8', '14,3', '14,11']);
const TRANSFORMS = [
    (r, c) => [r, c], (r, c) => [c, -r], (r, c) => [-r, -c], (r, c) => [-c, r],
    (r, c) => [r, -c], (r, c) => [-r, c], (r, c) => [c, r], (r, c) => [-c, -r],
];
const classOf = (r, c) => {
    const k = `${r},${c}`;
    return TW.has(k) ? 'TW' : DW.has(k) ? 'DW' : TL.has(k) ? 'TL' : DL.has(k) ? 'DL' : '';
};
const popcount = (x) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };
const human = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m${String(s % 60).padStart(2, '0')}s`;
};

function writeJson(name, obj) {
    writeFileSync(join(OUT, name), JSON.stringify(obj, null, 2) + '\n', 'utf-8');
}
function writeNdjson(name, rows) {
    writeFileSync(join(OUT, name), rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''), 'utf-8');
}
function writeText(name, text) {
    writeFileSync(join(OUT, name), text.endsWith('\n') ? text : text + '\n', 'utf-8');
}
function sha256File(path) {
    return createHash('sha256').update(readFileSync(path)).digest('hex');
}

// ---------------------------------------------------------------- lexicon
function readList(path) {
    return readFileSync(path, 'utf-8').split(/\r?\n/).map((w) => w.trim().toLowerCase()).filter(Boolean);
}

mkdirSync(OUT, { recursive: true });

let wordSet, byLen, wordsOf, lexStats, diffInfo, lexiconMeta;

function loadLexicon() {
    const csw22 = readList(join(DATA, 'CSW22.txt'));
    wordSet = new Set(csw22);
    diffInfo = [];
    if (existsSync(DIFFS)) {
        for (const f of readdirSync(DIFFS).filter((f) => /\.(added|removed)\.txt$/i.test(f)).sort()) {
            const removing = /\.removed\.txt$/i.test(f);
            const list = readList(join(DIFFS, f));
            for (const w of list) removing ? wordSet.delete(w) : wordSet.add(w);
            diffInfo.push({ file: f, action: removing ? 'removed' : 'added', lines: list.length });
        }
    }
    byLen = new Map();
    for (const w of wordSet) {
        if (!byLen.has(w.length)) byLen.set(w.length, []);
        byLen.get(w.length).push(w);
    }
    wordsOf = (L) => byLen.get(L) || [];

    const weakDead = (L) => {
        const seen = new Set();
        for (const w of wordsOf(L + 1)) { seen.add(w.slice(0, L)); seen.add(w.slice(w.length - L)); }
        return new Set(wordsOf(L).filter((w) => !seen.has(w)));
    };
    const hardDead = (L) => {
        const seen = new Set();
        for (const w of wordSet) if (w.length > L && w.length <= L + 7) {
            seen.add(w.slice(0, L));
            seen.add(w.slice(w.length - L));
        }
        return new Set(wordsOf(L).filter((w) => !seen.has(w)));
    };
    lexStats = [];
    for (let L = 2; L <= 7; L++) {
        const wd = weakDead(L);
        const hd = hardDead(L);
        lexStats.push({
            length: L,
            words: wordsOf(L).length,
            weakDead: wd.size,
            hardDead: hd.size,
            hardDeadWords: [...hd].sort(),
        });
    }
    lexiconMeta = {
        totalWords: wordSet.size,
        csw22Words: csw22.length,
        diffs: diffInfo,
        inputHashes: {
            'CSW22.txt': sha256File(join(DATA, 'CSW22.txt')),
            ...Object.fromEntries(diffInfo.map((d) => [d.file, sha256File(join(DIFFS, d.file))])),
        },
    };
}

loadLexicon();

// ---------------------------------------------------------------- board helpers
const rowsKey = (rows) => rows.join('/');
const rowsFromKey = (key) => key.split('/');
const transposeRows = (rows) => {
    const H = rows.length;
    const W = Math.max(...rows.map((r) => r.length));
    const out = [];
    for (let c = 0; c < W; c++) {
        let s = '';
        for (let r = 0; r < H; r++) s += rows[r][c] ?? '.';
        out.push(s);
    }
    return out;
};
const isSymmetric = (rows) => {
    const t = transposeRows(rows);
    return t.length === rows.length && t.every((row, i) => row === rows[i]);
};
const rowsToCells = (rows) => {
    const cells = [];
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
        const ch = rows[r][c];
        if (ch && ch !== '.') cells.push({ r, c, ch });
    }
    return cells;
};
const rowsToMap = (rows) => {
    const m = new Map();
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
        const ch = rows[r][c];
        if (ch && ch !== '.') m.set(`${r},${c}`, ch);
    }
    return m;
};
const gridRowsFromMap = (boardMap, h, w) => {
    const out = [];
    for (let r = 0; r < h; r++) {
        let line = '';
        for (let c = 0; c < w; c++) line += boardMap.get(`${r},${c}`) ?? '.';
        out.push(line);
    }
    return out;
};
const squareName = (r, c) => `${String.fromCharCode(65 + r)}${c + 1}`;
const rowsWords = (rows) => {
    const out = [];
    const H = rows.length, W = Math.max(...rows.map((r) => r.length));
    for (let r = 0; r < H; r++) for (const part of (rows[r] || '').split('.')) if (part.length >= 2) out.push({ dir: 'row', at: r, word: part });
    for (let c = 0; c < W; c++) {
        let s = '';
        for (let r = 0; r <= H; r++) {
            const ch = r < H ? (rows[r][c] && rows[r][c] !== '.' ? rows[r][c] : '') : '';
            if (ch) s += ch; else { if (s.length >= 2) out.push({ dir: 'col', at: c, word: s }); s = ''; }
        }
    }
    return out;
};

// ------------------------------------------------- exact move enumerator (1..7)
function boardValid(cells) {
    const byRow = new Map(), byCol = new Map();
    for (const [k, ch] of cells) {
        const [r, c] = k.split(',').map(Number);
        if (!byRow.has(r)) byRow.set(r, []);
        byRow.get(r).push([c, ch]);
        if (!byCol.has(c)) byCol.set(c, []);
        byCol.get(c).push([r, ch]);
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

const matchCache = new Map();
function wordsMatching(L, fixed) {
    const sig = L + '|' + fixed.map(([i, ch]) => i + ch).join('');
    let out = matchCache.get(sig);
    if (out) return out;
    out = [];
    outer: for (const w of wordsOf(L)) {
        for (const [i, ch] of fixed) if (w[i] !== ch) continue outer;
        out.push(w);
    }
    matchCache.set(sig, out);
    return out;
}

function existsMove(cells) {
    const coords = [...cells.keys()].map((k) => k.split(',').map(Number));
    if (!coords.length) return false;
    const minR = Math.min(...coords.map((x) => x[0])) - 7, maxR = Math.max(...coords.map((x) => x[0])) + 7;
    const minC = Math.min(...coords.map((x) => x[1])) - 7, maxC = Math.max(...coords.map((x) => x[1])) + 7;
    const scan = (positions, posKey) => {
        const n = positions.length;
        const letters = positions.map((p) => cells.get(posKey(p)));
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
        const positions = [];
        for (let c = minC; c <= maxC; c++) positions.push(c);
        if (scan(positions, (c) => `${r},${c}`)) return true;
    }
    for (let c = minC; c <= maxC; c++) {
        const positions = [];
        for (let r = minR; r <= maxR; r++) positions.push(r);
        if (scan(positions, (r) => `${r},${c}`)) return true;
    }
    return false;
}

// ---------------------------------------------------------------- shape solver
const pre = new Map(), suf = new Map();
const allowedCache = new Map();
function initShapeSolver() {
    pre.clear(); suf.clear(); allowedCache.clear();
    for (let L = 1; L <= 15; L++) {
        const sp = new Set(), ss = new Set();
        for (const w of wordSet) if (w.length > L && w.length <= L + 7) {
            sp.add(w.slice(0, L));
            ss.add(w.slice(w.length - L));
        }
        if (L === 1) {
            pre.set(1, new Set(ALPHA.filter((ch) => !sp.has(ch))));
            suf.set(1, new Set(ALPHA.filter((ch) => !ss.has(ch))));
        } else {
            const all = wordsOf(L);
            pre.set(L, new Set(all.filter((w) => !sp.has(w))));
            suf.set(L, new Set(all.filter((w) => !ss.has(w))));
        }
    }
}
function allowed(L, mode) {
    if (L === 1) {
        let s = new Set(ALPHA);
        if (mode & 1) s = new Set([...s].filter((x) => pre.get(1).has(x)));
        if (mode & 2) s = new Set([...s].filter((x) => suf.get(1).has(x)));
        return [...s];
    }
    const key = L + ':' + mode;
    if (!allowedCache.has(key)) {
        let arr = wordsOf(L);
        if (mode & 1) arr = arr.filter((w) => pre.get(L).has(w));
        if (mode & 2) arr = arr.filter((w) => suf.get(L).has(w));
        allowedCache.set(key, arr);
    }
    return allowedCache.get(key);
}

function buildShape(cellList) {
    const minR = Math.min(...cellList.map((x) => x[0])), maxR = Math.max(...cellList.map((x) => x[0]));
    const minC = Math.min(...cellList.map((x) => x[1])), maxC = Math.max(...cellList.map((x) => x[1]));
    const set = new Set(cellList.map(([r, c]) => `${r},${c}`));
    const runs = [], hRun = new Map(), vRun = new Map();
    const collect = (line, horiz, lo, hi) => {
        const L = line.length;
        const firstV = horiz ? line[0][1] : line[0][0];
        const lastV = horiz ? line[L - 1][1] : line[L - 1][0];
        let mode = 0;
        if (firstV === lo) mode |= 2;
        if (lastV === hi) mode |= 1;
        const idx = runs.length;
        runs.push({ cells: line, L, mode, horiz, idx, dict: allowed(L, mode) });
        for (const [r, c] of line) (horiz ? hRun : vRun).set(`${r},${c}`, idx);
    };
    for (let r = minR; r <= maxR; r++) {
        const row = cellList.filter((x) => x[0] === r).map((x) => x[1]).sort((a, b) => a - b);
        let cur = [];
        for (const c of row) {
            if (cur.length && c !== cur[cur.length - 1] + 1) { collect(cur.map((cc) => [r, cc]), true, minC, maxC); cur = []; }
            cur.push(c);
        }
        if (cur.length) collect(cur.map((cc) => [r, cc]), true, minC, maxC);
    }
    for (let c = minC; c <= maxC; c++) {
        const col = cellList.filter((x) => x[1] === c).map((x) => x[0]).sort((a, b) => a - b);
        let cur = [];
        for (const r of col) {
            if (cur.length && r !== cur[cur.length - 1] + 1) { collect(cur.map((rr) => [rr, c]), false, minR, maxR); cur = []; }
            cur.push(r);
        }
        if (cur.length) collect(cur.map((rr) => [rr, c]), false, minR, maxR);
    }
    for (const run of runs) {
        if (run.L >= 2 && run.dict.length === 0) return { impossible: true };
        if (run.L === 1 && run.mode !== 0 && run.dict.length === 0) return { impossible: true };
    }
    for (const [r, c] of cellList) {
        const hasH = set.has(`${r},${c - 1}`) || set.has(`${r},${c + 1}`);
        const hasV = set.has(`${r - 1},${c}`) || set.has(`${r + 1},${c}`);
        if (!hasH && !hasV) return { impossible: true };
    }
    const wordRuns = runs.filter((x) => x.L >= 2);
    const localOf = new Map();
    wordRuns.forEach((r, i) => localOf.set(r.idx, i));
    const cross = Array.from({ length: wordRuns.length }, () => []);
    const byCell = new Map();
    wordRuns.forEach((run, i) => run.cells.forEach(([r, c], pos) => {
        const k = `${r},${c}`;
        if (!byCell.has(k)) byCell.set(k, []);
        byCell.get(k).push([i, pos]);
    }));
    for (const [, lst] of byCell) {
        if (lst.length === 2) {
            const [[i, pi], [j, pj]] = lst;
            cross[i].push([j, pi, pj]);
            cross[j].push([i, pj, pi]);
        }
    }
    const contrib = (k, horiz) => {
        if (!set.has(k)) return { kind: 'none' };
        const g = (horiz ? hRun : vRun).get(k);
        if (runs[g].L >= 2) return { kind: 'word', local: localOf.get(g) };
        const perp = (horiz ? vRun : hRun).get(k);
        return { kind: 'letter', cell: k, local: localOf.get(perp) };
    };
    const frontier = [];
    for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) {
        if (set.has(`${r},${c}`)) continue;
        const hL = contrib(`${r},${c - 1}`, true);
        const hR = contrib(`${r},${c + 1}`, true);
        const vU = contrib(`${r - 1},${c}`, false);
        const vD = contrib(`${r + 1},${c}`, false);
        if (hL.kind === 'none' && hR.kind === 'none' && vU.kind === 'none' && vD.kind === 'none') continue;
        const deps = new Set();
        for (const x of [hL, hR, vU, vD]) if (x.kind !== 'none') deps.add(x.local);
        frontier.push({ hL, hR, vU, vD, deps: [...deps] });
    }
    return { runs, wordRuns, cross, frontier, minR, maxR, minC, maxC };
}

function solveShape(cellList, { budget = 3_000_000, collectAll = false, maxFound = 500 } = {}) {
    const sh = buildShape(cellList);
    if (sh.impossible) return { status: 'impossible', nodes: 0, leaves: 0 };
    const { wordRuns, cross, frontier } = sh;
    const N = wordRuns.length;
    const domains = wordRuns.map((r) => r.dict);
    const assign = new Array(N).fill(null);
    const letters = new Map();
    const remDeps = frontier.map((f) => f.deps.length);
    const byRun = new Map();
    frontier.forEach((f, fi) => {
        for (const d of f.deps) {
            if (!byRun.has(d)) byRun.set(d, []);
            byRun.get(d).push(fi);
        }
    });
    let nodes = 0, truncated = false, dead = null, leaves = 0;
    const found = [];
    const text = (c) => c.kind === 'none' ? '' : c.kind === 'word' ? assign[c.local] : letters.get(c.cell);
    const admits = (f) => {
        const hl = text(f.hL), hr = text(f.hR), vu = text(f.vU), vd = text(f.vD);
        const needH = f.hL.kind !== 'none' || f.hR.kind !== 'none';
        const needV = f.vU.kind !== 'none' || f.vD.kind !== 'none';
        for (const x of ALPHA) {
            if (needH && !wordSet.has(hl + x + hr)) continue;
            if (needV && !wordSet.has(vu + x + vd)) continue;
            return true;
        }
        return false;
    };
    const complete = () => {
        const cells = new Map(letters);
        if (cells.size !== cellList.length) return;
        if (!boardValid(cells)) return;
        leaves++;
        if (!existsMove(cells)) {
            if (!dead) dead = cells;
            if (collectAll) found.push(new Map(cells));
        }
    };
    const dfs = () => {
        if ((dead && !collectAll) || truncated) return;
        if (++nodes > budget) { truncated = true; return; }
        let best = -1, bestLen = Infinity;
        for (let i = 0; i < N; i++) if (assign[i] === null && domains[i].length < bestLen) { best = i; bestLen = domains[i].length; }
        if (best < 0) { complete(); return; }
        const run = wordRuns[best];
        for (const w of domains[best]) {
            assign[best] = w;
            const added = [];
            for (let p = 0; p < run.cells.length; p++) {
                const [r, c] = run.cells[p];
                const k = `${r},${c}`;
                if (!letters.has(k)) { letters.set(k, w[p]); added.push(k); }
            }
            let ok = true, touched = null;
            for (const [j, pi, pj] of cross[best]) {
                if (assign[j] !== null) continue;
                const ch = w[pi];
                const nd = domains[j].filter((x) => x[pj] === ch);
                if (nd.length === 0) { ok = false; break; }
                if (nd.length < domains[j].length) { (touched || (touched = [])).push([j, domains[j]]); domains[j] = nd; }
            }
            let didFrontier = false;
            if (ok) {
                const list = byRun.get(best);
                if (list) {
                    didFrontier = true;
                    for (const fi of list) {
                        if (--remDeps[fi] === 0 && admits(frontier[fi])) ok = false;
                    }
                }
            }
            if (ok) dfs();
            if (didFrontier) for (const fi of byRun.get(best)) remDeps[fi]++;
            if (touched) for (let s = touched.length - 1; s >= 0; s--) domains[touched[s][0]] = touched[s][1];
            assign[best] = null;
            for (const k of added) letters.delete(k);
            if ((dead && !collectAll) || truncated || found.length >= maxFound) return;
        }
    };
    dfs();
    return { status: dead ? 'DEAD' : truncated ? 'truncated' : 'live', nodes, leaves, board: dead, found, exhausted: !truncated };
}

function* combos(arr, k) {
    if (k === 0) { yield []; return; }
    if (arr.length < k) return;
    const [head, ...rest] = arr;
    for (const tail of combos(rest, k - 1)) yield [head, ...tail];
    yield* combos(rest, k);
}
const binom = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };

function runShapeSweep({ label, maxArea, maxTiles, maxHoles, budget = 3_000_000 }) {
    const t0 = Date.now();
    const progressMs = Number(process.env.PROGRESS_MS ?? 10000);
    const slowShapeMs = Number(process.env.SLOW_SHAPE_MS ?? 2000);
    const deadlineSec = Number(process.env.DEADLINE_S ?? 0);
    const deadline = deadlineSec > 0 ? t0 + deadlineSec * 1000 : Infinity;
    const maxFound = 5000;

    const boxes = [];
    for (let h = 2; h <= maxArea; h++) for (let w = h; w <= maxArea; w++) {
        if (h * w > maxArea) continue;
        boxes.push([h, w]);
    }
    const plan = boxes.map(([h, w]) => {
        const area = h * w;
        const kMin = Math.max(0, area - maxTiles);
        const kMax = Math.min(maxHoles, area - 2);
        let total = 0;
        for (let k = kMin; k <= kMax; k++) total += binom(area, k);
        return { h, w, area, kMin, kMax, total };
    });
    const grandTotal = plan.reduce((s, p) => s + p.total, 0);

    const logLines = [];
    const log = (line) => { logLines.push(line); console.log(line); };
    log(`=== ${label} shape sweep: tiles<=${maxTiles}, bbox area<=${maxArea}, holes<=${maxHoles} ===`);
    log(`boxes: ${boxes.length} | hole-sets: ${grandTotal.toLocaleString()} | budget: ${budget.toLocaleString()} nodes/shape`);
    log(`started: ${new Date(t0).toISOString()}`);

    let combosDone = 0, lastTick = t0, currentLabel = 'starting';
    let cand = 0, surv = 0, deadN = 0, truncN = 0, maxNodes = 0, leavesTotal = 0, timeUp = false;
    const deadShapes = [];
    const survivorRecords = [];
    const boxStats = [];

    const tick = (force) => {
        const now = Date.now();
        if (!force && now - lastTick < progressMs) return;
        lastTick = now;
        const elapsed = now - t0;
        const pct = grandTotal ? (100 * combosDone) / grandTotal : 0;
        const rate = combosDone / Math.max(0.001, elapsed / 1000);
        const eta = rate > 0 ? ((grandTotal - combosDone) / rate) * 1000 : 0;
        log(`[${human(elapsed)}] ${pct.toFixed(2)}% ${combosDone.toLocaleString()}/${grandTotal.toLocaleString()} | ${currentLabel} | cand=${cand.toLocaleString()} surv=${surv.toLocaleString()} dead=${deadN} trunc=${truncN} | ${rate.toFixed(0)}/s | eta ${human(eta)}`);
    };
    tick(true);

    for (const p of plan) {
        if (timeUp) break;
        const { h, w, area, kMin, kMax } = p;
        const all = [];
        for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) all.push([r, c]);
        let bc = 0, bs = 0, bDead = 0, bTrunc = 0;
        const boxStart = Date.now();
        for (let k = kMin; k <= kMax; k++) {
            if (timeUp) break;
            currentLabel = `${h}x${w} k=${k} (${area - k} tiles)`;
            for (const holes of combos(all, k)) {
                combosDone++;
                if ((combosDone & 63) === 0 && Date.now() > deadline) { timeUp = true; break; }
                if ((combosDone & 255) === 0) tick(false);
                const holeSet = new Set(holes.map(([r, c]) => `${r},${c}`));
                const cellList = all.filter(([r, c]) => !holeSet.has(`${r},${c}`));
                const rs = cellList.map((x) => x[0]), cs = cellList.map((x) => x[1]);
                if (Math.min(...rs) !== 0 || Math.max(...rs) !== h - 1) continue;
                if (Math.min(...cs) !== 0 || Math.max(...cs) !== w - 1) continue;
                cand++; bc++;
                const st = Date.now();
                const r = solveShape(cellList, { budget, collectAll: false });
                const ms = Date.now() - st;
                if (ms > slowShapeMs) {
                    const slowPic = [];
                    for (let rr = 0; rr < h; rr++) {
                        let line = '';
                        for (let cc = 0; cc < w; cc++) line += holeSet.has(`${rr},${cc}`) ? '.' : '#';
                        slowPic.push(line);
                    }
                    log(`  ! slow ${h}x${w} ${slowPic.join('/')} ${ms}ms nodes=${r.nodes ?? 0} leaves=${r.leaves ?? 0} -> ${r.status}`);
                }
                if (r.status === 'impossible') continue;
                const picRows = [];
                for (let rr = 0; rr < h; rr++) {
                    let line = '';
                    for (let cc = 0; cc < w; cc++) line += holeSet.has(`${rr},${cc}`) ? '.' : '#';
                    picRows.push(line);
                }
                surv++; bs++;
                maxNodes = Math.max(maxNodes, r.nodes || 0);
                leavesTotal += r.leaves || 0;
                const record = {
                    sweep: label, box: `${h}x${w}`, tiles: cellList.length, holes: k,
                    shape: picRows.join('/'), status: r.status, nodes: r.nodes ?? 0, leaves: r.leaves ?? 0,
                };
                if (r.status === 'truncated') {
                    truncN++; bTrunc++;
                    log(`  ? INCONCLUSIVE ${h}x${w} ${picRows.join('/')} nodes=${r.nodes}`);
                }
                if (r.status === 'DEAD') {
                    deadN++; bDead++;
                    const deadRows = gridRowsFromMap(r.board, h, w);
                    const validSelf = boardValid(r.board);
                    log(`  *** DEAD BOARD ${h}x${w} tiles=${cellList.length}: ${deadRows.join(' / ')}  [valid=${validSelf}]`);
                    deadShapes.push({
                        box: `${h}x${w}`, h, w, tiles: cellList.length, holes: k,
                        shape: picRows.join('/'), cellList: cellList.map((x) => [x[0], x[1]]),
                        firstBoardRows: deadRows, firstNodes: r.nodes, firstLeaves: r.leaves,
                        validSelf, allAssignments: [], collect: null,
                    });
                    record.deadBoardRows = deadRows;
                }
                survivorRecords.push(record);
            }
        }
        if (bc > 0) {
            const line = `  ${h}x${w}: candidates ${bc} survivors ${bs} dead ${bDead} trunc ${bTrunc} (${human(Date.now() - boxStart)})`;
            log(line);
            boxStats.push({ box: `${h}x${w}`, candidates: bc, survivors: bs, dead: bDead, inconclusive: bTrunc, ms: Date.now() - boxStart });
        }
        tick(true);
    }
    tick(true);

    // Enumerate all dead assignments for each dead shape (ALL=1 equivalent).
    const uniqueDeadMap = new Map();
    for (const shape of deadShapes) {
        const res = solveShape(shape.cellList, { budget, collectAll: true, maxFound });
        const boards = (res.found || []).map((bm) => gridRowsFromMap(bm, shape.h, shape.w));
        const uniq = [...new Set(boards.map(rowsKey))].sort();
        shape.allAssignments = uniq.map((key) => ({ key, rows: rowsFromKey(key) }));
        shape.collect = {
            status: res.status, nodes: res.nodes ?? 0, leaves: res.leaves ?? 0,
            count: uniq.length, exhausted: !!res.exhausted, maxFound,
        };
        log(`  shape ${shape.shape}: all assignments ${uniq.length} (${res.exhausted ? 'complete' : 'capped/budget'}; nodes ${res.nodes ?? 0}, leaves ${res.leaves ?? 0})`);
        for (const key of uniq) {
            if (!uniqueDeadMap.has(key)) uniqueDeadMap.set(key, {
                key, rows: rowsFromKey(key), box: shape.box, h: shape.h, w: shape.w,
                tiles: shape.tiles, holes: shape.holes, shape: shape.shape,
                firstFoundByShape: shape.firstBoardRows.join('/') === key,
            });
        }
    }
    const uniqueDeadBoards = [...uniqueDeadMap.values()].sort((a, b) => a.tiles - b.tiles || a.key.localeCompare(b.key));
    const elapsed = Date.now() - t0;
    const complete = !timeUp && truncN === 0;
    log('');
    log(`=== ${label} sweep summary ===`);
    log(`hole-sets generated: ${combosDone.toLocaleString()} / ${grandTotal.toLocaleString()} (${(100 * combosDone / Math.max(1, grandTotal)).toFixed(2)}%)`);
    log(`candidate shapes (tight bbox): ${cand}`);
    log(`surviving shapes (necessary conditions passed): ${surv}`);
    log(`inconclusive: ${truncN}   max DFS nodes: ${maxNodes}   leaves: ${leavesTotal}`);
    log(`dead shapes: ${deadN}   distinct dead boards: ${uniqueDeadBoards.length}`);
    log(`time: ${human(elapsed)}${timeUp ? '  *** DEADLINE REACHED - partial ***' : '  (complete)'}`);
    logLines.push(`finished: ${new Date().toISOString()}`);

    // Persist large sweep artifacts.
    writeText(`${label}-sweep.log`, logLines.join('\n'));
    writeNdjson(`${label}-sweep-survivors.ndjson`, survivorRecords);
    writeJson(`${label}-sweep.json`, {
        label, params: { maxArea, maxTiles, maxHoles, budget, maxFound },
        totals: {
            holeSets: grandTotal, holeSetsDone: combosDone, candidates: cand, survivors: surv,
            inconclusive: truncN, maxNodes, leaves: leavesTotal, deadShapes: deadN, distinctDeadBoards: uniqueDeadBoards.length,
        },
        complete, deadlineReached: timeUp, timeMs: elapsed, timeHuman: human(elapsed),
        boxes: boxStats,
        deadShapes: deadShapes.map((s) => ({
            box: s.box, tiles: s.tiles, holes: s.holes, shape: s.shape,
            firstBoardRows: s.firstBoardRows, validSelf: s.validSelf, firstNodes: s.firstNodes,
            firstLeaves: s.firstLeaves, allAssignments: s.allAssignments, collect: s.collect,
        })),
        deadBoards: uniqueDeadBoards,
        files: { log: `${label}-sweep.log`, survivors: `${label}-sweep-survivors.ndjson`, json: `${label}-sweep.json` },
    });
    return {
        totals: { holeSets: grandTotal, holeSetsDone: combosDone, candidates: cand, survivors: surv, inconclusive: truncN, maxNodes, leaves: leavesTotal, deadShapes: deadN, distinctDeadBoards: uniqueDeadBoards.length },
        complete, timeMs: elapsed, timeHuman: human(elapsed), boxes: boxStats, deadShapes, deadBoards: uniqueDeadBoards,
    };
}

// ---------------------------------------------------------------- board model / scoring
function buildModel(cells) {
    const N = cells.length;
    const bit = new Map(cells.map((x, i) => [`${x.r},${x.c}`, i]));
    const H = Math.max(...cells.map((x) => x.r)) + 1;
    const W = Math.max(...cells.map((x) => x.c)) + 1;
    const runsCache = new Map();
    const runsOfMask = (mask) => {
        if (runsCache.has(mask)) return runsCache.get(mask);
        const out = [];
        for (let r = 0; r < H; r++) {
            let cur = [];
            for (let c = 0; c <= W; c++) {
                const k = `${r},${c}`;
                const on = c < W && bit.has(k) && (mask & (1 << bit.get(k)));
                if (on) cur.push(bit.get(k));
                else { if (cur.length >= 2) out.push(cur); cur = []; }
            }
        }
        for (let c = 0; c < W; c++) {
            let cur = [];
            for (let r = 0; r <= H; r++) {
                const k = `${r},${c}`;
                const on = r < H && bit.has(k) && (mask & (1 << bit.get(k)));
                if (on) cur.push(bit.get(k));
                else { if (cur.length >= 2) out.push(cur); cur = []; }
            }
        }
        runsCache.set(mask, out);
        return out;
    };
    const ALL = (1 << N) - 1;
    const maskValid = (mask) => {
        for (const run of runsOfMask(mask)) {
            const w = run.map((k) => cells[k].ch).join('');
            if (!wordSet.has(w)) return false;
        }
        let cov = 0;
        for (const run of runsOfMask(mask)) for (const k of run) cov |= 1 << k;
        return (mask & ~cov) === 0;
    };
    const playsFrom = (mask) => {
        const res = new Set();
        const add = (list) => {
            let m = 0;
            for (const k of list) m |= 1 << k;
            if (m & mask) return;
            if (mask !== 0) {
                const touch = list.some((k) => {
                    const x = cells[k];
                    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => {
                        const kk = `${x.r + dr},${x.c + dc}`;
                        return bit.has(kk) && (mask & (1 << bit.get(kk)));
                    });
                });
                if (!touch) return;
            }
            res.add(m);
        };
        for (let r = 0; r < H; r++) {
            const line = [];
            for (let c = 0; c < W; c++) { const k = `${r},${c}`; if (bit.has(k)) line.push(bit.get(k)); }
            for (let a = 0; a < line.length; a++) for (let len = 1; len <= Math.min(7, line.length - a); len++) {
                const seg = line.slice(a, a + len);
                if (cells[seg[len - 1]].c - cells[seg[0]].c !== len - 1) continue;
                add(seg);
            }
        }
        for (let c = 0; c < W; c++) {
            const line = [];
            for (let r = 0; r < H; r++) { const k = `${r},${c}`; if (bit.has(k)) line.push(bit.get(k)); }
            for (let a = 0; a < line.length; a++) for (let len = 1; len <= Math.min(7, line.length - a); len++) {
                const seg = line.slice(a, a + len);
                if (cells[seg[len - 1]].r - cells[seg[0]].r !== len - 1) continue;
                add(seg);
            }
        }
        return [...res];
    };
    const trans = new Map([[0, []]]);
    const validCache = new Map([[0, true]]);
    const dist = new Map([[0, 0]]);
    const q = [0];
    const reachable = [];
    while (q.length) {
        const m = q.shift();
        reachable.push(m);
        for (const p of playsFrom(m)) {
            const nm = m | p;
            if (nm === m) continue;
            let v = validCache.get(nm);
            if (v === undefined) { v = maskValid(nm); validCache.set(nm, v); }
            if (!v) continue;
            if (!trans.has(nm)) { trans.set(nm, []); q.push(nm); dist.set(nm, dist.get(m) + 1); }
            trans.get(m).push({ next: nm, added: p & ~m });
        }
    }
    return {
        cells, N, ALL, runsOfMask, maskValid, trans, reachable, order: reachable,
        buildable: reachable.includes(ALL),
        fewestPlays: dist.has(ALL) ? dist.get(ALL) : null,
    };
}

function premiumAssignments(model) {
    const { cells, N } = model;
    const seen = new Map();
    for (const T of TRANSFORMS) {
        for (let anchor = 0; anchor < N; anchor++) {
            const [ar, ac] = T(cells[anchor].r, cells[anchor].c);
            const dr = 7 - ar, dc = 7 - ac;
            const cls = [], abs = [];
            let ok = true;
            for (let k = 0; k < N && ok; k++) {
                const [r, c] = T(cells[k].r, cells[k].c);
                const R = r + dr, C = c + dc;
                if (R < 0 || R > 14 || C < 0 || C > 14) { ok = false; break; }
                cls.push(classOf(R, C));
                abs.push({ R, C });
            }
            if (!ok) continue;
            const sig = cls.join(',') + '|' + anchor;
            if (!seen.has(sig)) seen.set(sig, { cls, abs, anchor });
        }
    }
    return [...seen.values()];
}

function blankSets(model) {
    const { cells } = model;
    const counts = {};
    for (const x of cells) counts[x.ch] = (counts[x.ch] || 0) + 1;
    const feasible = (set) => {
        const used = { ...counts };
        for (const k of set) used[cells[k].ch]--;
        return Object.entries(used).every(([ch, n]) => n <= (DIST[ch] ?? 0));
    };
    const out = [];
    if (feasible([])) out.push([]);
    for (let a = 0; a < cells.length; a++) {
        if (feasible([a])) out.push([a]);
        for (let b = a + 1; b < cells.length; b++) if (feasible([a, b])) out.push([a, b]);
    }
    return out;
}

function minScoreDp(model, prem, blanks) {
    const { N, ALL, trans, reachable, runsOfMask, cells } = model;
    const isBlank = new Uint8Array(N);
    for (const k of blanks) isBlank[k] = 1;
    const val = cells.map((x) => VAL[x.ch]);
    const letterMult = prem.cls.map((c) => c === 'DL' ? 2 : c === 'TL' ? 3 : 1);
    const wordMult = prem.cls.map((c) => c === 'DW' ? 2 : c === 'TW' ? 3 : 1);
    const scorePlay = (prev, next) => {
        const added = next & ~prev;
        let total = 0;
        for (const run of runsOfMask(next)) {
            let touches = false;
            for (const k of run) if (added & (1 << k)) { touches = true; break; }
            if (!touches) continue;
            let sum = 0, mult = 1;
            for (const k of run) {
                const isNew = (added & (1 << k)) !== 0;
                if (isNew) {
                    mult *= wordMult[k];
                    if (!isBlank[k]) sum += val[k] * letterMult[k];
                } else if (!isBlank[k]) {
                    sum += val[k];
                }
            }
            total += sum * mult;
        }
        if (popcount(added) === 7) total += 50;
        return total;
    };
    const dp = new Map();
    for (const t of trans.get(0) || []) {
        if (!(t.added & (1 << prem.anchor))) continue;
        const s = scorePlay(0, t.next);
        if (!dp.has(t.next) || dp.get(t.next) > s) dp.set(t.next, s);
    }
    for (const m of reachable) {
        if (!m || !dp.has(m)) continue;
        for (const t of trans.get(m) || []) {
            const s = dp.get(m) + scorePlay(m, t.next);
            if (!dp.has(t.next) || dp.get(t.next) > s) dp.set(t.next, s);
        }
    }
    return dp.has(ALL) ? dp.get(ALL) : null;
}

function rackDeduction(cells, blanks) {
    const blanked = {};
    for (const k of blanks) blanked[cells[k].ch] = (blanked[cells[k].ch] || 0) + 1;
    const pool = [];
    for (const ch of Object.keys(DIST)) {
        const onBoard = cells.filter((x) => x.ch === ch).length;
        const consumed = onBoard - (blanked[ch] || 0);
        for (let i = 0; i < DIST[ch] - consumed; i++) pool.push(VAL[ch]);
    }
    pool.sort((a, b) => b - a);
    return pool.slice(0, 14).reduce((s, v) => s + v, 0);
}

function analyseBuild(model, layout, blanks) {
    const { N, ALL, trans, order, runsOfMask, cells } = model;
    const isBlank = new Uint8Array(N);
    for (const k of blanks) isBlank[k] = 1;
    const letterMult = layout.cls.map((c) => c === 'DL' ? 2 : c === 'TL' ? 3 : 1);
    const wordMult = layout.cls.map((c) => c === 'DW' ? 2 : c === 'TW' ? 3 : 1);
    const scoreOf = (prev, next) => {
        const added = next & ~prev;
        const words = [];
        let total = 0;
        for (const run of runsOfMask(next)) {
            if (!run.some((k) => added & (1 << k))) continue;
            let sum = 0, mult = 1, txt = '';
            const contributions = [];
            for (const k of run) {
                const ch = cells[k].ch;
                txt += ch;
                const isNew = (added & (1 << k)) !== 0;
                const base = VAL[ch];
                const isB = isBlank[k] === 1;
                if (isNew) {
                    mult *= wordMult[k];
                    const value = isB ? 0 : base * letterMult[k];
                    if (!isB) sum += value;
                    contributions.push({ ch, base, value, isNew, isBlank: isB, letterMult: letterMult[k], wordMult: wordMult[k], cls: layout.cls[k] });
                } else {
                    const value = isB ? 0 : base;
                    if (!isB) sum += value;
                    contributions.push({ ch, base, value, isNew, isBlank: isB, letterMult: 1, wordMult: 1, cls: layout.cls[k] });
                }
            }
            total += sum * mult;
            words.push({ text: txt, sum, mult, score: sum * mult, contributions });
        }
        if (popcount(added) === 7) total += 50;
        return { total, words };
    };
    const dp = new Map();
    const parent = new Map();
    for (const t of trans.get(0) || []) {
        if (!(t.added & (1 << layout.anchor))) continue;
        const s = scoreOf(0, t.next).total;
        if (!dp.has(t.next) || dp.get(t.next) > s) {
            dp.set(t.next, s);
            parent.set(t.next, { prev: 0, added: t.added });
        }
    }
    for (const m of order) {
        if (!m || !dp.has(m)) continue;
        for (const t of trans.get(m) || []) {
            const s = dp.get(m) + scoreOf(m, t.next).total;
            if (!dp.has(t.next) || dp.get(t.next) > s) {
                dp.set(t.next, s);
                parent.set(t.next, { prev: m, added: t.added });
            }
        }
    }
    if (!dp.has(ALL)) return null;
    const chain = [];
    let cur = ALL;
    while (cur !== 0) {
        const p = parent.get(cur);
        const added = p.added;
        const placements = [];
        for (let k = 0; k < N; k++) if (added & (1 << k)) {
            const abs = layout.abs[k];
            placements.push({
                index: k,
                r: cells[k].r, c: cells[k].c, ch: cells[k].ch,
                blank: isBlank[k] === 1,
                R: abs.R, C: abs.C,
                coord: squareName(abs.R, abs.C),
                cls: layout.cls[k],
            });
        }
        chain.unshift({ prev: p.prev, addedMask: added, placements, score: scoreOf(p.prev, cur) });
        cur = p.prev;
    }
    let running = 0;
    let deadBeforeLastPlay = 0;
    let walked = 0;
    chain.forEach((play, i) => {
        running += play.score.total;
        play.playNumber = i + 1;
        play.running = running;
        walked |= play.addedMask;
        if (i < chain.length - 1 && (trans.get(walked) || []).length === 0) deadBeforeLastPlay = i + 1;
    });
    return {
        score: dp.get(ALL),
        layout: { anchor: layout.anchor, cls: layout.cls, abs: layout.abs },
        blanks: blanks.slice(),
        chain,
        deadBeforeLastPlay,
    };
}

const analysisCache = new Map();
function analyzeBoard(rows, { verifyDead = false } = {}) {
    const key = rowsKey(rows);
    if (analysisCache.has(key)) return analysisCache.get(key);
    const H = rows.length, W = Math.max(...rows.map((r) => r.length));
    const cells = rowsToCells(rows);
    const map = rowsToMap(rows);
    const tiles = cells.length;
    const box = `${H}Ã—${W}`;
    const symmetric = isSymmetric(rows);
    const runs = rowsWords(rows);
    const valid = wordSet ? runs.every((r) => wordSet.has(r.word)) : null;
    const dead = verifyDead && wordSet ? { valid: boardValid(map), hasLegalMove: existsMove(map) } : null;
    const model = buildModel(cells);
    const counts = {};
    for (const x of cells) counts[x.ch] = (counts[x.ch] || 0) + 1;
    const over = Object.entries(counts)
        .filter(([ch, n]) => n > (DIST[ch] ?? 0))
        .map(([ch, count]) => ({ letter: ch, count, bag: DIST[ch] ?? 0, excess: count - (DIST[ch] ?? 0) }));
    const blanksNeeded = over.reduce((s, x) => s + x.excess, 0);
    const sets = blankSets(model);
    const inventoryFeasible = sets.length > 0;
    const constructable = model.buildable && inventoryFeasible;

    let prems = null;
    let minScore = null;
    let optimalBlanks = [];
    let optimalBlanksLetters = [];
    let premiumLayoutCount = null;
    let blankSetCount = sets.length;
    let noBlankMinScore = null;
    let finalBest = null;
    let bestBuild = null;
    let finalMinus7Each = null;
    let bestLayoutIndex = null;

    if (constructable) {
        prems = premiumAssignments(model);
        premiumLayoutCount = prems.length;
        let best = null;
        const bestBySet = [];
        for (const blanks of sets) {
            let setBest = null;
            for (let li = 0; li < prems.length; li++) {
                const prem = prems[li];
                const s = minScoreDp(model, prem, blanks);
                if (s === null) continue;
                if (!setBest || s < setBest.score) setBest = { score: s, blanks: blanks.slice(), prem, layoutIndex: li };
            }
            if (!setBest) continue;
            bestBySet.push(setBest);
            if (!best || setBest.score < best.score) best = setBest;
        }
        if (best) {
            minScore = best.score;
            optimalBlanks = best.blanks.map((k) => ({ r: cells[k].r, c: cells[k].c, letter: cells[k].ch }));
            optimalBlanksLetters = optimalBlanks.map((b) => b.letter);
            bestLayoutIndex = best.layoutIndex;
            const emptyEntry = bestBySet.find((b) => b.blanks.length === 0);
            noBlankMinScore = emptyEntry ? emptyEntry.score : null;
            for (const cand of bestBySet) {
                const ded = rackDeduction(cells, cand.blanks);
                const total = cand.score - ded;
                if (!finalBest || total < finalBest.total) {
                    finalBest = {
                        score: cand.score, rackDeduction: ded, total,
                        blanks: cand.blanks.map((k) => ({ r: cells[k].r, c: cells[k].c, letter: cells[k].ch })),
                    };
                }
            }
            finalMinus7Each = minScore - 14;
            bestBuild = analyseBuild(model, best.prem, best.blanks);
        } else {
            // Inventory-feasible and structurally buildable, but no centre-covered layout worked.
            blankSetCount = sets.length;
        }
    }

    const result = {
        key, rows, cols: transposeRows(rows), box, h: H, w: W, tiles, holes: H * W - tiles,
        symmetric,
        runs, valid,
        dead,
        inventory: {
            counts, over, blanksNeeded, feasibleWithTwoBlanks: inventoryFeasible,
            blankSetCount,
        },
        buildable: model.buildable,
        fewestPlays: model.fewestPlays,
        constructable,
        premiumLayoutCount,
        minScore,
        optimalBlanks,
        optimalBlanksLetters,
        noBlankMinScore,
        blankSaving: (noBlankMinScore !== null && minScore !== null) ? noBlankMinScore - minScore : null,
        finalBest,
        finalMinus7Each,
        bestBuild,
        cells: cells.map((x, i) => ({ i, r: x.r, c: x.c, ch: x.ch })),
        analysisOptions: { verifyDead },
    };
    analysisCache.set(key, result);
    return result;
}

// ---------------------------------------------------------------- solid 4x4 census
function enumerateDeadSolid4x4() {
    const pre4 = new Set(), suf4 = new Set();
    for (const w of wordSet) if (w.length > 4 && w.length <= 11) { pre4.add(w.slice(0, 4)); suf4.add(w.slice(w.length - 4)); }
    const dead4 = [];
    for (const w of wordsOf(4)) if (!pre4.has(w) && !suf4.has(w)) dead4.push(w);
    const prefixOf4 = new Set();
    for (const w of dead4) for (let i = 1; i <= 4; i++) prefixOf4.add(w.slice(0, i));
    const out = [];
    const g = [];
    (function dfs(r) {
        if (r === 4) {
            const cols = [0, 1, 2, 3].map((c) => g.map((row) => row[c]).join(''));
            if (cols.every((w) => dead4.includes(w))) out.push(g.slice());
            return;
        }
        for (const w of dead4) {
            let ok = true;
            for (let c = 0; c < 4 && ok; c++) if (!prefixOf4.has(g.map((row) => row[c]).join('') + w[c])) ok = false;
            if (ok) { g.push(w); dfs(r + 1); g.pop(); }
        }
    })(0);
    return { dead4Count: dead4.length, boards: out };
}

// ---------------------------------------------------------------- pipeline run
const tStart = Date.now();
initShapeSolver();

const sweepSmall = runShapeSweep({ label: 'smallest', maxArea: 22, maxTiles: 13, maxHoles: 12, budget: 3_000_000 });
const sweepDense = runShapeSweep({ label: 'dense', maxArea: 22, maxTiles: 15, maxHoles: 4, budget: 3_000_000 });

const censusEnum = enumerateDeadSolid4x4();
const censusRows = censusEnum.boards.map((rows) => ({ rows }));
const censusKeys = censusRows.map((b) => rowsKey(b.rows));

// Analyze every dead board discovered by searches (including all assignments).
const allDeadKeys = new Map();
for (const b of sweepSmall.deadBoards) allDeadKeys.set(b.key, b);
for (const b of sweepDense.deadBoards) allDeadKeys.set(b.key, b);
for (const key of censusKeys) allDeadKeys.set(key, { key, rows: rowsFromKey(key), source: 'solid-4x4-census' });

// Representative boards: one first-witness per dead shape from each sweep, plus dense.
const repKeys = [];
const seenRep = new Set();
for (const s of [...sweepSmall.deadShapes, ...sweepDense.deadShapes]) {
    const key = rowsKey(s.firstBoardRows);
    if (!seenRep.has(key)) { seenRep.add(key); repKeys.push(key); }
}

// Analyze every discovered board fully.
const boardAnalyses = {};
for (const [key, meta] of allDeadKeys) {
    const rows = meta.rows || rowsFromKey(key);
    boardAnalyses[key] = analyzeBoard(rows, { verifyDead: true });
}

// Sort representative boards: tiles asc, constructable first, minScore asc, rows.
const sortRep = (a, b) => {
    const A = boardAnalyses[a], B = boardAnalyses[b];
    if (A.tiles !== B.tiles) return A.tiles - B.tiles;
    if (A.constructable !== B.constructable) return A.constructable ? -1 : 1;
    const sa = A.minScore ?? Infinity, sb = B.minScore ?? Infinity;
    if (sa !== sb) return sa - sb;
    const ba = A.buildable !== B.buildable ? (A.buildable ? -1 : 1) : 0;
    if (ba) return ba;
    return a.localeCompare(b);
};
repKeys.sort(sortRep);

// Census analysis and categories.
const censusAll = censusKeys.map((key) => boardAnalyses[key]);
const censusConstructable = censusAll.filter((b) => b.constructable).sort((a, b) => a.minScore - b.minScore || a.key.localeCompare(b.key));
const censusUnbuildable = censusAll.filter((b) => !b.buildable).sort((a, b) => a.key.localeCompare(b.key));
const censusInventoryInfeasible = censusAll.filter((b) => b.buildable && !b.constructable).sort((a, b) => a.key.localeCompare(b.key));
const censusNonSymmetric = censusAll.filter((b) => !b.symmetric).sort((a, b) => a.key.localeCompare(b.key));

// Curated highlights for manual inspection.
const repAnalyses = repKeys.map((k) => boardAnalyses[k]);
const constructableRep = repAnalyses.filter((b) => b.constructable);
const sortedByScore = [...constructableRep].sort((a, b) => a.minScore - b.minScore || a.key.localeCompare(b.key));
const cheapestScore = sortedByScore.length ? sortedByScore[0].minScore : null;
const cheapestKeys = sortedByScore.filter((b) => b.minScore === cheapestScore).map((b) => b.key);
const cheapestBuildKey = cheapestKeys.find((k) => k.startsWith('.fy.')) ?? cheapestKeys[0] ?? null;

const allDeadArr = Object.values(boardAnalyses);
const minTiles = Math.min(...allDeadArr.map((b) => b.tiles));
const smallestKeys = allDeadArr.filter((b) => b.tiles === minTiles).sort((a, b) => (a.minScore ?? Infinity) - (b.minScore ?? Infinity) || a.key.localeCompare(b.key)).map((b) => b.key);
const smallestKey = smallestKeys[0] ?? null;
const variantKey = smallestKeys[1] ?? null;

const finalKeys = sortedByScore.map((b) => b.key);

const blankSavings = censusConstructable
    .filter((b) => b.blankSaving !== null && b.blankSaving > 0)
    .sort((a, b) => b.blankSaving - a.blankSaving || a.key.localeCompare(b.key));
const blankExamples = [];
const blankClassesSeen = new Set();
for (const b of blankSavings) {
    const transposedKey = transposeRows(b.rows).join('/');
    const canonical = b.key < transposedKey ? b.key : transposedKey;
    if (blankClassesSeen.has(canonical)) continue;
    blankClassesSeen.add(canonical);
    blankExamples.push(b.key);
    if (blankExamples.length === 3) break;
}
const blankSavingsTop = blankSavings.slice(0, 10).map((b) => ({
    key: b.key, noBlankMinScore: b.noBlankMinScore, minScore: b.minScore,
    drop: b.blankSaving, blanks: b.optimalBlanksLetters,
}));
const maxBlankSaving = blankSavings.length ? blankSavings[0].blankSaving : 0;

const smallSquareKeys = repAnalyses.filter((b) => b.h === b.w).sort((a, b) => a.tiles - b.tiles || a.key.localeCompare(b.key)).map((b) => b.key);
const smallSquareSymmetricCount = smallSquareKeys.filter((k) => boardAnalyses[k].symmetric).length;

const hehKey = repKeys.find((k) => boardAnalyses[k].rows.some((row) => row.includes('eeew'))) ?? null;
const smallestSweepUnbuildableRepCount = sweepSmall.deadShapes
    .map((s) => boardAnalyses[rowsKey(s.firstBoardRows)])
    .filter((b) => b && !b.buildable).length;

const cheapestCensusAnalyses = censusConstructable.filter((b) => b.minScore === censusConstructable[0]?.minScore);
const minCensusScore = censusConstructable.length ? censusConstructable[0].minScore : null;
const maxCensusScore = censusConstructable.length ? Math.max(...censusConstructable.map((b) => b.minScore)) : null;
const maxCensusKeys = censusConstructable.filter((b) => b.minScore === maxCensusScore).map((b) => b.key);
const maxFinalBoard = sortedByScore.length ? [...sortedByScore].sort((a, b) => (a.finalBest?.total ?? 0) - (b.finalBest?.total ?? 0))[0] : null;
const finalTotals = sortedByScore.filter((b) => b.finalBest).map((b) => b.finalBest.total);
const finalMinus7s = sortedByScore.map((b) => b.finalMinus7Each).filter((x) => x !== null);
const finalByScoreRank = [...sortedByScore];
const finalByRackRank = [...sortedByScore].sort((a, b) => (a.finalBest?.total ?? Infinity) - (b.finalBest?.total ?? Infinity) || a.key.localeCompare(b.key));

// Useful derived narratives.
const censusSymCount = censusAll.filter((b) => b.symmetric).length;
const tinySquareNonSym = smallSquareKeys.filter((k) => !boardAnalyses[k].symmetric);
const deadBoardKeys = allDeadArr.sort((a, b) => a.tiles - b.tiles || a.key.localeCompare(b.key)).map((b) => b.key);

const outputMeta = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    command: `node scripts/stalemate-pipeline.mjs`,
    outDir: OUT,
    durationsMs: { total: Date.now() - tStart },
};

// Large full outputs.
writeJson('lexicon-stats.json', { meta: lexiconMeta, stats: lexStats });
writeJson('solid-4x4-census.json', {
    dead4Words: censusEnum.dead4Count,
    totalBoards: censusAll.length,
    constructableCount: censusConstructable.length,
    unbuildableCount: censusUnbuildable.length,
    inventoryInfeasibleCount: censusInventoryInfeasible.length,
    boards: censusAll.map((b) => ({
        key: b.key, rows: b.rows, box: b.box, symmetric: b.symmetric, tiles: b.tiles,
        rowsWords: b.runs.filter((x) => x.dir === 'row').map((x) => x.word),
        colWords: b.runs.filter((x) => x.dir === 'col').map((x) => x.word),
        dead: b.dead, inventory: b.inventory, buildable: b.buildable, fewestPlays: b.fewestPlays,
        constructable: b.constructable, minScore: b.minScore, optimalBlanks: b.optimalBlanks,
        optimalBlanksLetters: b.optimalBlanksLetters, noBlankMinScore: b.noBlankMinScore,
        blankSaving: b.blankSaving, finalBest: b.finalBest, finalMinus7Each: b.finalMinus7Each,
    })),
});
writeJson('board-analyses.json', {
    generatedAt: new Date().toISOString(),
    count: Object.keys(boardAnalyses).length,
    boards: boardAnalyses,
});

const summary = {
    generatedAt: new Date().toISOString(),
    meta: outputMeta,
    lexicon: {
        totalWords: lexiconMeta.totalWords,
        csw22Words: lexiconMeta.csw22Words,
        diffs: lexiconMeta.diffs,
        inputHashes: lexiconMeta.inputHashes,
        stats: lexStats.map(({ length, words, weakDead, hardDead }) => ({ length, words, weakDead, hardDead })),
        hardDead2: lexStats.find((x) => x.length === 2)?.hardDeadWords ?? [],
        hardDead3: lexStats.find((x) => x.length === 3)?.hardDeadWords ?? [],
        hardDead4Count: lexStats.find((x) => x.length === 4)?.hardDead ?? 0,
    },
    sweeps: {
        smallest: {
            params: { maxArea: 22, maxTiles: 13, maxHoles: 12, budget: 3_000_000 },
            totals: sweepSmall.totals,
            complete: sweepSmall.complete,
            timeMs: sweepSmall.timeMs,
            timeHuman: sweepSmall.timeHuman,
            boxes: sweepSmall.boxes,
            deadShapes: sweepSmall.deadShapes.map((s) => ({
                box: s.box, tiles: s.tiles, holes: s.holes, shape: s.shape,
                firstBoardRows: s.firstBoardRows, allAssignmentsCount: s.allAssignments.length,
                collect: s.collect,
            })),
            deadBoards: sweepSmall.deadBoards,
        },
        dense: {
            params: { maxArea: 22, maxTiles: 15, maxHoles: 4, budget: 3_000_000 },
            totals: sweepDense.totals,
            complete: sweepDense.complete,
            timeMs: sweepDense.timeMs,
            timeHuman: sweepDense.timeHuman,
            boxes: sweepDense.boxes,
            deadShapes: sweepDense.deadShapes.map((s) => ({
                box: s.box, tiles: s.tiles, holes: s.holes, shape: s.shape,
                firstBoardRows: s.firstBoardRows, allAssignmentsCount: s.allAssignments.length,
                collect: s.collect,
            })),
            deadBoards: sweepDense.deadBoards,
        },
    },
    census4x4: {
        dead4Words: censusEnum.dead4Count,
        total: censusAll.length,
        constructableCount: censusConstructable.length,
        symmetricCount: censusSymCount,
        symmetricNonexamples: censusNonSymmetric.map((b) => b.key),
        unbuildableKeys: censusUnbuildable.map((b) => b.key),
        inventoryInfeasible: censusInventoryInfeasible.map((b) => ({
            key: b.key, blanksNeeded: b.inventory.blanksNeeded, over: b.inventory.over,
        })),
        constructableKeysSorted: censusConstructable.map((b) => b.key),
        minScore: minCensusScore,
        maxScore: maxCensusScore,
        cheapestKeys: cheapestCensusAnalyses.map((b) => b.key),
        maxScoreKeys: maxCensusKeys,
        nonSymmetricPair: censusNonSymmetric.map((b) => b.key),
    },
    highlights: {
        representativeKeys: repKeys,
        smallestSweepRepCount: sweepSmall.deadShapes.length,
        denseSweepRepCount: sweepDense.deadShapes.length,
        smallestSweepUnbuildableReps: smallestSweepUnbuildableRepCount,
        finalBoardKeys: finalKeys,
        cheapestKeys,
        cheapestBuildKey,
        smallestTiles: minTiles,
        smallestKeys,
        smallestKey,
        variantKey,
        blankExamples,
        blankSavingsTop,
        maxBlankSaving,
        smallSquareKeys,
        smallSquareSymmetricCount,
        smallSquareNonSymmetricKeys: tinySquareNonSym,
        hehKey,
        finalMinTotal: finalTotals.length ? Math.min(...finalTotals) : null,
        finalMinMinus7: finalMinus7s.length ? Math.min(...finalMinus7s) : null,
        maxFinalBoardKey: maxFinalBoard?.key ?? null,
        censusMaxScoreBoardKey: maxCensusKeys[0] ?? null,
        cheapestCensusScore: minCensusScore,
        cheapestCensusCount: cheapestCensusAnalyses.length,
        finalRanking: finalByScoreRank.map((b) => b.key),
        finalRackRanking: finalByRackRank.map((b) => b.key),
        deadBoardKeys,
    },
    files: {
        lexicon: 'lexicon-stats.json',
        boardAnalyses: 'board-analyses.json',
        census4x4: 'solid-4x4-census.json',
        sweepSmallest: 'smallest-sweep.json',
        sweepDense: 'dense-sweep.json',
        sweepSmallestLog: 'smallest-sweep.log',
        sweepDenseLog: 'dense-sweep.log',
        sweepSmallestSurvivors: 'smallest-sweep-survivors.ndjson',
        sweepDenseSurvivors: 'dense-sweep-survivors.ndjson',
    },
};
writeJson('summary.json', summary);
writeJson('pipeline-run.json', { ...outputMeta, durationsMs: { total: Date.now() - tStart }, files: summary.files });
console.log(`\nPipeline data written to ${OUT}`);
console.log(`Total time: ${human(Date.now() - tStart)}`);

