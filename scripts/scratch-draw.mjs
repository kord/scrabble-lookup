// Draw boards two ways: as recorded rows, and transposed, so every maximal word
// reads horizontally in one or the other. Also reports whether a board is its own
// transpose (only possible for square boards).
//
// usage: node scratch-draw.mjs [spec ...]        (no args: check the 29 dead 4x4s)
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

const transpose = (rows) => {
    const H = rows.length, W = Math.max(...rows.map(r => r.length));
    const out = [];
    for (let c = 0; c < W; c++) {
        let s = '';
        for (let r = 0; r < H; r++) s += rows[r][c] ?? '.';
        out.push(s);
    }
    return out;
};
const words = (rows) => {
    const out = [];
    for (const r of rows) for (const m of r.split('.')) if (m.length >= 2) out.push(m);
    return out;
};
const isSymmetric = (rows) => {
    const t = transpose(rows);
    return t.length === rows.length && t.every((s, i) => s === rows[i]);
};
const sideBySide = (a, b, gap = 6) => {
    const h = Math.max(a.length, b.length);
    const w = Math.max(...a.map(s => s.length));
    const lines = [];
    for (let i = 0; i < h; i++) lines.push(`${(a[i] ?? '').padEnd(w)}${' '.repeat(gap)}${b[i] ?? ''}`);
    return lines;
};

// ---- enumerate the dead solid 4x4s (all words dead at both ends, 1..7 ext) ----
const dead4 = (() => {
    const noPre = new Set(), noSuf = new Set();
    for (const w of wordSet) if (w.length > 4 && w.length <= 11) { noPre.add(w.slice(0, 4)); noSuf.add(w.slice(w.length - 4)); }
    return [...wordsOf(4)].filter(w => !noPre.has(w) && !noSuf.has(w));
})();
const all4 = (() => {
    const out = [];
    const pref = new Set();
    for (const w of dead4) for (let i = 1; i <= 4; i++) pref.add(w.slice(0, i));
    const g = [];
    (function dfs(r) {
        if (r === 4) {
            const cols = [0, 1, 2, 3].map(c => g.map(x => x[c]).join(''));
            if (cols.every(w => dead4.includes(w))) out.push(g.slice());
            return;
        }
        for (const w of dead4) {
            let ok = true;
            for (let c = 0; c < 4 && ok; c++) if (!pref.has(g.map(x => x[c]).join('') + w[c])) ok = false;
            if (ok) { g.push(w); dfs(r + 1); g.pop(); }
        }
    })(0);
    return out;
})();

const specs = process.argv.slice(2);
if (!specs.length) {
    const sym = all4.filter(isSymmetric).length;
    console.log(`dead solid 4x4 boards: ${all4.length}`);
    console.log(`of which equal to their own transpose: ${sym}`);
    for (const b of all4) {
        if (!isSymmetric(b)) console.log(`  NOT symmetric: ${b.join(' / ')}  <->  ${transpose(b).join(' / ')}`);
    }
    process.exit(0);
}

for (const spec of specs) {
    const rows = spec.split('/');
    const t = transpose(rows);
    console.log(`${spec}   (${rows.length}x${Math.max(...rows.map(r => r.length))})`);
    console.log(`  rows : ${words(rows).join(' ')}`);
    console.log(`  cols : ${words(t).join(' ')}`);
    console.log(`  own transpose: ${isSymmetric(rows)}`);
    console.log(sideBySide(rows, t).map(l => '  ' + l).join('\n'));
    console.log('');
}
