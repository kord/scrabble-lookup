// Show the actual cheapest construction of a board, play by play, with every
// bonus annotated. Same search as scratch-min-score.mjs (optimal blanks, deduped
// premium layouts, legal intermediate boards only) plus parent pointers so the
// winning sequence can be replayed.
//
// usage: node scratch-best-play.mjs ".fy./faan/yae./.n.."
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
    return TW.has(k) ? 'TW' : DW.has(k) ? 'DW' : TL.has(k) ? 'TL' : DL.has(k) ? 'DL' : '';
};
const squareName = (r, c) => `${String.fromCharCode(65 + r)}${c + 1}`;
const popcount = (x) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };

const spec = process.argv[2] ?? '.fy./faan/yae./.n..';
const rows = spec.split('/').map(row => row.toLowerCase());
const cells = [];
for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
    if (rows[r][c] && rows[r][c] !== '.') cells.push({ r, c, ch: rows[r][c] });
}
const N = cells.length;
const H = Math.max(...cells.map(x => x.r)) + 1;
const W = Math.max(...cells.map(x => x.c)) + 1;
const bit = new Map(cells.map((x, i) => [`${x.r},${x.c}`, i]));
const ALL = (1 << N) - 1;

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
const maskValid = (mask) => {
    for (const run of runsOfMask(mask)) if (!wordSet.has(run.map(k => cells[k].ch).join(''))) return false;
    let cov = 0;
    for (const run of runsOfMask(mask)) for (const k of run) cov |= 1 << k;
    return (mask & ~cov) === 0;
};
const trans = new Map([[0, []]]);
const validCache = new Map([[0, true]]);
const queue = [0];
const order = [];
while (queue.length) {
    const m = queue.shift();
    order.push(m);
    for (const dir of ['h', 'v']) {
        for (let a = 0; a < (dir === 'h' ? H : W); a++) {
            const line = [];
            for (let t = 0; t < (dir === 'h' ? W : H); t++) {
                const k = dir === 'h' ? `${a},${t}` : `${t},${a}`;
                if (bit.has(k)) line.push(bit.get(k));
            }
            for (let s = 0; s < line.length; s++) for (let len = 1; len <= Math.min(7, line.length - s); len++) {
                const seg = line.slice(s, s + len);
                const first = cells[seg[0]], last = cells[seg[len - 1]];
                if ((dir === 'h' ? last.c - first.c : last.r - first.r) !== len - 1) continue;
                let p = 0;
                for (const k of seg) p |= 1 << k;
                if (p & m) continue;
                if (m !== 0) {
                    const touch = seg.some(k => {
                        const x = cells[k];
                        return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => {
                            const kk = `${x.r + dr},${x.c + dc}`;
                            return bit.has(kk) && (m & (1 << bit.get(kk)));
                        });
                    });
                    if (!touch) continue;
                }
                const nm = m | p;
                let v = validCache.get(nm);
                if (v === undefined) { v = maskValid(nm); validCache.set(nm, v); }
                if (!v) continue;
                if (!trans.has(nm)) { trans.set(nm, []); queue.push(nm); }
                trans.get(m).push({ next: nm, added: p & ~m });
            }
        }
    }
}
if (!validCache.get(ALL)) {
    console.log(`${spec}  ->  NOT BUILDABLE`);
    process.exit(0);
}

// ---- premium layouts (deduped), keeping one concrete placement for display
const layouts = [];
{
    const seen = new Set();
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
            if (seen.has(sig)) continue;
            seen.add(sig);
            layouts.push({ cls, abs, anchor });
        }
    }
}

// ---- blank sets
const counts = {};
for (const x of cells) counts[x.ch] = (counts[x.ch] || 0) + 1;
const feasible = (set) => {
    const used = { ...counts };
    for (const k of set) used[cells[k].ch]--;
    return Object.entries(used).every(([ch, n]) => n <= (DIST[ch] ?? 0));
};
const blankSets = [[]];
for (let a = 0; a < N; a++) {
    if (feasible([a])) blankSets.push([a]);
    for (let b = a + 1; b < N; b++) if (feasible([a, b])) blankSets.push([a, b]);
}

function analyse(layout, blanks) {
    const isBlank = new Uint8Array(N);
    for (const k of blanks) isBlank[k] = 1;
    const letterMult = layout.cls.map(c => c === 'DL' ? 2 : c === 'TL' ? 3 : 1);
    const wordMult = layout.cls.map(c => c === 'DW' ? 2 : c === 'TW' ? 3 : 1);
    const scoreOf = (prev, next) => {
        const added = next & ~prev;
        const words = [];
        let total = 0;
        for (const run of runsOfMask(next)) {
            if (!run.some(k => added & (1 << k))) continue;
            let sum = 0, mult = 1, txt = '';
            const parts = [];
            for (const k of run) {
                txt += cells[k].ch;
                const isNew = (added & (1 << k)) !== 0;
                const base = VAL[cells[k].ch];
                if (isNew) {
                    mult *= wordMult[k];                       // a blank still sits on the square
                    if (isBlank[k]) { parts.push(`${cells[k].ch}=blank(0)`); continue; }
                    sum += base * letterMult[k];
                    parts.push(`${cells[k].ch}=${base}${letterMult[k] > 1 ? `x${letterMult[k]}(${layout.cls[k]})` : ''}${wordMult[k] > 1 ? ` w${layout.cls[k]}` : ''}`);
                } else {
                    if (isBlank[k]) { parts.push(`${cells[k].ch}=blank(0)`); continue; }
                    sum += base;
                    parts.push(`${cells[k].ch}=${base} (already on board)`);
                }
            }
            total += sum * mult;
            words.push({ txt, sum, mult, score: sum * mult, parts });
        }
        if (popcount(added) === 7) total += 50;
        return { total, words };
    };
    const dp = new Map();
    const parent = new Map();
    for (const t of trans.get(0) || []) {
        if (!(t.added & (1 << layout.anchor))) continue;
        const s = scoreOf(0, t.next).total;
        if (!dp.has(t.next) || dp.get(t.next) > s) { dp.set(t.next, s); parent.set(t.next, { prev: 0, added: t.added }); }
    }
    for (const m of order) {
        if (!m || !dp.has(m)) continue;
        for (const t of trans.get(m) || []) {
            const s = dp.get(m) + scoreOf(m, t.next).total;
            if (!dp.has(t.next) || dp.get(t.next) > s) { dp.set(t.next, s); parent.set(t.next, { prev: m, added: t.added }); }
        }
    }
    if (!dp.has(ALL)) return null;
    const chain = [];
    let cur = ALL;
    while (cur !== 0) {
        const p = parent.get(cur);
        chain.unshift({ prev: p.prev, added: p.added, score: scoreOf(p.prev, cur) });
        cur = p.prev;
    }
    return { score: dp.get(ALL), chain };
}

let best = null;
for (const blanks of blankSets) {
    for (const layout of layouts) {
        const r = analyse(layout, blanks);
        if (r && (!best || r.score < best.score)) best = { ...r, blanks, layout };
    }
}

const L = [];
L.push(`${spec.replace(/\//g, '   ')}`);
L.push(`cheapest construction: ${best.score} points`);
L.push(`blank(s): ${best.blanks.map(k => `${cells[k].ch} at ${squareName(best.layout.abs[k].R, best.layout.abs[k].C)}`).join(', ') || 'none'}`);
L.push('');
let running = 0;
best.chain.forEach((play, i) => {
    const newCells = [];
    for (let k = 0; k < N; k++) if (play.added & (1 << k)) {
        const a = best.layout.abs[k];
        const cls = best.layout.cls[k];
        newCells.push(`${squareName(a.R, a.C)}=${cells[k].ch}${best.blanks.includes(k) ? '(blank)' : ''}${cls ? ` on ${cls}` : ''}`);
    }
    running += play.score.total;
    L.push(`play ${i + 1}: ${newCells.join('  ')}`);
    for (const w of play.score.words) {
        L.push(`    ${w.txt.padEnd(6)} = (${w.parts.join(' + ')}) ${w.mult > 1 ? `x${w.mult} word` : ''} = ${w.score}`);
    }
    L.push(`    play total ${play.score.total}   running ${running}`);
});
L.push('');
L.push(`TOTAL ${best.score}`);

// Frank's rule: nobody may refuse an allowable play or trade, so the game must
// still have been live after every play except the last.
let endedEarly = 0, walked = 0;
best.chain.forEach((play, i) => {
    walked |= play.added;
    if (i < best.chain.length - 1 && (trans.get(walked) || []).length === 0) endedEarly = i + 1;
});
L.push('');
L.push(`position dead before the last play: ${endedEarly ? `YES, after play ${endedEarly}` : 'no'}`);
L.push(`Frank-style total, both racks traded down to seven 1-point tiles:`);
L.push(`  ${best.score} plays - 7 - 7 = ${best.score - 14}`);
console.log(L.join('\n'));
