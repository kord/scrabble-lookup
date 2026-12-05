// For every empty cell adjacent to a tile, show the two words a single tile
// there would have to form, and which letters satisfy both. This is the "acute
// corner" analysis: a tile that forms two words at once is a free hook, and it
// only fails if the letter sets are disjoint.
//
// usage: node scratch-frontier.mjs "..T../.WUD./TUTUS/.DUO./..S.."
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

const spec = process.argv[2] ?? '..T../.WUD./TUTUS/.DUO./..S..';
const rows = spec.split('/').map(r => r.toLowerCase());
const H = rows.length, W = Math.max(...rows.map(r => r.length));
const at = (r, c) => (r < 0 || r >= H || c < 0 || c >= W || !rows[r][c] || rows[r][c] === '.') ? null : rows[r][c];
const key = (r, c) => `${r},${c}`;
const filled = new Set();
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (at(r, c)) filled.add(key(r, c));

// build the word a tile at (r,c) would have to complete along one axis
const pattern = (r, c, dr, dc) => {
    let back = [], fwd = [];
    for (let k = 1; ; k++) {
        const ch = at(r - dr * k, c - dc * k);
        if (!ch) break;
        back.unshift(ch);
    }
    for (let k = 1; ; k++) {
        const ch = at(r + dr * k, c + dc * k);
        if (!ch) break;
        fwd.push(ch);
    }
    return { text: back.join('') + '?' + fwd.join(''), len: back.length + 1 + fwd.length, free: back.length };
};

const out = [];
out.push(`${spec}   (${H}x${W})`);
out.push('');
let frontier = 0, hookable = 0;
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (filled.has(key(r, c))) continue;
    const adj = [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dr, dc]) => at(r + dr, c + dc));
    if (!adj) continue;
    frontier++;
    const h = pattern(r, c, 0, 1);
    const v = pattern(r, c, 1, 0);
    const needH = h.len >= 2, needV = v.len >= 2;
    const works = [];
    for (const x of 'abcdefghijklmnopqrstuvwxyz') {
        const hw = h.text.replace('?', x);
        const vw = v.text.replace('?', x);
        if (needH && !wordSet.has(hw)) continue;
        if (needV && !wordSet.has(vw)) continue;
        works.push(x);
    }
    if (works.length) hookable++;
    const fmt = (p) => needH === false && p.len === 1 ? '—' : `${p.text} (${p.len})`;
    out.push(`  (${r},${c})  across ${fmt(h).padEnd(12)}  down ${fmt(v).padEnd(12)}  ` +
        (works.length ? `works: ${works.slice(0, 8).join(' ')}${works.length > 8 ? ` +${works.length - 8}` : ''}` : 'BLOCKED'));
}
out.push('');
out.push(`frontier cells: ${frontier}   of which a single tile still fits: ${hookable}`);

// multi-tile: for each maximal empty gap inside the bbox, can some run of tiles fill it?
out.push('');
out.push('multi-tile gaps (runs of empty cells between tiles, 2..7 long):');
let gaps = 0;
for (let r = 0; r < H; r++) {
    let c = 0;
    while (c < W) {
        if (filled.has(key(r, c))) { c++; continue; }
        let e = c;
        while (e < W && !filled.has(key(r, e))) e++;
        const len = e - c;
        if (len >= 2 && len <= 7 && (c > 0 && filled.has(key(r, c - 1))) && (e < W && filled.has(key(r, e)))) {
            const left = [], right = [];
            for (let k = c - 1; k >= 0 && at(r, k); k--) left.unshift(at(r, k));
            for (let k = e; k < W && at(r, k); k++) right.push(at(r, k));
            out.push(`  row${r} gap cols ${c}..${e - 1} (${len}): "${left.join('')}" + ${len} + "${right.join('')}"`);
            gaps++;
        }
        c = e;
    }
}
if (!gaps) out.push('  none fully enclosed by tiles on one row');
console.log(out.join('\n'));
