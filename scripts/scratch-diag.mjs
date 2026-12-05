// Scratch: diagnostic. Where does the time actually go?
// Runs the same DFS + single-tile frontier pruning as scratch-min-stalemate3,
// but stops at leaves without calling the expensive exact enumerator, and
// reports the shapes that generate the most nodes / leaves.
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
const ALPHA = [...'abcdefghijklmnopqrstuvwxyz'];
const pre = new Map(), suf = new Map();
for (let L = 1; L <= 9; L++) {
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
        const idx = runs.length;
        runs.push({ cells: line, L, mode, horiz, dict: allowed(L, mode), idx });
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
        const keys = run.L === 1 ? run.dict : null;
        if (run.L >= 2 && run.dict.length === 0) return { impossible: true };
        if (keys && keys.length === 0) return { impossible: true };
    }
    for (const [r, c] of cellList) {
        const hasH = set.has(`${r},${c - 1}`) || set.has(`${r},${c + 1}`);
        const hasV = set.has(`${r - 1},${c}`) || set.has(`${r + 1},${c}`);
        if (!hasH && !hasV) return { impossible: true };
    }
    const wordRuns = runs.filter(x => x.L >= 2);
    const frontier = [];
    for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) {
        if (set.has(`${r},${c}`)) continue;
        const hL = hRun.get(`${r},${c - 1}`), hR = hRun.get(`${r},${c + 1}`);
        const vU = vRun.get(`${r - 1},${c}`), vD = vRun.get(`${r + 1},${c}`);
        if (hL === undefined && hR === undefined && vU === undefined && vD === undefined) continue;
        frontier.push({ hL: hL ?? -1, hR: hR ?? -1, vU: vU ?? -1, vD: vD ?? -1 });
    }
    return { runs, wordRuns, frontier, minR, maxR, minC, maxC };
}

function diag(cellList, budget = 2_000_000) {
    const sh = buildShape(cellList);
    if (sh.impossible) return null;
    const { wordRuns, frontier } = sh;
    const letters = new Map();
    const assign = new Array(sh.runs.length).fill(null);
    let nodes = 0, leaves = 0, truncated = false;
    const rem = frontier.map(f => new Set([f.hL, f.hR, f.vU, f.vD].filter(i => i >= 0)).size);
    const byRun = new Map();
    frontier.forEach((f, i) => {
        for (const ri of [f.hL, f.hR, f.vU, f.vD]) {
            if (ri < 0) continue;
            if (!byRun.has(ri)) byRun.set(ri, []);
            if (!byRun.get(ri).includes(i)) byRun.get(ri).push(i);
        }
    });
    const admits = (f) => {
        const hl = f.hL >= 0 ? assign[f.hL] : '';
        const hr = f.hR >= 0 ? assign[f.hR] : '';
        const vu = f.vU >= 0 ? assign[f.vU] : '';
        const vd = f.vD >= 0 ? assign[f.vD] : '';
        const needH = f.hL >= 0 || f.hR >= 0, needV = f.vU >= 0 || f.vD >= 0;
        for (const x of ALPHA) {
            if (needH && !wordSet.has(hl + x + hr)) continue;
            if (needV && !wordSet.has(vu + x + vd)) continue;
            return true;
        }
        return false;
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
        if (truncated) return;
        if (++nodes > budget) { truncated = true; return; }
        let best = -1, bestList = null;
        for (const run of wordRuns) {
            if (assign[run.idx] !== null) continue;
            const list = run.dict.filter(w => compatible(run, w));
            if (list.length === 0) return;
            if (!bestList || list.length < bestList.length) { best = run.idx; bestList = list; if (list.length === 1) break; }
        }
        if (best < 0) { leaves++; return; }
        const run = sh.runs[best];
        for (const w of bestList) {
            const undo = [];
            for (let i = 0; i < run.cells.length; i++) {
                const [r, c] = run.cells[i];
                const k = `${r},${c}`;
                if (!letters.has(k)) { letters.set(k, w[i]); undo.push(k); }
            }
            assign[best] = w;
            let ok = true;
            for (const fi of byRun.get(best) || []) if (--rem[fi] === 0 && admits(frontier[fi])) ok = false;
            if (ok) dfs();
            for (const fi of byRun.get(best) || []) rem[fi]++;
            assign[best] = null;
            for (const k of undo) letters.delete(k);
            if (truncated) return;
        }
    };
    dfs();
    return { nodes, leaves, truncated };
}

const boxes = [];
for (let h = 2; h <= 19; h++) for (let w = h; w <= 19; w++) if (h * w <= 19) boxes.push([h, w]);
function* combos(arr, k) {
    if (k === 0) { yield []; return; }
    if (arr.length < k) return;
    const [head, ...rest] = arr;
    for (const tail of combos(rest, k - 1)) yield [head, ...tail];
    yield* combos(rest, k);
}

const recs = [];
const t0 = Date.now();
for (const [h, w] of boxes) {
    const all = [];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) all.push([r, c]);
    const area = h * w;
    const kMin = Math.max(0, area - 15), kMax = Math.min(4, area - 2);
    for (let k = kMin; k <= kMax; k++) {
        for (const holes of combos(all, k)) {
            const holeSet = new Set(holes.map(([r, c]) => `${r},${c}`));
            const cellList = all.filter(([r, c]) => !holeSet.has(`${r},${c}`));
            const rs = cellList.map(x => x[0]), cs = cellList.map(x => x[1]);
            if (Math.min(...rs) !== 0 || Math.max(...rs) !== h - 1) continue;
            if (Math.min(...cs) !== 0 || Math.max(...cs) !== w - 1) continue;
            const t1 = Date.now();
            const d = diag(cellList);
            if (!d) continue;
            recs.push({
                h, w, tiles: cellList.length, ...d, ms: Date.now() - t1, lines: (() => {
                    const out = [];
                    for (let r = 0; r < h; r++) { let line = ''; for (let c = 0; c < w; c++) line += holeSet.has(`${r},${c}`) ? '.' : '#'; out.push(line); }
                    return out.join('/');
                })()
            });
        }
    }
}
recs.sort((a, b) => b.nodes - a.nodes);
const out = [];
out.push(`survivors searched: ${recs.length}   total ms: ${Date.now() - t0}   elapsed s: ${((Date.now() - t0) / 1000).toFixed(1)}`);
out.push(`total nodes: ${recs.reduce((s, r) => s + r.nodes, 0)}   total leaves: ${recs.reduce((s, r) => s + r.leaves, 0)}   truncated: ${recs.filter(r => r.truncated).length}`);
out.push('');
out.push('worst 15 shapes by node count:');
for (const r of recs.slice(0, 15)) out.push(`  ${r.h}x${r.w} ${r.lines}  nodes=${r.nodes} leaves=${r.leaves} ${r.truncated ? 'TRUNCATED' : ''} ${r.ms}ms`);
console.log(out.join('\n'));
