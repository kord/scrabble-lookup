// Full report for a specific board: validity, deadness, tile inventory,
// buildability and MINIMUM score over all centre-aligned placements.
// usage: node scratch-board-report.mjs ".q../qis./.sox/../xu" ["other/board/.." ...]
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
// Optional: drop specific words, to approximate older lexicons.
if (process.env.DROP) for (const w of process.env.DROP.split(',')) wordSet.delete(w.trim().toLowerCase());
// Optional: drop 2-letter words, to approximate older/word-game lexicons that
// did not admit them. Acute corners are exactly what 2-letter hooks exploit.
if (process.env.NO2) for (const w of [...wordSet]) if (w.length === 2) wordSet.delete(w);

const byLen = new Map();
for (const w of wordSet) {
    if (!byLen.has(w.length)) byLen.set(w.length, []);
    byLen.get(w.length).push(w);
}
const wordsOf = (L) => byLen.get(L) || [];
const DIST = { a: 9, b: 2, c: 2, d: 4, e: 12, f: 2, g: 3, h: 2, i: 9, j: 1, k: 1, l: 4, m: 2, n: 6, o: 8, p: 2, q: 1, r: 6, s: 4, t: 6, u: 4, v: 2, w: 2, x: 1, y: 2, z: 1 };
const VAL = { a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3, n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10 };
const BLANKS = 2;
const TW = new Set(['0,0', '0,7', '0,14', '7,0', '7,14', '14,0', '14,7', '14,14']);
const DW = new Set(['1,1', '2,2', '3,3', '4,4', '10,10', '11,11', '12,12', '13,13', '1,13', '2,12', '3,11', '4,10', '13,1', '12,2', '11,3', '10,4', '7,7']);
const TL = new Set(['1,5', '1,9', '5,1', '5,5', '5,9', '5,13', '9,1', '9,5', '9,9', '9,13', '13,5', '13,9']);
const DL = new Set(['0,3', '0,11', '2,6', '2,8', '3,0', '3,7', '3,14', '6,2', '6,6', '6,8', '6,12', '7,3', '7,11', '8,2', '8,6', '8,8', '8,12', '11,0', '11,7', '11,14', '12,6', '12,8', '14,3', '14,11']);
const TRANSFORMS = [(r, c) => [r, c], (r, c) => [c, -r], (r, c) => [-r, -c], (r, c) => [-c, r], (r, c) => [r, -c], (r, c) => [-r, c], (r, c) => [c, r], (r, c) => [-c, -r]];

const popcount = (x) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };
const wordsMatchingCache = new Map();
function wordsMatching(L, fixed) {
    const sig = L + '|' + fixed.map(([i, ch]) => i + ch).join('');
    let out = wordsMatchingCache.get(sig);
    if (out) return out;
    out = [];
    outer: for (const w of wordsOf(L)) { for (const [i, ch] of fixed) if (w[i] !== ch) continue outer; out.push(w); }
    wordsMatchingCache.set(sig, out);
    return out;
}

function report(spec) {
    const rows = spec.split('/').map(row => row.toLowerCase());
    const H = rows.length, W = Math.max(...rows.map(r => r.length));
    const cells = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
        const ch = rows[r][c];
        if (ch && ch !== '.') cells.push({ r, c, ch });
    }
    const N = cells.length;
    const idOf = new Map(cells.map((x, i) => [`${x.r},${x.c}`, i]));

    // --- runs / validity, straight off the grid
    const runs = [];
    for (let r = 0; r < H; r++) {
        let cur = '';
        for (let c = 0; c <= W; c++) {
            const ch = c < W ? (rows[r][c] === '.' || !rows[r][c] ? undefined : rows[r][c]) : undefined;
            if (ch) cur += ch; else { if (cur.length >= 2) runs.push({ dir: 'row', at: r, w: cur }); cur = ''; }
        }
    }
    for (let c = 0; c < W; c++) {
        let cur = '';
        for (let r = 0; r <= H; r++) {
            const ch = r < H ? (rows[r][c] === '.' || !rows[r][c] ? undefined : rows[r][c]) : undefined;
            if (ch) cur += ch; else { if (cur.length >= 2) runs.push({ dir: 'col', at: c, w: cur }); cur = ''; }
        }
    }
    const badRuns = runs.filter(x => !wordSet.has(x.w));
    const orphans = cells.filter(x => ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => idOf.has(`${x.r + dr},${x.c + dc}`)));

    // --- exact deadness: enumerate every play of 1..7 tiles
    const letterAt = new Map(cells.map(x => [`${x.r},${x.c}`, x.ch]));
    const boardValid = (m) => {
        const byRow = new Map(), byCol = new Map();
        for (const [k, ch] of m) {
            const [r, c] = k.split(',').map(Number);
            if (!byRow.has(r)) byRow.set(r, []);
            byRow.get(r).push([c, ch]);
            if (!byCol.has(c)) byCol.set(c, []);
            byCol.get(c).push([r, ch]);
        }
        const covered = new Set();
        const chk = (arr, f) => {
            arr.sort((a, b) => a[0] - b[0]);
            let i = 0;
            while (i < arr.length) {
                let j = i, s = '';
                while (j < arr.length && (j === i || arr[j][0] === arr[j - 1][0] + 1)) { s += arr[j][1]; j++; }
                if (j - i >= 2) { if (!wordSet.has(s)) return false; for (let k = i; k < j; k++) covered.add(f(arr[k][0])); }
                i = j;
            }
            return true;
        };
        for (const [r, arr] of byRow) if (!chk(arr, c => `${r},${c}`)) return false;
        for (const [c, arr] of byCol) if (!chk(arr, r => `${r},${c}`)) return false;
        for (const k of m.keys()) if (!covered.has(k)) return false;
        return true;
    };
    const moves = [];
    const scan = (positions, posKey) => {
        const n = positions.length;
        const letters = positions.map(p => letterAt.get(posKey(p)));
        let f0 = -1, f1 = -1;
        for (let i = 0; i < n; i++) if (letters[i] !== undefined) { if (f0 < 0) f0 = i; f1 = i; }
        if (f0 < 0) return;
        for (let s = Math.max(0, f0 - 7); s <= f1; s++) {
            if (s > 0 && letters[s - 1] !== undefined) continue;
            for (let e = s + 1; e < Math.min(n, f1 + 8); e++) {
                if (e + 1 < n && letters[e + 1] !== undefined) continue;
                let empties = 0, hasF = false;
                for (let i = s; i <= e; i++) { if (letters[i] === undefined) empties++; else hasF = true; }
                if (!hasF || empties < 1 || empties > 7) continue;
                const L = e - s + 1;
                if (L < 2) continue;
                const fixed = [];
                for (let i = s; i <= e; i++) if (letters[i] !== undefined) fixed.push([i - s, letters[i]]);
                for (const w of wordsMatching(L, fixed)) {
                    const trial = new Map(letterAt);
                    for (let i = s; i <= e; i++) if (letters[i] === undefined) trial.set(posKey(positions[i]), w[i - s]);
                    if (boardValid(trial)) {
                        moves.push(`${posKey(positions[s])}..${posKey(positions[e])} "${w}"`);
                        if (process.env.DEBUG_MOVES) {
                            console.log(`DEBUG accept span=${posKey(positions[s])}..${posKey(positions[e])} word=${w} L=${L} empties=${empties}`);
                            console.log(`DEBUG trial: ${[...trial.entries()].map(([k, v]) => `${k}=${v}`).join(' ')}`);
                            console.log(`DEBUG original: ${[...letterAt.entries()].map(([k, v]) => `${k}=${v}`).join(' ')}`);
                        }
                        return;
                    }
                }
            }
        }
    };
    for (let r = -7; r < H + 7; r++) {
        const positions = []; for (let c = -7; c < W + 7; c++) positions.push(c);
        scan(positions, (c) => `${r},${c}`);
    }
    for (let c = -7; c < W + 7; c++) {
        const positions = []; for (let r = -7; r < H + 7; r++) positions.push(r);
        scan(positions, (r) => `${r},${c}`);
    }

    // --- inventory
    const counts = {};
    for (const x of cells) counts[x.ch] = (counts[x.ch] || 0) + 1;
    const over = Object.entries(counts).filter(([ch, n]) => n > (DIST[ch] ?? 0));
    const blanksNeeded = over.reduce((s, [ch, n]) => s + (n - DIST[ch]), 0);
    const faceTotal = cells.reduce((s, x) => s + VAL[x.ch], 0);

    // --- buildability: bitmask over the board's own cells
    const bit = new Map(cells.map((x, i) => [`${x.r},${x.c}`, i]));
    const ALL = (1 << N) - 1;
    const runsOfMask = (mask) => {
        const out = [];
        for (let r = 0; r < H; r++) {
            let cur = [];
            for (let c = 0; c <= W; c++) {
                const on = c < W && bit.has(`${r},${c}`) && (mask & (1 << bit.get(`${r},${c}`)));
                if (on) cur.push(bit.get(`${r},${c}`));
                else { if (cur.length >= 2) out.push(cur); cur = []; }
            }
        }
        for (let c = 0; c < W; c++) {
            let cur = [];
            for (let r = 0; r <= H; r++) {
                const on = r < H && bit.has(`${r},${c}`) && (mask & (1 << bit.get(`${r},${c}`)));
                if (on) cur.push(bit.get(`${r},${c}`));
                else { if (cur.length >= 2) out.push(cur); cur = []; }
            }
        }
        return out;
    };
    const maskValid = (mask) => {
        for (const run of runsOfMask(mask)) {
            const w = run.map(k => cells[k].ch).join('');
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
                const touch = list.some(k => {
                    const x = cells[k];
                    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => bit.has(`${x.r + dr},${x.c + dc}`) && (mask & (1 << bit.get(`${x.r + dr},${x.c + dc}`))));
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
                // must be contiguous in the row
                const rs = seg.map(k => cells[k].c);
                if (rs[rs.length - 1] - rs[0] !== seg.length - 1) continue;
                add(seg);
            }
        }
        for (let c = 0; c < W; c++) {
            const line = [];
            for (let r = 0; r < H; r++) { const k = `${r},${c}`; if (bit.has(k)) line.push(bit.get(k)); }
            for (let a = 0; a < line.length; a++) for (let len = 1; len <= Math.min(7, line.length - a); len++) {
                const seg = line.slice(a, a + len);
                const rs = seg.map(k => cells[k].r);
                if (rs[rs.length - 1] - rs[0] !== seg.length - 1) continue;
                add(seg);
            }
        }
        return [...res];
    };
    const trans = new Map([[0, []]]);
    const validMask = new Map([[0, true]]);
    const q = [0];
    const reachable = [];
    while (q.length) {
        const m = q.shift();
        reachable.push(m);
        for (const p of playsFrom(m)) {
            const nm = m | p;
            if (nm === m) continue;
            let v = validMask.get(nm);
            if (v === undefined) { v = maskValid(nm); validMask.set(nm, v); }
            if (!v) continue;              // every intermediate board must be legal
            if (!trans.has(nm)) { trans.set(nm, []); q.push(nm); }
            trans.get(m).push({ next: nm, added: p });
        }
    }
    const buildable = reachable.includes(ALL);

    // --- minimum score
    let best = null;
    if (buildable) {
        const blankChoices = (() => {
            const need = [];
            for (const [ch, n] of over) for (let i = 0; i < n - DIST[ch]; i++) need.push(ch);
            if (!need.length) return [[]];
            const pos = new Map();
            cells.forEach((x, i) => { if (!pos.has(x.ch)) pos.set(x.ch, []); pos.get(x.ch).push(i); });
            let acc = [[]];
            for (const ch of need) {
                const nxt = [];
                for (const a of acc) for (const p of pos.get(ch)) if (!a.includes(p)) nxt.push([...a, p]);
                acc = nxt;
            }
            return acc;
        })();
        const scorePlay = (prev, next, abs, blanks) => {
            const added = next & ~prev;
            let total = 0;
            for (const run of runsOfMask(next)) {
                if (!run.some(k => added & (1 << k))) continue;
                let sum = 0, mult = 1;
                for (const k of run) {
                    const a = abs.get(k);
                    const isNew = (added & (1 << k)) !== 0;
                    let lv = blanks.has(k) ? 0 : VAL[cells[k].ch];
                    if (isNew) {
                        const pk = `${a.R},${a.C}`;
                        if (DL.has(pk)) lv *= 2; else if (TL.has(pk)) lv *= 3;
                        else if (DW.has(pk)) mult *= 2; else if (TW.has(pk)) mult *= 3;
                    }
                    sum += lv;
                }
                total += sum * mult;
            }
            if (popcount(added) === 7) total += 50;
            return total;
        };
        for (const blanksList of blankChoices) {
            const blanks = new Set(blanksList);
            for (const T of TRANSFORMS) {
                for (const anchor of cells.keys()) {
                    // translate so that anchor cell lands on the centre (7,7)
                    const [ar, ac] = T(cells[anchor].r, cells[anchor].c);
                    const dr = 7 - ar, dc = 7 - ac;
                    const abs = new Map();
                    let ok = true;
                    for (const [k, x] of cells.entries()) {
                        const [r, c] = T(x.r, x.c);
                        const R = r + dr, C = c + dc;
                        if (R < 0 || R > 14 || C < 0 || C > 14) { ok = false; break; }
                        abs.set(k, { R, C });
                    }
                    if (!ok) continue;
                    const centreBit = 1 << anchor;
                    const dp = new Map();
                    for (const t of trans.get(0)) {
                        if (!(t.added & centreBit)) continue;
                        const s = scorePlay(0, t.next, abs, blanks);
                        if (!dp.has(t.next) || dp.get(t.next) > s) dp.set(t.next, s);
                    }
                    for (const m of reachable) {
                        if (!m || !dp.has(m)) continue;
                        for (const t of trans.get(m) || []) {
                            const s = dp.get(m) + scorePlay(m, t.next, abs, blanks);
                            if (!dp.has(t.next) || dp.get(t.next) > s) dp.set(t.next, s);
                        }
                    }
                    if (dp.has(ALL)) {
                        const sc = dp.get(ALL);
                        if (!best || sc < best.score) best = { score: sc, blanks: [...blanks] };
                    }
                }
            }
        }
    }

    return {
        spec, H, W, tiles: N,
        valid: badRuns.length === 0 && orphans.length === 0,
        badRuns: badRuns.map(x => `${x.dir}${x.at} "${x.w}"`),
        orphans: orphans.length,
        dead: moves.length === 0,
        movesFound: moves.length,
        firstMove: moves[0] || null,
        counts, over, blanksNeeded, faceTotal, buildable, reachable: reachable.length,
        minScore: best,
    };
}

const specs = process.argv.slice(2);
const out = [];
for (const spec of specs) {
    const r = report(spec);
    out.push('--------------------------------------------------------------');
    out.push(`${spec.replace(/\//g, '  ')}   (${r.H}x${r.W}, ${r.tiles} tiles)`);
    out.push(`  valid: ${r.valid}${r.valid ? '' : '  bad runs: ' + r.badRuns.join(', ')}`);
    out.push(`  dead (no play of 1..7 tiles): ${r.dead}${r.dead ? '' : '  first legal move: ' + r.firstMove}`);
    out.push(`  words: ${[...new Set(r.spec.split('/').flatMap(() => []))].join('')}`);
    out.push(`  inventory: ${Object.entries(r.counts).map(([ch, n]) => `${ch}x${n}`).join(' ')}`);
    out.push(`  over quota: ${r.over.map(([ch, n]) => `${ch} ${n}/${DIST[ch]}`).join(' ') || 'none'}   blanks needed: ${r.blanksNeeded}`);
    out.push(`  face value total: ${r.faceTotal}`);
    out.push(`  buildable: ${r.buildable} (${r.reachable} reachable states)`);
    out.push(`  minimum score: ${r.minScore ? `${r.minScore.score} pts (blanks on cells ${r.minScore.blanks.join(',') || 'none'})` : 'n/a'}`);
    console.log(out[out.length - 1]);
}
console.log(out.join('\n'));
