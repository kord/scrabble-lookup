// Scratch: exhaustive "smallest stalemate" search, done feasibly.
//
// 1. Enumerate shapes (tight bbox, <=15 tiles, bbox area <=19, <=4 holes).
// 2. Propagate the necessary edge conditions (see scratch-prune.mjs). Survivors: 601.
// 3. For each survivor, crossword DFS over the shape's runs, with PRUNING:
//    any empty cell inside the bbox whose adjacent runs are all assigned and
//    which admits a legal single-tile fill kills the branch immediately.
// 4. Only branches that survive every interior frontier cell reach a leaf, where
//    the full exact move enumerator (1..7 tiles) gives the final verdict.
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

// ------------------------------------------------ exact move enumerator (1..7)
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
const nextMoveFound = (cells) => existsMove(cells);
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

// ---------------------------------------------------------------- shape solver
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
        if (firstV === lo) mode |= 2;
        if (lastV === hi) mode |= 1;
        const dict = gotWords => gotWords;
        const idx = runs.length;
        runs.push({ cells: line, L, mode, horiz, dict: allowed(L, mode) });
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
        if (run.L >= 2 && run.dict.length === 0) return { dead: true, impossible: true };
        // a LONE tile on a bbox edge is blocked only if no word of length 2..8 has
        // its letter word-initial (or word-final) - and every letter does. So dead.
        if (run.L === 1 && run.mode !== 0 && run.dict.length === 0) return { dead: true, impossible: true };
    }
    for (const [r, c] of cellList) {
        const hasH = set.has(`${r},${c - 1}`) || set.has(`${r},${c + 1}`);
        const hasV = set.has(`${r - 1},${c}`) || set.has(`${r + 1},${c}`);
        if (!hasH && !hasV) return { dead: true, impossible: true };
    }
    // word-assignable runs only (length >= 2)
    const wordRuns = runs.filter(x => x.L >= 2);
    // frontier: empty cells inside bbox adjacent to a tile
    const frontier = [];
    for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) {
        const k = `${r},${c}`;
        if (set.has(k)) continue;
        const hL = hRun.get(`${r},${c - 1}`), hR = hRun.get(`${r},${c + 1}`);
        const vU = vRun.get(`${r - 1},${c}`), vD = vRun.get(`${r + 1},${c}`);
        if (hL === undefined && hR === undefined && vU === undefined && vD === undefined) continue;
        frontier.push({ k, hL: hL ?? -1, hR: hR ?? -1, vU: vU ?? -1, vD: vD ?? -1 });
    }
    return { dead: false, runs, wordRuns, frontier, minR, maxR, minC, maxC, cellList };
}

function solveShape(cellList, budget = 400000) {
    const sh = buildShape(cellList);
    if (sh.impossible) return { status: 'impossible' };
    const { wordRuns, frontier } = sh;
    const letters = new Map();
    const assign = new Array(sh.runs.length).fill(null);
    let nodes = 0, truncated = false, deadBoard = null, leaves = 0;

    // remaining-run counters for frontier pruning
    const rem = frontier.map(f => {
        const s = new Set();
        for (const i of [f.hL, f.hR, f.vU, f.vD]) if (i >= 0) s.add(i);
        return s.size;
    });
    const byRun = new Map(); // runIdx -> frontier indices
    frontier.forEach((f, i) => {
        for (const ri of [f.hL, f.hR, f.vU, f.vD]) {
            if (ri < 0) continue;
            if (!byRun.has(ri)) byRun.set(ri, []);
            if (!byRun.get(ri).includes(i)) byRun.get(ri).push(i);
        }
    });

    const admistsMove = (f) => {
        const hl = f.hL >= 0 ? assign[f.hL] : '';
        const hr = f.hR >= 0 ? assign[f.hR] : '';
        const vu = f.vU >= 0 ? assign[f.vU] : '';
        const vd = f.vD >= 0 ? assign[f.vD] : '';
        const needH = f.hL >= 0 || f.hR >= 0;
        const needV = f.vU >= 0 || f.vD >= 0;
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
        const okCov = cellList.every(([r, c]) => {
            const k = `${r},${c}`;
            if (!cells.has(k)) return false;
            const hasH = cells.has(`${r},${c - 1}`) || cells.has(`${r},${c + 1}`);
            const hasV = cells.has(`${r - 1},${c}`) || cells.has(`${r + 1},${c}`);
            return hasH || hasV;
        });
        if (!okCov || !boardValid(cells)) return;
        leaves++;
        if (!existsMove(cells)) deadBoard = cells;
    };

    const compatible = (run, w) => {
        for (let i = 0; i < run.cells.length; i++) {
            const [r, c] = run.cells[i];
            const have = letters.get(`${r},${c}`);
            if (have !== undefined && have !== w[i]) return false;
        }
        return true;
    };

    const dfs = () => {
        if (deadBoard || truncated) return;
        if (++nodes > budget) { truncated = true; return; }
        let best = -1, bestList = null;
        for (const run of wordRuns) {
            if (assign[run.__idx] !== null) continue;
            const list = run.dict.filter(w => compatible(run, w));
            if (list.length === 0) return;
            if (!bestList || list.length < bestList.length) { best = run.__idx; bestList = list; if (list.length === 1) break; }
        }
        if (best < 0) { complete(); return; }
        const run = sh.runs[best];
        for (const w of bestList) {
            const undo = [];
            for (let i = 0; i < run.cells.length; i++) {
                const [r, c] = run.cells[i];
                const k = `${r},${c}`;
                if (!letters.has(k)) { letters.set(k, w[i]); undo.push(k); }
            }
            assign[best] = w;
            // frontier pruning
            let ok = true;
            for (const fi of byRun.get(best) || []) {
                if (--rem[fi] === 0 && admistsMove(frontier[fi])) { ok = false; }
            }
            if (ok) dfs();
            for (const fi of byRun.get(best) || []) rem[fi]++;
            assign[best] = null;
            for (const k of undo) letters.delete(k);
            if (deadBoard || truncated) return;
        }
    };

    wordRuns.forEach((r, i) => { r.__idx = i; });
    dfs();
    return { status: deadBoard ? 'DEAD' : truncated ? 'truncated' : 'live', nodes, leaves, board: deadBoard, sh };
}

// ------------------------------------------------------------------ sweep
const MAX_AREA = Number(process.argv[2] ?? 19);
const MAX_TILES = Number(process.argv[3] ?? 15);
const MAX_HOLES = Number(process.argv[4] ?? 4);
const ONLY = process.argv[6];
const boxes = [];
for (let h = 2; h <= MAX_AREA; h++) for (let w = h; w <= MAX_AREA; w++) {
    if (h * w > MAX_AREA) continue;
    if (ONLY && `${h}x${w}` !== ONLY) continue;
    boxes.push([h, w]);
}
const C = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
function* combos(arr, k) {
    if (k === 0) { yield []; return; }
    if (arr.length < k) return;
    const [head, ...rest] = arr;
    for (const tail of combos(rest, k - 1)) yield [head, ...tail];
    yield* combos(rest, k);
}

const out = [];
let cand = 0, surv = 0, searched = 0, deadN = 0, truncN = 0, maxNodes = 0, leavesTotal = 0;
const deadList = [];
const t0 = Date.now();
const DEADLINE = t0 + Number(process.argv[5] ?? 240) * 1000;
let timeUp = false;

// ---------------------------------------------------------------- progress
const PROGRESS_MS = Number(process.env.PROGRESS_MS ?? 5000);
const SLOW_SHAPE_MS = Number(process.env.SLOW_SHAPE_MS ?? 2000);
const human = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
};
// total work = every hole-set we will generate, so the percentage is honest
const plan = boxes.map(([h, w]) => {
    const area = h * w;
    const kMin = Math.max(0, area - MAX_TILES), kMax = Math.min(MAX_HOLES, area - 2);
    let total = 0;
    for (let k = kMin; k <= kMax; k++) total += C(area, k);
    return { h, w, area, kMin, kMax, total };
});
const grandTotal = plan.reduce((s, p) => s + p.total, 0);
let combosDone = 0;
let lastTick = t0;
let currentLabel = 'starting';
const tick = (force) => {
    const now = Date.now();
    if (!force && now - lastTick < PROGRESS_MS) return;
    lastTick = now;
    const elapsed = now - t0;
    const pct = grandTotal ? (100 * combosDone) / grandTotal : 0;
    const rate = combosDone / Math.max(0.001, elapsed / 1000);
    const eta = rate > 0 ? ((grandTotal - combosDone) / rate) * 1000 : 0;
    console.log(
        `[${human(elapsed)}] ${pct.toFixed(1)}% ${combosDone.toLocaleString()}/${grandTotal.toLocaleString()} ` +
        `| ${currentLabel} | cand=${cand.toLocaleString()} surv=${surv.toLocaleString()} dead=${deadN} trunc=${truncN} ` +
        `| ${rate.toFixed(0)}/s | eta ${human(eta)}`
    );
};

console.log(`sweep: boxes area<=${MAX_AREA}, tiles<=${MAX_TILES}, holes<=${MAX_HOLES}` +
    `${ONLY ? `, only ${ONLY}` : ''}, ${boxes.length} boxes, ${grandTotal.toLocaleString()} hole-sets, ` +
    `deadline ${human(DEADLINE - t0)}, progress every ${PROGRESS_MS}ms`);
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
        currentLabel = `${h}x${w} k=${k} (holes, ${area - k} tiles)`;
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
            const shapeStart = Date.now();
            const r = solveShape(cellList);
            const shapeMs = Date.now() - shapeStart;
            if (shapeMs > SLOW_SHAPE_MS) {
                const pic = [];
                for (let rr = 0; rr < h; rr++) {
                    let line = '';
                    for (let cc = 0; cc < w; cc++) line += holeSet.has(`${rr},${cc}`) ? '.' : '#';
                    pic.push(line);
                }
                console.log(`  ! slow shape ${h}x${w} ${pic.join('/')} ${shapeMs}ms nodes=${r.nodes ?? 0} leaves=${r.leaves ?? 0} -> ${r.status}`);
            }
            if (r.status === 'impossible') continue;
            surv++; bs++;
            searched++;
            maxNodes = Math.max(maxNodes, r.nodes || 0);
            leavesTotal += r.leaves || 0;
            if (r.status === 'truncated') truncN++;
            if (r.status === 'DEAD') {
                deadN++; bDead++;
                const disp = [];
                for (let rr = 0; rr < h; rr++) {
                    let line = '';
                    for (let cc = 0; cc < w; cc++) line += r.board.get(`${rr},${cc}`) ?? '.';
                    disp.push(line);
                }
                // validation: the board must be valid, dead, and putting any one tile
                // back must produce a legal move (so no descendent can be dead)
                const validSelf = boardValid(r.board);
                const deadSelf = !existsMove(r.board);
                let descLive = true;
                for (const [k2] of r.board) {
                    const less = new Map(r.board); less.delete(k2);
                    const cov = [...less.keys()].every(kk => {
                        const [rr, cc] = kk.split(',').map(Number);
                        return less.has(`${rr},${cc - 1}`) || less.has(`${rr},${cc + 1}`) || less.has(`${rr - 1},${cc}`) || less.has(`${rr + 1},${cc}`);
                    });
                    if (cov && boardValid(less) && nextMoveFound(less) === false) descLive = false;
                }
                const line = `${h}x${w} tiles=${cellList.length}: ${disp.join(' / ')}  [valid=${validSelf} dead=${deadSelf} all-1-tile-removals-extendable=${descLive}]`;
                deadList.push(line);
                console.log(`  *** DEAD BOARD ${line}`);
            }
        }
    }
    if (bc || bs) {
        const line = `  ${h}x${w}: candidates ${bc} survivors ${bs} dead ${bDead} (${human(Date.now() - boxStart)})`;
        out.push(line);
        console.log(line);
    }
    tick(true);
}
tick(true);

out.unshift(`=== exhaustive search: every shape with <=${MAX_TILES} tiles, bbox area <=${MAX_AREA}, ` +
    `<=${MAX_HOLES} holes${ONLY ? `, only ${ONLY}` : ''} ===`);
out.push('');
out.push(`hole-sets generated: ${combosDone.toLocaleString()} / ${grandTotal.toLocaleString()} (${(100 * combosDone / Math.max(1, grandTotal)).toFixed(1)}%)`);
out.push(`candidate shapes (tight bbox): ${cand}`);
out.push(`shapes that pass the edge propagation: ${surv}`);
out.push(`searched: ${searched}   truncated: ${truncN}   max DFS nodes on one shape: ${maxNodes}   total leaves reached: ${leavesTotal}`);
out.push(`DEAD BOARDS FOUND: ${deadN}`);
for (const d of deadList.slice(0, 30)) out.push('   ' + d);
out.push(`time: ${((Date.now() - t0) / 1000).toFixed(1)}s${timeUp ? '  *** TIME LIMIT REACHED - partial result ***' : ''}`);
const text = out.join('\n');
writeFileSync(join(__dirname, 'scratch-min-stalemate3.txt'), text + '\n', 'utf-8');
console.log(text);
