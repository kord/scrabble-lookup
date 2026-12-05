// Scratch: exhaustive search for a dead board ("stalemate") with <= 15 tiles.
//
// B is dead  <=>  no legal play exists from B.
// A play: 1..7 tiles, all in one row or column, forming ONE contiguous run with
// existing tiles, every resulting maximal run of length >=2 being a word, and
// every tile being in a run of length >=2 (no orphan tiles).
//
// Method:
//  * exact move enumerator (existsMove) - enumerates spans, matches dictionary
//    words against the fixed letters, validates the resulting board
//  * crossword-style DFS assigning whole words to the maximal runs of a shape
//  * necessary conditions used as dictionaries:
//      - a run whose end sits on the bounding-box edge can only be blocked by
//        its own extension (the cell beyond the box has no perpendicular
//        neighbours) => that word must have NO L+1..L+7 word with it as
//        prefix / suffix
//      - runs with an interior open end may be anything (they can be blocked by
//        a perpendicular requirement instead), so those get the full dictionary
//  * finally each complete candidate is tested with existsMove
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

// ---------------------------------------------------------------- deadness of
// a word: no word of length L+1..L+7 may take it as a prefix / suffix.
const noPreCache = new Map(), noSufCache = new Map();
function noPrefixExt(L) {
    if (noPreCache.has(L)) return noPreCache.get(L);
    const seen = new Set();
    for (const w of wordSet) if (w.length > L && w.length <= L + 7) seen.add(w.slice(0, L));
    const r = new Set(wordsOf(L).filter(w => !seen.has(w)));
    noPreCache.set(L, r);
    return r;
}
function noSuffixExt(L) {
    if (noSufCache.has(L)) return noSufCache.get(L);
    const seen = new Set();
    for (const w of wordSet) if (w.length > L && w.length <= L + 7) seen.add(w.slice(w.length - L));
    const r = new Set(wordsOf(L).filter(w => !seen.has(w)));
    noSufCache.set(L, r);
    return r;
}

// ---------------------------------------------------------------- board tools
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
    const hit = matchCache.get(sig);
    if (hit) return hit;
    const out = [];
    outer: for (const w of wordsOf(L)) {
        for (const [i, ch] of fixed) if (w[i] !== ch) continue outer;
        out.push(w);
    }
    matchCache.set(sig, out);
    return out;
}

// exact: is there any legal play of 1..7 tiles?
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
            if (s > 0 && letters[s - 1] !== undefined) continue;      // run must be maximal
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
const isDead = (cells) => !existsMove(cells);

// ------------------------------------------------------- crossword shape solver
function buildRuns(cellList) {
    const set = new Set(cellList.map(([r, c]) => `${r},${c}`));
    const minR = Math.min(...cellList.map(x => x[0])), maxR = Math.max(...cellList.map(x => x[0]));
    const minC = Math.min(...cellList.map(x => x[1])), maxC = Math.max(...cellList.map(x => x[1]));
    const runs = [];
    const addRun = (cells, horiz) => {
        const L = cells.length;
        if (L < 2) return;
        const first = cells[0], last = cells[cells.length - 1];
        const atEdgeStart = horiz ? first[1] === minC : first[0] === minR;
        const atEdgeEnd = horiz ? last[1] === maxC : last[0] === maxR;
        let dict = wordsOf(L);
        if (atEdgeStart) { const s = noPrefixExt(L); dict = dict.filter(w => s.has(w)); }
        if (atEdgeEnd) { const s = noSuffixExt(L); dict = dict.filter(w => s.has(w)); }
        runs.push({ cells, dict });
    };
    for (let r = minR; r <= maxR; r++) {
        const row = cellList.filter(x => x[0] === r).map(x => x[1]).sort((a, b) => a - b);
        let cur = [];
        for (const c of row) {
            if (cur.length && c !== cur[cur.length - 1] + 1) { addRun(cur.map(cc => [r, cc]), true); cur = []; }
            cur.push(c);
        }
        if (cur.length) addRun(cur.map(cc => [r, cc]), true);
    }
    for (let c = minC; c <= maxC; c++) {
        const col = cellList.filter(x => x[1] === c).map(x => x[0]).sort((a, b) => a - b);
        let cur = [];
        for (const r of col) {
            if (cur.length && r !== cur[cur.length - 1] + 1) { addRun(cur.map(rr => [rr, c]), false); cur = []; }
            cur.push(r);
        }
        if (cur.length) addRun(cur.map(rr => [rr, c]), false);
    }
    return { runs, cells: cellList };
}

function solveShape(cellList, budget) {
    const { runs } = buildRuns(cellList);
    for (const r of runs) if (r.dict.length === 0) return { dead: null, pruned: true, nodes: 0, truncated: false };
    const letters = new Map();
    const assign = new Array(runs.length).fill(null);
    let nodes = 0, truncated = false, dead = null;

    const compatible = (run, w) => {
        for (let i = 0; i < run.cells.length; i++) {
            const [r, c] = run.cells[i];
            const have = letters.get(`${r},${c}`);
            if (have !== undefined && have !== w[i]) return false;
        }
        return true;
    };

    const dfs = () => {
        if (dead || truncated) return;
        if (++nodes > budget) { truncated = true; return; }
        let best = -1, bestList = null;
        for (let i = 0; i < runs.length; i++) {
            if (assign[i] !== null) continue;
            const list = runs[i].dict.filter(w => compatible(runs[i], w));
            if (list.length === 0) return;
            if (!bestList || list.length < bestList.length) { best = i; bestList = list; if (list.length === 1) break; }
        }
        if (best < 0) {
            // complete assignment: check tile coverage then exact deadness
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
            if (isDead(cells)) dead = cells;
            return;
        }
        for (const w of bestList) {
            const undo = [];
            for (let i = 0; i < runs[best].cells.length; i++) {
                const [r, c] = runs[best].cells[i];
                const k = `${r},${c}`;
                if (!letters.has(k)) { letters.set(k, w[i]); undo.push(k); }
            }
            assign[best] = w;
            dfs();
            assign[best] = null;
            for (const k of undo) letters.delete(k);
            if (dead || truncated) return;
        }
    };
    dfs();
    return { dead, pruned: false, nodes, truncated };
}

// ------------------------------------------------------------------ reporting
const OUT = [];
OUT.push('=== sanity check: known 4x4 stalemate ===');
const known = new Map();
[['awfy', 0], ['whoa', 1], ['foxy', 2], ['yays', 3]].forEach(([w, r]) => {
    for (let c = 0; c < 4; c++) known.set(`${r},${c}`, w[c]);
});
OUT.push(`awfy/whoa/foxy/yays is dead: ${isDead(known)}`);
const minusOne = new Map(known); minusOne.delete('1,1');
OUT.push(`same board with one tile removed is dead: ${isDead(minusOne)}  (must be false: you can always put the tile back)`);

// ------------------------------------------------------------------ shape sweep
const boxes = [];
for (let h = 2; h <= 19; h++) for (let w = h; w <= 19; w++) if (h * w <= 19) boxes.push([h, w]);

function* combos(arr, k) {
    if (k === 0) { yield []; return; }
    if (arr.length < k) return;
    const [head, ...rest] = arr;
    for (const tail of combos(rest, k - 1)) yield [head, ...tail];
    yield* combos(rest, k);
}

let shapes = 0, pruned = 0, searched = 0, truncCount = 0, deadCount = 0;
const deadFound = [];
const t0 = Date.now();
const TIME_LIMIT = 260000;
let timeUp = false;

for (const [h, w] of boxes) {
    const all = [];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) all.push([r, c]);
    const area = h * w;
    const kMin = Math.max(0, area - 15);
    const kMax = Math.min(4, area - 2);
    for (let k = kMin; k <= kMax; k++) {
        for (const holes of combos(all, k)) {
            if (timeUp) break;
            if (Date.now() - t0 > TIME_LIMIT) { timeUp = true; break; }
            const holeSet = new Set(holes.map(([r, c]) => `${r},${c}`));
            const cellList = all.filter(([r, c]) => !holeSet.has(`${r},${c}`));
            // bbox must be tight: every edge touched
            const rs = cellList.map(x => x[0]), cs = cellList.map(x => x[1]);
            if (Math.min(...rs) !== 0 || Math.max(...rs) !== h - 1) continue;
            if (Math.min(...cs) !== 0 || Math.max(...cs) !== w - 1) continue;
            shapes++;
            const res = solveShape(cellList, 60000);
            if (res.pruned) { pruned++; continue; }
            searched++;
            if (res.truncated) truncCount++;
            if (res.dead) {
                deadCount++;
                const disp = [];
                for (let r = 0; r < h; r++) {
                    let line = '';
                    for (let c = 0; c < w; c++) line += res.dead.get(`${r},${c}`) ?? '.';
                    disp.push(line);
                }
                if (deadFound.length < 20) deadFound.push(`${h}x${w} holes=${k}: ${disp.join(' / ')}`);
            }
        }
        if (timeUp) break;
    }
    if (timeUp) break;
}

OUT.push('');
OUT.push('=== Part D: all shapes with <=15 tiles, bounding box area <= 19 (<=4 holes) ===');
OUT.push(`shapes considered (tight bbox):        ${shapes}`);
OUT.push(`  discarded at once (a run has no legal word): ${pruned}`);
OUT.push(`  fully searched:                      ${searched}`);
OUT.push(`    hit node budget (inconclusive):    ${truncCount}`);
OUT.push(`  DEAD boards found:                   ${deadCount}`);
for (const d of deadFound) OUT.push('   ' + d);
OUT.push(`time: ${((Date.now() - t0) / 1000).toFixed(1)}s${timeUp ? ' (TIME LIMIT HIT)' : ''}`);

const text = OUT.join('\n');
writeFileSync(join(__dirname, 'scratch-min-stalemate2.txt'), text + '\n', 'utf-8');
console.log(text);
