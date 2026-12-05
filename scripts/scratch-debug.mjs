import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, '..', 'data');
const DIFFS = join(DATA, 'csw-diffs');
const readList = (p) => readFileSync(p, 'utf-8').split(/\r?\n/).map(w => w.trim().toLowerCase()).filter(Boolean);
const wordSet = new Set(readList(join(DATA, 'CSW22.txt')));
for (const f of readdirSync(DIFFS).filter(f => /\.(added|removed)\.txt$/i.test(f)).sort()) {
    const removing = /\.removed\.txt$/i.test(f);
    for (const w of readList(join(DIFFS, f))) removing ? wordSet.delete(w) : wordSet.add(w);
}
const rows = ['.q..', 'qis.', '.sox', '..xu'];
const m = new Map();
rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') m.set(`${r},${c}`, ch); }));
console.log('base board:', [...m.entries()].map(([k, v]) => `${k}=${v}`).join(' '));
m.set('0,2', 'i');
console.log('after placing i at 0,2:', [...m.entries()].map(([k, v]) => `${k}=${v}`).join(' '));

// print every line's runs
for (let r = 0; r < 4; r++) {
    let cur = '';
    for (let c = 0; c <= 4; c++) {
        const ch = c < 4 ? m.get(`${r},${c}`) : undefined;
        if (ch) cur += ch; else { if (cur.length >= 2) console.log(`  row${r} "${cur}" -> ${wordSet.has(cur)}`); cur = ''; }
    }
}
for (let c = 0; c < 4; c++) {
    let cur = '';
    for (let r = 0; r <= 4; r++) {
        const ch = r < 4 ? m.get(`${r},${c}`) : undefined;
        if (ch) cur += ch; else { if (cur.length >= 2) console.log(`  col${c} "${cur}" -> ${wordSet.has(cur)}`); cur = ''; }
    }
}

// the boardValid used by scratch-board-report.mjs, verbatim
const boardValid = (mm) => {
    const byRow = new Map(), byCol = new Map();
    for (const [k, ch] of mm) {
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
    for (const [r, arr] of byRow) if (!chk(arr, c => `${r},${c}`)) { console.log(`  boardValid: row${r} rejected`); return false; }
    for (const [c, arr] of byCol) if (!chk(arr, r => `${r},${c}`)) { console.log(`  boardValid: col${c} rejected`); return false; }
    for (const k of mm.keys()) if (!covered.has(k)) return false;
    return true;
};
console.log(`boardValid(with i at 0,2): ${boardValid(m)}`);
