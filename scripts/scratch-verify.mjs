// Verify a claimed dead board independently of the search code paths.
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

const rows = ['.fe..', 'kaes.', '.dewy', '.swy.'];
console.log('rows:');
const cells = new Map();
rows.forEach((row, r) => {
    console.log(`  ${row}`);
    [...row].forEach((ch, c) => { if (ch !== '.') cells.set(`${r},${c}`, ch); });
});
console.log(`\n${cells.size} tiles`);

// columns, printed raw
const W = Math.max(...rows.map(r => r.length)), H = rows.length;
console.log('\ncolumns as read off the grid:');
for (let c = 0; c < W; c++) {
    let s = '';
    for (let r = 0; r < H; r++) s += rows[r][c] === '.' ? '_' : rows[r][c];
    console.log(`  col${c}: ${s}`);
}

// every maximal run, straight from the grid (no shared code)
const runs = [];
for (let r = 0; r < H; r++) {
    let cur = '';
    for (let c = 0; c <= W; c++) {
        const ch = c < W ? rows[r][c] : '.';
        if (ch !== '.') cur += ch;
        else { if (cur.length >= 2) runs.push({ dir: 'row', at: r, w: cur }); cur = ''; }
    }
}
for (let c = 0; c < W; c++) {
    let cur = '';
    for (let r = 0; r <= H; r++) {
        const ch = r < H ? rows[r][c] : '.';
        if (ch !== '.') cur += ch;
        else { if (cur.length >= 2) runs.push({ dir: 'col', at: c, w: cur }); cur = ''; }
    }
}
console.log('\nmaximal runs and dictionary membership:');
let allWords = true;
for (const r of runs) {
    const ok = wordSet.has(r.w);
    if (!ok) allWords = false;
    console.log(`  ${r.dir}${r.at} "${r.w}" -> ${ok ? 'WORD' : '*** NOT A WORD ***'}`);
}
console.log(`\nall runs are words: ${allWords}`);

// what can be placed in each empty cell that keeps every run a word?
const key = (r, c) => `${r},${c}`;
const cellsFrom = (extra) => {
    const m = new Map(cells);
    for (const [k, v] of extra) m.set(k, v);
    return m;
};
const validBoard = (m) => {
    const byRow = new Map(), byCol = new Map();
    for (const [k, ch] of m) {
        const [r, c] = k.split(',').map(Number);
        (byRow.get(r) ?? byRow.set(r, []).get(r)).push([c, ch]);
        (byCol.get(c) ?? byCol.set(c, []).get(c)).push([r, ch]);
    }
    const covered = new Set();
    const chk = (arr, f, dir) => {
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

console.log(`\nboard is valid: ${validBoard(cells)}`);

// single-tile legal fills, exhaustive over every cell in the bbox+1
const single = [];
for (let r = -1; r <= H; r++) for (let c = -1; c <= W; c++) {
    if (cells.has(key(r, c))) continue;
    const adj = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => cells.has(key(r + dr, c + dc)));
    if (!adj) continue;
    for (const ch of 'abcdefghijklmnopqrstuvwxyz') {
        if (validBoard(cellsFrom([[key(r, c), ch]]))) single.push(`(${r},${c})='${ch}'`);
    }
}
console.log(`legal single-tile moves: ${single.length}${single.length ? '  ' + single.slice(0, 12).join(' ') : ''}`);

// two-tile moves along a line (all pairs inside bbox+1)
const two = [];
for (const dir of ['h', 'v']) {
    for (let a = -1; a <= (dir === 'h' ? W : H); a++) {
        for (let b = -1; b <= (dir === 'h' ? W : H); b++) {
            for (let len = 2; len <= 7; len++) {
                const spots = [];
                for (let t = 0; t < len; t++) spots.push(dir === 'h' ? [a, b + t] : [a + t, b]);
                if (spots.some(([r, c]) => cells.has(key(r, c)))) continue;
                if (!spots.some(([r, c]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => cells.has(key(r + dr, c + dc))))) continue;
                // sample: only report the first few letters that work, using a word-driven search
                const pat = spots.length;
                for (const w of wordSet) {
                    if (w.length !== pat) continue;
                    let ok2 = true;
                    for (let t = 0; t < len && ok2; t++) {
                        const [r, c] = spots[t];
                        if (!validBoard(cellsFrom(spots.map(([rr, cc], i) => [key(rr, cc), w[i]])))) ok2 = false;
                    }
                    if (ok2) { two.push(`${dir} ${spots.map(s => s.join(',')).join(' ')} "${w}"`); break; }
                }
            }
        }
    }
}
console.log(`legal 2..7-tile moves found: ${two.length}`);
for (const t of two.slice(0, 8)) console.log('   ' + t);
