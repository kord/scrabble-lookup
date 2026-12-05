// Census of all dead 4x4 boards: which are actually CONSTRUCTABLE in a real game
// (tile inventory incl. 2 blanks), and what their build sequences look like.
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

// no word of length L+1..L+7 may take w as prefix / suffix
const noPre = new Map(), noSuf = new Map();
for (let L = 2; L <= 15; L++) {
    const sp = new Set(), ss = new Set();
    for (const w of wordSet) if (w.length > L && w.length <= L + 7) { sp.add(w.slice(0, L)); ss.add(w.slice(w.length - L)); }
    const all = wordsOf(L);
    noPre.set(L, new Set(all.filter(w => !sp.has(w))));
    noSuf.set(L, new Set(all.filter(w => !ss.has(w))));
}
// a full-span 4-letter word must be dead at BOTH ends
const dead4 = [...wordsOf(4)].filter(w => noPre.get(4).has(w) && noSuf.get(4).has(w));

// ------------------------------------------------ enumerate dead 4x4 boards
const boards = [];
const prefixOf4 = new Set();
for (const w of dead4) for (let i = 1; i <= 4; i++) prefixOf4.add(w.slice(0, i));
const grid = [];
const dfs = (r) => {
    if (r === 4) {
        const cols = [0, 1, 2, 3].map(c => grid.map(row => row[c]).join(''));
        if (cols.every(w => dead4.includes(w))) boards.push(grid.map(x => x).concat([cols]));
        return;
    }
    for (const w of dead4) {
        let ok = true;
        for (let c = 0; c < 4 && ok; c++) {
            const pref = grid.map(row => row[c]).join('') + w[c];
            if (!prefixOf4.has(pref)) ok = false;
        }
        if (ok) { grid.push(w); dfs(r + 1); grid.pop(); }
    }
};
dfs(0);

// ------------------------------------------------ tile inventory
const DIST = { a: 9, b: 2, c: 2, d: 4, e: 12, f: 2, g: 3, h: 2, i: 9, j: 1, k: 1, l: 4, m: 2, n: 6, o: 8, p: 2, q: 1, r: 6, s: 4, t: 6, u: 4, v: 2, w: 2, x: 1, y: 2, z: 1 };
const VALUES = { a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3, n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10 };
const BLANKS = 2;

const report = [];
report.push(`dead solid 4x4 boards: ${boards.length}`);
report.push('');
const constructable = [];
for (const b of boards) {
    const rows = b.slice(0, 4), cols = b[4];
    const counts = {};
    for (const row of rows) for (const ch of row) counts[ch] = (counts[ch] || 0) + 1;
    const over = Object.entries(counts).filter(([ch, n]) => n > (DIST[ch] ?? 0));
    const blanksNeeded = over.reduce((s, [ch, n]) => s + (n - DIST[ch]), 0);
    const face = Object.values(VALUES).length ? rows.join('').split('').reduce((s, ch) => s + VALUES[ch], 0) : 0;
    const line = `${rows.join(' / ')}   cols=${cols.join(',')}   face=${face}   blanksNeeded=${blanksNeeded}` +
        (over.length ? `   over: ${over.map(([ch, n]) => `${ch}x${n}(has ${DIST[ch]})`).join(' ')}` : '');
    report.push(line);
    if (blanksNeeded <= BLANKS) constructable.push({ rows, cols, blanksNeeded, face, counts });
}
report.push('');
report.push(`CONSTRUCTABLE (tile inventory incl. ${BLANKS} blanks): ${constructable.length}`);

// ------------------------------------------------ buildability
const key = (r, c) => `${r},${c}`;
function runsOf(letters) { // letters: Map
    const runs = [];
    for (let r = 0; r < 4; r++) {
        let cur = '';
        for (let c = 0; c <= 4; c++) {
            const ch = c < 4 ? letters.get(key(r, c)) : undefined;
            if (ch) cur += ch; else { if (cur.length >= 2) runs.push({ dir: 'row', at: r, w: cur }); cur = ''; }
        }
    }
    for (let c = 0; c < 4; c++) {
        let cur = '';
        for (let r = 0; r <= 4; r++) {
            const ch = r < 4 ? letters.get(key(r, c)) : undefined;
            if (ch) cur += ch; else { if (cur.length >= 2) runs.push({ dir: 'col', at: c, w: cur }); cur = ''; }
        }
    }
    return runs;
}
function valid(letters) {
    for (const run of runsOf(letters)) if (!wordSet.has(run.w)) return false;
    for (const [k, ch] of letters) {
        const [r, c] = k.split(',').map(Number);
        const h = letters.has(key(r, c - 1)) || letters.has(key(r, c + 1));
        const v = letters.has(key(r - 1, c)) || letters.has(key(r + 1, c));
        if (!h && !v) return false;
    }
    return true;
}
function candidatePlays(letters) {
    // contiguous unplaced segment in a row or column, 1..7 tiles, must touch the board
    const out = [];
    for (const dir of ['h', 'v']) {
        for (let a = 0; a < 4; a++) {
            for (let s = 0; s < 4; s++) {
                for (let len = 1; len <= 4; len++) {
                    const cellsList = [];
                    for (let t = 0; t < len; t++) cellsList.push(dir === 'h' ? [a, s + t] : [s + t, a]);
                    if (cellsList.some(([r, c]) => r > 3 || c > 3)) continue;
                    if (cellsList.some(([r, c]) => letters.has(key(r, c)))) continue;
                    if (letters.size > 0 && !cellsList.some(([r, c]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => letters.has(key(r + dr, c + dc))))) continue;
                    out.push({ dir, cells: cellsList });
                }
            }
        }
    }
    return out;
}

function constructions(entry, maxPlays = 8, cap = 20000) {
    const board = new Map();
    entry.rows.forEach((row, r) => [...row].forEach((ch, c) => board.set(key(r, c), ch)));
    const results = [];
    const seq = [];
    const dfsBuild = (letters) => {
        if (results.length >= cap) return;
        if (letters.size === 16) { results.push(seq.map(s => ({ dir: s.dir, cells: s.cells.map(x => x.slice()) }))); return; }
        if (seq.length >= maxPlays) return;
        for (const play of candidatePlays(letters)) {
            const trial = new Map(letters);
            for (const [r, c] of play.cells) trial.set(key(r, c), board.get(key(r, c)));
            if (!valid(trial)) continue;
            seq.push({ dir: play.dir, cells: play.cells });
            dfsBuild(trial);
            seq.pop();
            if (results.length >= cap) return;
        }
    };
    dfsBuild(new Map());
    return results;
}

report.push('');
for (const c of constructable) {
    const seqs = constructions(c);
    const minPlays = seqs.length ? Math.min(...seqs.map(s => s.length)) : Infinity;
    report.push(`  ${c.rows.join(' / ')}  blanks=${c.blanksNeeded}  constructions found=${seqs.length}` +
        `  fewest plays=${minPlays === Infinity ? 'NONE (not constructable)' : minPlays}`);
    if (seqs.length) {
        const best = seqs.find(s => s.length === minPlays);
        report.push(`      example: ${best.map(p => `${p.dir}[${p.cells.map(x => x.join(',')).join(' ')}]`).join(' -> ')}`);
    }
}
const text = report.join('\n');
writeFileSync(join(__dirname, 'scratch-4x4-boards.txt'), text + '\n', 'utf-8');
console.log(text);
