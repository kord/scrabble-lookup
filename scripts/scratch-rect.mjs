// Scratch: search for solid R x C rectangles whose every row-word AND
// column-word is a dead-end (a "block stalemate" candidate). Focus: 3x4 / 4x3.
// Also report 2-letter dead-ends and v-containing dead-ends.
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
const all = [...wordSet];
function deadEnds(len) {
    const t = all.filter(w => w.length === len);
    const head = new Set(), tail = new Set();
    for (const w of all) if (w.length > len) { head.add(w.slice(0, len)); tail.add(w.slice(-len)); }
    return new Set(t.filter(w => !head.has(w) && !tail.has(w)));
}
const de = {}; for (const L of [2, 3, 4, 5]) de[L] = deadEnds(L);

const L = [];
L.push(`dead-ends: 2-letter=${de[2].size}  3-letter=${de[3].size}  4-letter=${de[4].size}  5-letter=${de[5].size}`);
L.push(`2-letter dead-ends: ${[...de[2]].join(', ') || '(none)'}`);
L.push(`v-containing 3-letter dead-ends: ${[...de[3]].filter(w => w.includes('v')).join(', ') || '(none)'}`);
L.push(`v-containing 4-letter dead-ends (count): ${[...de[4]].filter(w => w.includes('v')).length}`);
L.push('');

// R rows x C cols; rows are C-letter words, cols are R-letter words.
function searchRC(R, C) {
    const d3 = [...de[3]]; // small set, 10
    const found = [];
    if (C === 3 && R === 3) {
        for (const a of d3) for (const b of d3) for (const c of d3) {
            const rows = [a, b, c];
            const cols = [0, 1, 2].map(j => rows.map(r => r[j]).join(''));
            if (cols.every(w => de[3].has(w))) found.push({ rows, cols });
        }
    } else if (R === 3 && C === 4) {
        // columns are 3-letter dead-ends
        for (const c0 of d3) for (const c1 of d3) for (const c2 of d3) for (const c3 of d3) {
            const cols = [c0, c1, c2, c3];
            const rows = [0, 1, 2].map(r => cols.map(c => c[r]).join(''));
            if (rows.every(w => de[4].has(w))) found.push({ rows, cols });
        }
    } else if (R === 4 && C === 3) {
        // rows are 3-letter dead-ends
        for (const r0 of d3) for (const r1 of d3) for (const r2 of d3) for (const r3 of d3) {
            const rows = [r0, r1, r2, r3];
            const cols = [0, 1, 2].map(j => rows.map(r => r[j]).join(''));
            if (cols.every(w => de[4].has(w))) found.push({ rows, cols });
        }
    }
    return found;
}

for (const [R, C] of [[3, 3], [3, 4], [4, 3]]) {
    const f = searchRC(R, C);
    L.push(`${R}x${C} solid dead-end rectangles: ${f.length}`);
    for (const { rows } of f.slice(0, 8)) {
        L.push('  ' + rows.join(' / '));
    }
    L.push('');
}

const text = L.join('\n');
writeFileSync(join(__dirname, 'scratch-rect.txt'), text + '\n', 'utf-8');
console.log(text);
