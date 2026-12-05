// Minimum construction score with OPTIMAL blank usage.
//
// A blank scores 0 regardless of the letter it stands for, so the cheapest build
// may spend blanks on expensive tiles even when the bag could supply them. Here
// every subset of at most 2 cells is considered a blank assignment (subject to
// the remaining real tiles fitting the bag), crossed with every distinct
// premium-square assignment of the pattern (placements are deduped, because the
// score only depends on which premium class each cell lands on), and every legal
// build order (bitmask DP over valid intermediate boards).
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
const DIST = { a: 9, b: 2, c: 2, d: 4, e: 12, f: 2, g: 3, h: 2, i: 9, j: 1, k: 1, l: 4, m: 2, n: 6, o: 8, p: 2, q: 1, r: 6, s: 4, t: 6, u: 4, v: 2, w: 2, x: 1, y: 2, z: 1 };
const VAL = { a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3, n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10 };
const BLANKS = 2;

const TW = new Set(['0,0', '0,7', '0,14', '7,0', '7,14', '14,0', '14,7', '14,14']);
const DW = new Set(['1,1', '2,2', '3,3', '4,4', '10,10', '11,11', '12,12', '13,13', '1,13', '2,12', '3,11', '4,10', '13,1', '12,2', '11,3', '10,4', '7,7']);
const TL = new Set(['1,5', '1,9', '5,1', '5,5', '5,9', '5,13', '9,1', '9,5', '9,9', '9,13', '13,5', '13,9']);
const DL = new Set(['0,3', '0,11', '2,6', '2,8', '3,0', '3,7', '3,14', '6,2', '6,6', '6,8', '6,12', '7,3', '7,11', '8,2', '8,6', '8,8', '8,12', '11,0', '11,7', '11,14', '12,6', '12,8', '14,3', '14,11']);
const TRANSFORMS = [(r, c) => [r, c], (r, c) => [c, -r], (r, c) => [-r, -c], (r, c) => [-c, r], (r, c) => [r, -c], (r, c) => [-r, c], (r, c) => [c, r], (r, c) => [-c, -r]];
const classOf = (r, c) => {
    const k = `${r},${c}`;
    if (TW.has(k)) return 'TW';
    if (DW.has(k)) return 'DW';
    if (TL.has(k)) return 'TL';
    if (DL.has(k)) return 'DL';
    return '';
};
const popcount = (x) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };

// ---------------------------------------------------------------- board model
function buildModel(cells) {
    const N = cells.length;
    const bit = new Map(cells.map((x, i) => [`${x.r},${x.c}`, i]));
    const H = Math.max(...cells.map(x => x.r)) + 1;
    const W = Math.max(...cells.map(x => x.c)) + 1;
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
            if (!v) continue;              // every intermediate board must be legal
            if (!trans.has(nm)) { trans.set(nm, []); q.push(nm); }
            trans.get(m).push({ next: nm, added: p & ~m });
        }
    }
    return { cells, N, ALL, runsOfMask, maskValid, trans, reachable, buildable: reachable.includes(ALL) };
}

// ---------------------------------------------------- premium assignments
function premiumAssignments(model) {
    const { cells, N } = model;
    const seen = new Map();
    for (const T of TRANSFORMS) {
        for (let anchor = 0; anchor < N; anchor++) {
            const [ar, ac] = T(cells[anchor].r, cells[anchor].c);
            const dr = 7 - ar, dc = 7 - ac;
            const cls = [];
            let ok = true;
            for (let k = 0; k < N && ok; k++) {
                const [r, c] = T(cells[k].r, cells[k].c);
                const R = r + dr, C = c + dc;
                if (R < 0 || R > 14 || C < 0 || C > 14) { ok = false; break; }
                cls.push(classOf(R, C));
            }
            if (!ok) continue;
            const sig = cls.join(',') + '|' + anchor;
            if (!seen.has(sig)) seen.set(sig, { cls, anchor });
        }
    }
    return [...seen.values()];
}

// ---------------------------------------------------------------- blank sets
function blankSets(model) {
    const { cells } = model;
    const counts = {};
    for (const x of cells) counts[x.ch] = (counts[x.ch] || 0) + 1;
    const feasible = (set) => {
        const used = { ...counts };
        for (const k of set) used[cells[k].ch]--;
        return Object.entries(used).every(([ch, n]) => n <= (DIST[ch] ?? 0));
    };
    const out = [[]];
    for (let a = 0; a < cells.length; a++) {
        if (feasible([a])) out.push([a]);
        for (let b = a + 1; b < cells.length; b++) if (feasible([a, b])) out.push([a, b]);
    }
    return out;
}

// ---------------------------------------------------------------- DP
function minScore(model, prem, blanks) {
    const { N, ALL, trans, reachable, runsOfMask, cells } = model;
    const isBlank = new Uint8Array(N);
    for (const k of blanks) isBlank[k] = 1;
    const val = cells.map(x => VAL[x.ch]);
    const letterMult = prem.cls.map(c => c === 'DL' ? 2 : c === 'TL' ? 3 : 1);
    const wordMult = prem.cls.map(c => c === 'DW' ? 2 : c === 'TW' ? 3 : 1);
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
                    mult *= wordMult[k];               // a blank still sits on the square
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

// ---------------------------------------------------------------- boards
const dead4 = (() => {
    const noPre = new Set(), noSuf = new Set();
    for (const w of wordSet) if (w.length > 4 && w.length <= 11) { noPre.add(w.slice(0, 4)); noSuf.add(w.slice(w.length - 4)); }
    return [...wordsOf(4)].filter(w => !noPre.has(w) && !noSuf.has(w));
})();
function enumerateDead4x4() {
    const out = [];
    const prefixOf4 = new Set();
    for (const w of dead4) for (let i = 1; i <= 4; i++) prefixOf4.add(w.slice(0, i));
    const g = [];
    (function dfs(r) {
        if (r === 4) {
            const cols = [0, 1, 2, 3].map(c => g.map(row => row[c]).join(''));
            if (cols.every(w => dead4.includes(w))) out.push(g.slice());
            return;
        }
        for (const w of dead4) {
            let ok = true;
            for (let c = 0; c < 4 && ok; c++) if (!prefixOf4.has(g.map(row => row[c]).join('') + w[c])) ok = false;
            if (ok) { g.push(w); dfs(r + 1); g.pop(); }
        }
    })(0);
    return out;
}
const fromRows = (rows) => {
    const cells = [];
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
        const ch = rows[r][c];
        if (ch && ch !== '.') cells.push({ r, c, ch });
    }
    return cells;
};

const specs = process.argv.slice(2);
const boards = [];
if (specs.length) {
    for (const s of specs) boards.push({ label: s.replace(/\//g, ' '), cells: fromRows(s.split('/').map(row => row.toLowerCase())) });
} else {
    for (const rows of enumerateDead4x4()) boards.push({ label: rows.join(' / '), cells: fromRows(rows) });
}

// End-of-game adjustment. The game ends because no play is possible, so each
// player simply loses the value of their own unplayed tiles; the bag is nowhere
// near empty, so nobody can go out and collect the opponent's rack. Both racks
// hold 7 tiles, so up to 14 tiles can be deducted - and a conspiring pair would
// hold the most valuable tiles the board did not consume.
const RACK_TILES = 14;
function rackDeduction(cells, blanks) {
    const blanked = {};
    for (const k of blanks) blanked[cells[k].ch] = (blanked[cells[k].ch] || 0) + 1;
    const pool = [];
    for (const ch of Object.keys(DIST)) {
        const onBoard = cells.filter(x => x.ch === ch).length;
        const consumed = onBoard - (blanked[ch] || 0);   // a blanked letter is never drawn
        for (let i = 0; i < DIST[ch] - consumed; i++) pool.push(VAL[ch]);
    }
    pool.sort((a, b) => b - a);
    return pool.slice(0, RACK_TILES).reduce((s, v) => s + v, 0);
}

const out = [];
out.push(`minimum construction score with OPTIMAL blank usage (up to ${BLANKS} blanks)`);
out.push('');
let t0 = Date.now();
for (const b of boards) {
    const model = buildModel(b.cells);
    if (!model.buildable) {
        out.push(`${b.label}   ->  NOT BUILDABLE`);
        continue;
    }
    const prems = premiumAssignments(model);
    const sets = blankSets(model);
    let best = null;
    const bestBySet = [];
    for (const blanks of sets) {
        let setBest = null;
        for (const prem of prems) {
            const s = minScore(model, prem, blanks);
            if (s === null) continue;
            if (!setBest || s < setBest.score) setBest = { score: s, blanks: blanks.slice(), prem };
        }
        if (!setBest) continue;
        bestBySet.push(setBest);
        if (!best || setBest.score < best.score) best = setBest;
    }
    // final game total: cheapest plays minus the biggest rack we can engineer
    let finalBest = null;
    for (const cand of bestBySet) {
        const ded = rackDeduction(b.cells, cand.blanks);
        const total = cand.score - ded;
        if (!finalBest || total < finalBest.total) finalBest = { total, ded, score: cand.score, blanks: cand.blanks };
    }
    const blankTxt = best.blanks.length
        ? best.blanks.map(k => `${b.cells[k].ch}@${b.cells[k].r},${b.cells[k].c}`).join(' ')
        : 'none';
    const clsTxt = best.prem.cls.map((c, k) => c ? `${b.cells[k].ch}${c}` : null).filter(Boolean).join(' ') || 'no premiums';
    out.push(`${b.label}`);
    out.push(`   min score ${best.score}   blanks: ${blankTxt}   ${prems.length} premium layouts, ${sets.length} blank sets`);
    out.push(`   premiums touched: ${clsTxt}`);
    out.push(`   final game total ${finalBest.total} = plays ${finalBest.score} - rack ${finalBest.ded}`);
    console.log(`[${b.label}] min=${best.score} final=${finalBest.total} (rack ${finalBest.ded}) blanks=[${blankTxt}] (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}
const text = out.join('\n');
writeFileSync(join(__dirname, process.env.OUT ?? 'scratch-min-score.txt'), text + '\n', 'utf-8');
console.log('\n' + text);
