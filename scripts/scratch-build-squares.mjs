// Scratch: for each candidate dead 4x4 square, can it be BUILT from an empty
// board by a legal sequence of plays where, after every play, every maximal run
// of >=2 letters (horizontal & vertical) is a valid CSW24 word and every tile is
// part of such a word?
//   - first play: a single contiguous word of length 2..4 (>=2 letters)
//   - later plays: add a contiguous segment in one row/col, length 1..7, that
//     connects to the existing board (a tile orthogonally touches it)
// Letters are fixed by the target, so a state is a 16-bit mask of filled cells.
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
const isWord = (w) => w.length >= 2 && wordSet.has(w);

const CANDIDATES = [
    ['awfy', 'whoa', 'foxy', 'yays'],
    ['awfy', 'whoa', 'fozy', 'yays'],
    ['gjus', 'jivy', 'uvae', 'syed'],
    ['shhh', 'hmmm', 'hmmm', 'hmmm'],
    ['tecs', 'elhi', 'chez', 'sizy'],
    ['they', 'hiya', 'eyry', 'yays'],
    ['yuch', 'uvae', 'cazh', 'hehs'],
    ['eeew', 'evoe', 'eoan', 'wena'],
];

const FULL = 0xffff;
const cov = new Uint8Array(16);

function analyze(rows) {
    const letters = rows; // letters[r][c]

    // Valid(mask): all runs>=2 are words; every set cell is covered by a run>=2.
    const valid = new Uint8Array(65536);
    for (let mask = 0; mask < 65536; mask++) {
        cov.fill(0);
        let ok = true;
        // rows
        for (let r = 0; r < 4 && ok; r++) {
            let c = 0;
            while (c < 4) {
                if (mask & (1 << (r * 4 + c))) {
                    let c2 = c, w = '';
                    while (c2 < 4 && (mask & (1 << (r * 4 + c2)))) { w += letters[r][c2]; c2++; }
                    if (c2 - c >= 2) {
                        if (!isWord(w)) { ok = false; break; }
                        for (let k = c; k < c2; k++) cov[r * 4 + k] = 1;
                    }
                    c = c2;
                } else c++;
            }
        }
        // cols
        for (let c = 0; c < 4 && ok; c++) {
            let r = 0;
            while (r < 4) {
                if (mask & (1 << (r * 4 + c))) {
                    let r2 = r, w = '';
                    while (r2 < 4 && (mask & (1 << (r2 * 4 + c)))) { w += letters[r2][c]; r2++; }
                    if (r2 - r >= 2) {
                        if (!isWord(w)) { ok = false; break; }
                        for (let k = r; k < r2; k++) cov[k * 4 + c] = 1;
                    }
                    r = r2;
                } else r++;
            }
        }
        if (ok) for (let i = 0; i < 16; i++) if ((mask & (1 << i)) && !cov[i]) { ok = false; break; }
        valid[mask] = ok ? 1 : 0;
    }

    // Move segments: contiguous run within a row or column, 1..4 cells.
    function segments(mask) {
        const out = [];
        for (let r = 0; r < 4; r++) {
            for (let c0 = 0; c0 < 4; c0++) {
                let S = 0;
                for (let len = 1; len <= 4 - c0; len++) {
                    S |= 1 << (r * 4 + c0 + len - 1);
                    if (mask & S) continue;
                    out.push(S);
                }
            }
        }
        for (let c = 0; c < 4; c++) {
            for (let r0 = 0; r0 < 4; r0++) {
                let S = 0;
                for (let len = 1; len <= 4 - r0; len++) {
                    S |= 1 << ((r0 + len - 1) * 4 + c);
                    if (mask & S) continue;
                    out.push(S);
                }
            }
        }
        return out;
    }

    function connected(mask, S) {
        if (mask === 0) return true; // first move
        for (let i = 0; i < 16; i++) {
            if (!(S & (1 << i))) continue;
            const r = (i / 4) | 0, c = i % 4;
            const nb = [];
            if (r > 0) nb.push((r - 1) * 4 + c);
            if (r < 3) nb.push((r + 1) * 4 + c);
            if (c > 0) nb.push(r * 4 + (c - 1));
            if (c < 3) nb.push(r * 4 + (c + 1));
            for (const j of nb) if (mask & (1 << j)) return true;
        }
        return false;
    }

    // BFS over masks.
    const dist = new Int16Array(65536).fill(-1);
    const par = new Int32Array(65536).fill(-1);
    const parMove = new Int32Array(65536).fill(0);
    const queue = [];
    // seed: first move = contiguous segment length>=2 that is itself valid
    const seeds = [];
    {
        for (let r = 0; r < 4; r++) for (let c0 = 0; c0 < 4; c0++) {
            let S = 0;
            for (let len = 1; len <= 4 - c0; len++) {
                S |= 1 << (r * 4 + c0 + len - 1);
                if (len >= 2 && valid[S]) seeds.push(S);
            }
        }
        for (let c = 0; c < 4; c++) for (let r0 = 0; r0 < 4; r0++) {
            let S = 0;
            for (let len = 1; len <= 4 - r0; len++) {
                S |= 1 << ((r0 + len - 1) * 4 + c);
                if (len >= 2 && valid[S]) seeds.push(S);
            }
        }
    }
    for (const S of seeds) if (dist[S] === -1) { dist[S] = 1; par[S] = -1; parMove[S] = S; queue.push(S); }

    let head = 0, found = false;
    while (head < queue.length) {
        const m = queue[head++];
        if (m === FULL) { found = true; break; }
        for (const S of segments(m)) {
            const nm = m | S;
            if (!valid[nm] || dist[nm] !== -1) continue;
            if (!connected(m, S)) continue;
            dist[nm] = dist[m] + 1; par[nm] = m; parMove[nm] = S; queue.push(nm);
        }
    }

    // Reconstruct a sequence if found.
    let sequence = null;
    if (dist[FULL] !== -1) {
        const masks = [];
        let cur = FULL;
        while (cur !== -1) { masks.push(cur); cur = par[cur]; }
        masks.reverse();
        sequence = masks;
    }
    return { valid, seeds: seeds.length, found, dist: dist[FULL], sequence };
}

function cellsOf(S) {
    const out = [];
    for (let i = 0; i < 16; i++) if (S & (1 << i)) out.push([(i / 4) | 0, i % 4]);
    return out;
}
function boardStr(rows, mask) {
    const L = [];
    for (let r = 0; r < 4; r++) {
        let line = '';
        for (let c = 0; c < 4; c++) line += (mask & (1 << (r * 4 + c))) ? rows[r][c] : '.';
        L.push(line.split('').join(' '));
    }
    return L;
}

const OUT = [];
for (const rows of CANDIDATES) {
    const [a, b, c, d] = rows;
    const res = analyze(rows);
    OUT.push('========================================================');
    OUT.push(`Square: ${rows.join(' / ')}`);
    OUT.push(`valid first-move words available: ${res.seeds}`);
    OUT.push(`BUILDABLE via legal plays: ${res.found ? 'YES' : 'no'}${res.found ? `  (${res.dist} plays)` : ''}`);
    if (res.found) {
        OUT.push(`  Play sequence:`);
        let step = 0;
        for (let i = 0; i < res.sequence.length; i++) {
            const m = res.sequence[i];
            step++;
            const added = i === 0 ? m : (m & ~res.sequence[i - 1]);
            const cells = cellsOf(added).map(([r, c]) => `${rows[r][c]}@(${r},${c})`).join(' ');
            OUT.push(`   ${step}. place ${cells}`);
            for (const line of boardStr(rows, m)) OUT.push(`        ${line}`);
        }
    }
    OUT.push('');
}
const text = OUT.join('\n');
writeFileSync(join(__dirname, 'scratch-build-squares.txt'), text + '\n', 'utf-8');
console.log(text);
