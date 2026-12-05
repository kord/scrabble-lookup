// Scratch: smallest stalemate search, v4 - domain-propagation solver.
//
// v3's DFS re-filtered every run's dictionary at every node (up to 10 runs x
// 23k words per node) just to decide what to branch on. This version keeps a
// live DOMAIN per run, propagates a new letter into the runs that cross it, and
// branches on the smallest domain. Selection then costs O(#runs) reads.
//
// Soundness of the pruning (all necessary conditions):
//   * a run whose end lies on the bbox edge can only be blocked by extending
//     itself, and the cell beyond the box has no perpendicular neighbours, so it
//     must have no word of length L+1..L+7 with it as prefix (or suffix)
//   * a LONE tile on a bbox edge is impossible: the word just outside would need
//     that letter word-initial/word-final, and every letter is both
//   * any empty cell inside the bbox whose adjacent runs are all assigned and
//     which admits a legal single-tile fill kills the branch
//   * the final board is still checked with the exact 1..7-tile enumerator
//
// usage: node scratch-min-stalemate4.mjs [maxArea] [maxTiles] [maxHoles] [deadlineSec] [onlyBox] [onlyK]
//   env: PROGRESS_MS (default 5000), SLOW_SHAPE_MS (default 2000), BUDGET (default 3000000)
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

const pre = new Map(), suf = new Map();
for (let L = 1; L <= 15; L++) {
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
const allowedCache = new Map();
function allowed(L, mode) {
    if (L === 1) {
        let s = new Set(ALPHA);
        if (mode & 1) s = new Set([...s].filter(x => pre.get(1).has(x)));
        if (mode & 2) s = new Set([...s].filter(x => suf.get(1).has(x)));
        return [...s];
    }
    const key = L + ':' + mode;
    if (!allowedCache.has(key)) {
        let arr = wordsOf(L);
        if (mode & 1) arr = arr.filter(w => pre.get(L).has(w));
        if (mode & 2) arr = arr.filter(w => suf.get(L).has(w));
        allowedCache.set(key, arr);
    }
    return allowedCache.get(key);
}

// ------------------------------------------------- exact move enumerator (1..7)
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

// ---------------------------------------------------------------- shape model
function buildShape(cellList) {
    const minR = Math.min(...cellList.map(x => x[0])), maxR = Math.max(...cellList.map(x => x[0]));
    const minC = Math.min(...cellList.map(x => x[1])), maxC = Math.max(...cellList.map(x => x[1]));
    const set = new Set(cellList.map(([r, c]) => `${r},${c}`));
    const runs = [], hRun = new Map(), vRun = new Map();
    const collect = (line, horiz, lo, hi) => {
        const L = line.length;
        const firstV = horiz ? line[0][1] : line[0][0];
        const lastV = horiz ? line[L - 1][1] : line[L - 1][0];
        let mode = 0;
        if (firstV === lo) mode |= 2;   // extension happens before the run => run is a suffix
        if (lastV === hi) mode |= 1;    // extension happens after  the run => run is a prefix
        const idx = runs.length;
        runs.push({ cells: line, L, mode, horiz, idx, dict: allowed(L, mode) });
        for (const [r, c] of line) (horiz ? hRun : vRun).set(`${r},${c}`, idx);
    };
    for (let r = minR; r <= maxR; r++) {
        const row = cellList.filter(x => x[0] === r).map(x => x[1]).sort((a, b) => a - b);
        let cur = [];
        for (const c of row) {
            if (cur.length && c !== cur[cur.length - 1] + 1) { collect(cur.map(cc => [r, cc]), true, minC, maxC); cur = []; }
            cur.push(c);
        }
        if (cur.length) collect(cur.map(cc => [r, cc]), true, minC, maxC);
    }
    for (let c = minC; c <= maxC; c++) {
        const col = cellList.filter(x => x[1] === c).map(x => x[0]).sort((a, b) => a - b);
        let cur = [];
        for (const r of col) {
            if (cur.length && r !== cur[cur.length - 1] + 1) { collect(cur.map(rr => [rr, c]), false, minR, maxR); cur = []; }
            cur.push(r);
        }
        if (cur.length) collect(cur.map(rr => [rr, c]), false, minR, maxR);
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
    const wordRuns = runs.filter(x => x.L >= 2);
    const localOf = new Map();
    wordRuns.forEach((r, i) => localOf.set(r.idx, i));

    // crossings between word runs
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

    // frontier: empty cells inside the bbox adjacent to a tile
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

const BUDGET = Number(process.env.BUDGET ?? 3_000_000);
const COLLECT = !!process.env.ALL;          // ALL=1: keep every dead assignment, not just the first
const MAX_FOUND = Number(process.env.MAX_FOUND ?? 200);
function solveShape(cellList, budget = BUDGET) {
    const sh = buildShape(cellList);
    if (sh.impossible) return { status: 'impossible' };
    const { wordRuns, cross, frontier } = sh;
    const N = wordRuns.length;
    const domains = wordRuns.map(r => r.dict);
    const assign = new Array(N).fill(null);
    const letters = new Map();
    const remDeps = frontier.map(f => f.deps.length);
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
        if (!existsMove(cells)) { dead = cells; if (COLLECT) found.push(cells); }
    };

    const dfs = () => {
        if ((dead && !COLLECT) || truncated) return;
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
                const nd = domains[j].filter(x => x[pj] === ch);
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
            if ((dead && !COLLECT) || truncated || found.length >= MAX_FOUND) return;
        }
    };
    dfs();
    return { status: dead ? 'DEAD' : truncated ? 'truncated' : 'live', nodes, leaves, board: dead, found, exhausted: !truncated };
}

// ------------------------------------------------------------------ sweep
const MAX_AREA = Number(process.argv[2] ?? 20);
const MAX_TILES = Number(process.argv[3] ?? 13);
const MAX_HOLES = Number(process.argv[4] ?? 12);
const DEADLINE_S = Number(process.argv[5] ?? 7200);
const ONLY = process.argv[6] && process.argv[6] !== '-' ? process.argv[6] : null;
const ONLY_K = process.argv[7] && process.argv[7] !== '-' ? Number(process.argv[7]) : null;

// shape mode: pass a grid of '#'/'.' to test one specific shape, e.g.
//   node scratch-min-stalemate4.mjs "..#../.###./#####/.###./..#.."
const SHAPE_ARG = process.argv[2] && process.argv[2].includes('/') ? process.argv[2] : null;
if (SHAPE_ARG) {
    const rows = SHAPE_ARG.split('/');
    const cellList = [];
    rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') cellList.push([r, c]); }));
    const maxR = Math.max(...cellList.map(x => x[0])), maxC = Math.max(...cellList.map(x => x[1]));
    console.log(`shape ${rows.length}x${Math.max(...rows.map(x => x.length))}: ${cellList.length} tiles`);
    const res = solveShape(cellList);
    if (res.status === 'impossible') console.log('impossible: some edge run has no legal word');
    else if (res.status === 'truncated') console.log(`INCONCLUSIVE after ${res.nodes} nodes`);
    else if (res.status === 'DEAD') {
        console.log('DEAD assignment found:');
        const show = COLLECT ? res.found : [res.board];
        for (const b of show.slice(0, MAX_FOUND)) {
            for (let r = 0; r <= maxR; r++) {
                let line = '';
                for (let c = 0; c <= maxC; c++) line += b.get(`${r},${c}`) ?? '.';
                console.log('  ' + line);
            }
            console.log('');
        }
        if (COLLECT) console.log(`dead assignments: ${res.found.length}` +
            `${res.exhausted ? ' (complete search)' : ' (capped/budget)'}   nodes ${res.nodes}   complete boards ${res.leaves}`);
    } else console.log(`live: no dead assignment exists (${res.nodes} nodes, ${res.leaves} complete boards)`);
    process.exit(0);
}
const C = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
function* combos(arr, k) {
    if (k === 0) { yield []; return; }
    if (arr.length < k) return;
    const [head, ...rest] = arr;
    for (const tail of combos(rest, k - 1)) yield [head, ...tail];
    yield* combos(rest, k);
}
const boxes = [];
for (let h = 2; h <= MAX_AREA; h++) for (let w = h; w <= MAX_AREA; w++) {
    if (h * w > MAX_AREA) continue;
    if (ONLY && `${h}x${w}` !== ONLY) continue;
    boxes.push([h, w]);
}

const PROGRESS_MS = Number(process.env.PROGRESS_MS ?? 5000);
const SLOW_SHAPE_MS = Number(process.env.SLOW_SHAPE_MS ?? 2000);
const human = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m${String(s % 60).padStart(2, '0')}s`; };
const plan = boxes.map(([h, w]) => {
    const area = h * w;
    let kMin = Math.max(0, area - MAX_TILES), kMax = Math.min(MAX_HOLES, area - 2);
    if (ONLY_K !== null) { kMin = ONLY_K; kMax = ONLY_K; }
    let total = 0;
    for (let k = kMin; k <= kMax; k++) total += C(area, k);
    return { h, w, area, kMin, kMax, total };
});
const grandTotal = plan.reduce((s, p) => s + p.total, 0);
const t0 = Date.now();
const DEADLINE = DEADLINE_S > 0 ? t0 + DEADLINE_S * 1000 : Infinity;
let combosDone = 0, lastTick = t0, currentLabel = 'starting';
let cand = 0, surv = 0, deadN = 0, truncN = 0, maxNodes = 0, leavesTotal = 0, timeUp = false;
const deadList = [];
const out = [];
const tick = (force) => {
    const now = Date.now();
    if (!force && now - lastTick < PROGRESS_MS) return;
    lastTick = now;
    const elapsed = now - t0;
    const pct = grandTotal ? (100 * combosDone) / grandTotal : 0;
    const rate = combosDone / Math.max(0.001, elapsed / 1000);
    const eta = rate > 0 ? ((grandTotal - combosDone) / rate) * 1000 : 0;
    console.log(
        `[${human(elapsed)}] ${pct.toFixed(2)}% ${combosDone.toLocaleString()}/${grandTotal.toLocaleString()} | ${currentLabel} | ` +
        `cand=${cand.toLocaleString()} surv=${surv.toLocaleString()} dead=${deadN} trunc=${truncN} | ${rate.toFixed(0)}/s | eta ${human(eta)}`
    );
};

console.log(`sweep v4: area<=${MAX_AREA} tiles<=${MAX_TILES} holes<=${MAX_HOLES}` +
    `${ONLY ? ` only ${ONLY}` : ''}${ONLY_K !== null ? ` k=${ONLY_K}` : ''} | ${boxes.length} boxes | ` +
    `${grandTotal.toLocaleString()} hole-sets | deadline ${DEADLINE_S ? human(DEADLINE - t0) : 'none'} | budget ${BUDGET.toLocaleString()} nodes/shape`);
tick(true);

for (const p of plan) {
    if (timeUp) break;
    const { h, w, area, kMin, kMax } = p;
    const all = [];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) all.push([r, c]);
    let bc = 0, bs = 0, bDead = 0;
    const boxStart = Date.now();
    for (let k = kMin; k <= kMax; k++) {
        if (timeUp) break;
        currentLabel = `${h}x${w} k=${k} (${area - k} tiles)`;
        for (const holes of combos(all, k)) {
            combosDone++;
            if ((combosDone & 63) === 0 && Date.now() > DEADLINE) { timeUp = true; break; }
            if ((combosDone & 255) === 0) tick(false);
            const holeSet = new Set(holes.map(([r, c]) => `${r},${c}`));
            const cellList = all.filter(([r, c]) => !holeSet.has(`${r},${c}`));
            const rs = cellList.map(x => x[0]), cs = cellList.map(x => x[1]);
            if (Math.min(...rs) !== 0 || Math.max(...rs) !== h - 1) continue;
            if (Math.min(...cs) !== 0 || Math.max(...cs) !== w - 1) continue;
            cand++; bc++;
            const st = Date.now();
            const r = solveShape(cellList);
            const ms = Date.now() - st;
            if (ms > SLOW_SHAPE_MS) {
                const pic = [];
                for (let rr = 0; rr < h; rr++) {
                    let line = '';
                    for (let cc = 0; cc < w; cc++) line += holeSet.has(`${rr},${cc}`) ? '.' : '#';
                    pic.push(line);
                }
                console.log(`  ! slow ${h}x${w} ${pic.join('/')} ${ms}ms nodes=${r.nodes ?? 0} leaves=${r.leaves ?? 0} -> ${r.status}`);
            }
            if (r.status === 'impossible') continue;
            surv++;
            maxNodes = Math.max(maxNodes, r.nodes || 0);
            leavesTotal += r.leaves || 0;
            if (r.status === 'truncated') { truncN++; console.log(`  ? INCONCLUSIVE ${h}x${w} nodes=${r.nodes}`); }
            if (r.status === 'DEAD') {
                deadN++; bDead++;
                const disp = [];
                for (let rr = 0; rr < h; rr++) {
                    let line = '';
                    for (let cc = 0; cc < w; cc++) line += r.board.get(`${rr},${cc}`) ?? '.';
                    disp.push(line);
                }
                const validSelf = boardValid(r.board);
                const line = `${h}x${w} tiles=${cellList.length}: ${disp.join(' / ')}  [valid=${validSelf}]`;
                deadList.push(line);
                console.log(`  *** DEAD BOARD ${line}`);
            }
        }
    }
    if (bc) {
        const line = `  ${h}x${w}: candidates ${bc} survivors ${bs} dead ${bDead} (${human(Date.now() - boxStart)})`;
        out.push(line);
        console.log(line);
    }
    tick(true);
}
tick(true);

out.unshift(`=== v4 sweep: tiles<=${MAX_TILES}, bbox area<=${MAX_AREA}, holes<=${MAX_HOLES}` +
    `${ONLY ? `, only ${ONLY}` : ''}${ONLY_K !== null ? `, k=${ONLY_K}` : ''} ===`);
out.push('');
out.push(`hole-sets generated: ${combosDone.toLocaleString()} / ${grandTotal.toLocaleString()} (${(100 * combosDone / Math.max(1, grandTotal)).toFixed(2)}%)`);
out.push(`candidate shapes (tight bbox): ${cand}`);
out.push(`ranked survivors: ${surv}   inconclusive: ${truncN}   max DFS nodes: ${maxNodes}   leaves: ${leavesTotal}`);
out.push(`DEAD BOARDS FOUND: ${deadN}`);
for (const d of deadList) out.push('   ' + d);
out.push(`time: ${human(Date.now() - t0)}${timeUp ? '  *** DEADLINE REACHED - partial ***' : '  (complete)'}`);
const text = out.join('\n');
writeFileSync(join(__dirname, 'scratch-min-stalemate4.txt'), text + '\n', 'utf-8');
console.log('\n' + text);
