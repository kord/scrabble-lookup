// Dead 4x4 boards: census, buildability, and MINIMUM total score over every
// legal placement (8 symmetries x centre-aligned offsets) and every legal build
// sequence (bitmask DP over valid intermediate boards).
//
// Scoring follows standard rules: premiums only for tiles placed in that turn;
// a word multiplier applies once per qualifying newly placed tile; 50-point
// bingo for a 7-tile play; blanks score 0.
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
const noPre = new Map(), noSuf = new Map();
for (let L = 2; L <= 15; L++) {
    const sp = new Set(), ss = new Set();
    for (const w of wordSet) if (w.length > L && w.length <= L + 7) { sp.add(w.slice(0, L)); ss.add(w.slice(w.length - L)); }
    const all = wordsOf(L);
    noPre.set(L, new Set(all.filter(w => !sp.has(w))));
    noSuf.set(L, new Set(all.filter(w => !ss.has(w))));
}
const dead4 = [...wordsOf(4)].filter(w => noPre.get(4).has(w) && noSuf.get(4).has(w));

// ---------------------------------------------------------------- enumerate
const boards = [];
const prefixOf4 = new Set();
for (const w of dead4) for (let i = 1; i <= 4; i++) prefixOf4.add(w.slice(0, i));
const g = [];
(function dfs(r) {
    if (r === 4) {
        const cols = [0, 1, 2, 3].map(c => g.map(row => row[c]).join(''));
        if (cols.every(w => dead4.includes(w))) boards.push({ rows: g.slice(), cols });
        return;
    }
    for (const w of dead4) {
        let ok = true;
        for (let c = 0; c < 4 && ok; c++) if (!prefixOf4.has(g.map(row => row[c]).join('') + w[c])) ok = false;
        if (ok) { g.push(w); dfs(r + 1); g.pop(); }
    }
})(0);

// ---------------------------------------------------------------- inventory
const DIST = { a: 9, b: 2, c: 2, d: 4, e: 12, f: 2, g: 3, h: 2, i: 9, j: 1, k: 1, l: 4, m: 2, n: 6, o: 8, p: 2, q: 1, r: 6, s: 4, t: 6, u: 4, v: 2, w: 2, x: 1, y: 2, z: 1 };
const VAL = { a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3, n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10 };
const BLANKS = 2;
const ALL = 0xffff;
const key = (r, c) => r * 4 + c;

const out = [];
out.push(`dead solid 4x4 boards: ${boards.length}`);
out.push('');

// ---------------------------------------------------------------- bitmask kit
function runsOfMask(mask) {
    const runs = [];
    for (let r = 0; r < 4; r++) {
        let cur = [];
        for (let c = 0; c <= 4; c++) {
            const on = c < 4 && (mask & (1 << key(r, c)));
            if (on) cur.push(key(r, c));
            else { if (cur.length >= 2) runs.push({ dir: 'row', at: r, cells: cur }); cur = []; }
        }
    }
    for (let c = 0; c < 4; c++) {
        let cur = [];
        for (let r = 0; r <= 4; r++) {
            const on = r < 4 && (mask & (1 << key(r, c)));
            if (on) cur.push(key(r, c));
            else { if (cur.length >= 2) runs.push({ dir: 'col', at: c, cells: cur }); cur = []; }
        }
    }
    return runs;
}
function maskValid(mask, rows) {
    for (const run of runsOfMask(mask)) {
        const w = run.cells.map(k => rows[Math.floor(k / 4)][k % 4]).join('');
        if (!wordSet.has(w)) return false;
    }
    let covered = 0;
    for (const run of runsOfMask(mask)) for (const k of run.cells) covered |= 1 << k;
    return (mask & ~covered) === 0;
}
function playsFrom(mask) {
    const res = [];
    const put = (cells) => {
        let m = 0;
        for (const k of cells) m |= 1 << k;
        if ((m & mask) !== 0) return;
        if (mask !== 0) {
            const touches = cells.some(k => {
                const r = Math.floor(k / 4), c = k % 4;
                return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => {
                    const rr = r + dr, cc = c + dc;
                    return rr >= 0 && rr < 4 && cc >= 0 && cc < 4 && (mask & (1 << key(rr, cc)));
                });
            });
            if (!touches) return;
        }
        res.push(m);
    };
    for (let r = 0; r < 4; r++) for (let s = 0; s < 4; s++) for (let len = 2; len <= 4; len++) {
        if (s + len > 4) continue;
        put(Array.from({ length: len }, (_, t) => key(r, s + t)));
    }
    for (let c = 0; c < 4; c++) for (let s = 0; s < 4; s++) for (let len = 2; len <= 4; len++) {
        if (s + len > 4) continue;
        put(Array.from({ length: len }, (_, t) => key(s + t, c)));
    }
    // single tile plays (they may extend a word or be covered perpendicular)
    for (let k = 0; k < 16; k++) put([k]);
    return res;
}

// premium layout
const TW = new Set(['0,0', '0,7', '0,14', '7,0', '7,14', '14,0', '14,7', '14,14']);
const DW = new Set(['1,1', '2,2', '3,3', '4,4', '10,10', '11,11', '12,12', '13,13', '1,13', '2,12', '3,11', '4,10', '13,1', '12,2', '11,3', '10,4', '7,7']);
const TL = new Set(['1,5', '1,9', '5,1', '5,5', '5,9', '5,13', '9,1', '9,5', '9,9', '9,13', '13,5', '13,9']);
const DL = new Set(['0,3', '0,11', '2,6', '2,8', '3,0', '3,7', '3,14', '6,2', '6,6', '6,8', '6,12', '7,3', '7,11', '8,2', '8,6', '8,8', '8,12', '11,0', '11,7', '11,14', '12,6', '12,8', '14,3', '14,11']);

const TRANSFORMS = [
    (r, c) => [r, c], (r, c) => [c, 3 - r], (r, c) => [3 - r, 3 - c], (r, c) => [3 - c, r],
    (r, c) => [r, 3 - c], (r, c) => [3 - r, c], (r, c) => [c, r], (r, c) => [3 - c, 3 - r],
];

function analyse(board) {
    const rows = board.rows;
    const counts = {};
    for (const row of rows) for (const ch of row) counts[ch] = (counts[ch] || 0) + 1;
    const over = Object.entries(counts).filter(([ch, n]) => n > (DIST[ch] ?? 0));
    const blanksNeeded = over.reduce((s, [ch, n]) => s + (n - DIST[ch]), 0);

    // reachable valid masks
    const valid = new Map();
    const trans = new Map();
    const order = [];
    const queue = [0];
    valid.set(0, true);
    trans.set(0, []);
    while (queue.length) {
        const m = queue.shift();
        order.push(m);
        for (const p of playsFrom(m)) {
            const nm = m | p;
            if (!valid.has(nm)) {
                valid.set(nm, maskValid(nm, rows));
                if (valid.get(nm)) { trans.set(nm, []); queue.push(nm); }
            }
            if (valid.get(nm) && nm !== m) trans.get(m).push({ next: nm, added: p & ~m });
        }
    }
    const reachable = [...valid.keys()].filter(m => valid.get(m)).sort((a, b) => popcount(a) - popcount(b));
    const constructable = valid.get(ALL) === true;

    // fewest plays (BFS on play count)
    let fewest = Infinity;
    if (constructable) {
        const dist = new Map([[0, 0]]);
        const q = [0];
        while (q.length) {
            const m = q.shift();
            if (m === ALL) { fewest = dist.get(m); break; }
            for (const t of trans.get(m) || []) if (!dist.has(t.next)) { dist.set(t.next, dist.get(m) + 1); q.push(t.next); }
        }
    }
    return { board, counts, over, blanksNeeded, trans, reachable, constructable, fewest };
}

function popcount(x) { let n = 0; while (x) { x &= x - 1; n++; } return n; }

// blank assignments: choose which occurrences of over-quota letters are blanks
function blankOptions(info) {
    const opts = [[null, null]]; // [cellIndexA, cellIndexB] that are blanks
    const need = [];
    for (const [ch, n] of info.over) for (let i = 0; i < n - DIST[ch]; i++) need.push(ch);
    if (need.length === 0) return [[]];
    const positions = new Map();
    for (let k = 0; k < 16; k++) {
        const ch = info.board.rows[Math.floor(k / 4)][k % 4];
        if (!positions.has(ch)) positions.set(ch, []);
        positions.get(ch).push(k);
    }
    let combosAcc = [[]];
    for (const ch of need) {
        const next = [];
        for (const acc of combosAcc) {
            for (const p of positions.get(ch)) if (!acc.includes(p)) next.push([...acc, p]);
        }
        combosAcc = next;
    }
    return combosAcc;
}

function scorePlay(prev, next, lettersAbs, blanks) {
    const added = next & ~prev;
    if (added === 0) return { score: 0, words: [] };
    let total = 0;
    const words = [];
    for (const run of runsOfMask(next)) {
        if (!run.cells.some(k => added & (1 << k))) continue;
        let sum = 0, mult = 1, txt = '';
        for (const k of run.cells) {
            const abs = lettersAbs.get(k);
            const isNew = (added & (1 << k)) !== 0;
            let lv = blanks.has(k) ? 0 : VAL[abs.ch] ?? 0;
            txt += abs.ch;
            if (isNew) {
                const pk = `${abs.r},${abs.c}`;
                if (DL.has(pk)) lv *= 2;
                else if (TL.has(pk)) lv *= 3;
                else if (DW.has(pk)) mult *= 2;
                else if (TW.has(pk)) mult *= 3;
            }
            sum += lv;
        }
        total += sum * mult;
        words.push(`${txt}${mult > 1 || run.cells.some(k => added & (1 << k)) ? '' : ''}`);
    }
    if (popcount(added) === 7) total += 50;
    return { score: total, words };
}

// ---------------------------------------------------------------- report
out.push('board                              blanks  constructable  fewestPlays');
for (const b of boards) {
    const info = analyse(b);
    b.info = info;
    out.push(`${b.rows.join(' / ')}   ${String(info.blanksNeeded).padEnd(6)}  ${info.constructable ? 'yes' : 'NO '}           ${info.fewest === Infinity ? '-' : info.fewest}`);
}
const good = boards.filter(b => b.info.blanksNeeded <= BLANKS && b.info.constructable);
out.push('');
out.push(`constructable with tile inventory (+${BLANKS} blanks): ${good.length}`);
for (const b of good) out.push(`   ${b.rows.join(' / ')}   (blanks ${b.info.blanksNeeded}, fewest plays ${b.info.fewest})`);

// ---------------------------------------------------------------- min score
out.push('');
out.push('minimum total score over all centre-aligned placements and build orders:');
let bi = 0;
for (const b of good) {
    bi++;
    const info = b.info;
    let best = null;
    let placementsTried = 0;
    const bt = Date.now();
    console.log(`[score] board ${bi}/${good.length}: ${b.rows.join('/')} reachable=${info.reachable.length} blanks=${info.blanksNeeded}`);
    for (const blanksList of blankOptions(info)) {
        const blanks = new Set(blanksList);
        for (let ti = 0; ti < TRANSFORMS.length; ti++) {
            const T = TRANSFORMS[ti];
            for (let anchor = 0; anchor < 16; anchor++) {
                placementsTried++;
                const [ar, ac] = T(Math.floor(anchor / 4), anchor % 4);
                const dr = 7 - ar, dc = 7 - ac;
                const abs = new Map();
                let ok = true;
                for (let k = 0; k < 16 && ok; k++) {
                    const [r, c] = T(Math.floor(k / 4), k % 4);
                    const R = r + dr, C = c + dc;
                    if (R < 0 || R > 14 || C < 0 || C > 14) { ok = false; break; }
                    abs.set(k, { r: R, c: C, ch: info.board.rows[Math.floor(k / 4)][k % 4] });
                }
                if (!ok) continue;
                const centreKey = [...abs.entries()].find(([, v]) => v.r === 7 && v.c === 7)?.[0];
                if (centreKey === undefined) continue;
                // DP
                const dp = new Map();
                const prevOf = new Map();
                for (const t of info.trans.get(0) || []) {
                    if (!(t.added & (1 << centreKey))) continue;
                    const s = scorePlay(0, t.next, abs, blanks).score;
                    if (!dp.has(t.next) || dp.get(t.next) > s) { dp.set(t.next, s); prevOf.set(t.next, { prev: 0, added: t.added }); }
                }
                for (const m of info.reachable) {
                    if (m === 0 || !dp.has(m)) continue;
                    for (const t of info.trans.get(m) || []) {
                        const s = dp.get(m) + scorePlay(m, t.next, abs, blanks).score;
                        if (!dp.has(t.next) || dp.get(t.next) > s) { dp.set(t.next, s); prevOf.set(t.next, { prev: m, added: t.added }); }
                    }
                }
                if (dp.has(ALL)) {
                    const sc = dp.get(ALL);
                    if (!best || sc < best.score) {
                        const seq = [];
                        let cur = ALL;
                        while (cur !== 0) {
                            const p = prevOf.get(cur);
                            const cellsList = [];
                            for (let k = 0; k < 16; k++) if (p.added & (1 << k)) {
                                const v = abs.get(k);
                                cellsList.push(`${String.fromCharCode(65 + v.r)}${v.c + 1}=${v.ch}`);
                            }
                            seq.unshift(cellsList.join(' '));
                            cur = p.prev;
                        }
                        best = { score: sc, orient: ti, anchor, blanks: [...blanks], seq, abs };
                    }
                }
            }
        }
    }
    if (best) {
        out.push('');
        out.push(`  ${b.rows.join(' / ')}  ->  MINIMUM ${best.score} points (orientation ${best.orient}, blanks on [${best.blanks.join(',')}])`);
        best.seq.forEach((s, i) => out.push(`      play ${i + 1}: ${s}`));
        console.log(`[score]   best ${best.score} pts over ${placementsTried} placements in ${Date.now() - bt}ms`);
    } else {
        out.push(`  ${b.rows.join(' / ')}  ->  no placement/order computable`);
        console.log(`[score]   NONE over ${placementsTried} placements in ${Date.now() - bt}ms`);
    }
}

const text = out.join('\n');
writeFileSync(join(__dirname, 'scratch-4x4-boards.txt'), text + '\n', 'utf-8');
console.log(text);
