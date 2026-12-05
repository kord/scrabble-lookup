// Scratch: search the 3-letter and 4-letter CSW24 "dead-end" sets for word
// squares (NxN grids; every row and every column a valid word).
//   - "any"    columns may be any valid N-letter CSW24 word
//   - "closed" columns must themselves come from the dead-end set
// Writes examples to scripts/scratch-squares.txt and prints a summary.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, '..', 'data');
const DIFFS = join(DATA, 'csw-diffs');

const readList = (p) =>
    readFileSync(p, 'utf-8').split(/\r?\n/).map(w => w.trim().toLowerCase()).filter(Boolean);

const wordSet = new Set(readList(join(DATA, 'CSW22.txt')));
if (existsSync(DIFFS)) {
    for (const f of readdirSync(DIFFS).filter(f => /\.(added|removed)\.txt$/i.test(f)).sort()) {
        const removing = /\.removed\.txt$/i.test(f);
        for (const w of readList(join(DIFFS, f))) removing ? wordSet.delete(w) : wordSet.add(w);
    }
}
const all = [...wordSet].sort();

function deadEnds(len) {
    const target = all.filter(w => w.length === len);
    const head = new Set(), tail = new Set();
    for (const w of all) if (w.length > len) { head.add(w.slice(0, len)); tail.add(w.slice(-len)); }
    return target.filter(w => !head.has(w) && !tail.has(w));
}

function prefixSet(words, n) {
    const s = new Set();
    for (const w of words) for (let l = 1; l <= n; l++) s.add(w.slice(0, l));
    return s;
}

// rows ∈ rowWords; every column ∈ colWords. Returns {count, examples[], symCount}
function findSquares(rowWords, colWords, n, maxExamples = 8) {
    const colSet = new Set(colWords);
    const colPrefixSet = prefixSet(colWords, n);
    const colPrefix = new Array(n).fill('');
    const rows = [];
    let count = 0, symCount = 0;
    const examples = [];

    const fullCols = () => {
        const cols = [];
        for (let j = 0; j < n; j++) cols.push(colPrefix[j]);
        return cols;
    };

    function dfs(depth) {
        if (depth === n) {
            for (let j = 0; j < n; j++) if (!colSet.has(colPrefix[j])) return;
            count++;
            const cols = fullCols();
            const symmetric = cols.every((c, j) => c === rows[j]);
            if (symmetric) symCount++;
            if (examples.length < maxExamples) examples.push({ rows: [...rows], cols, symmetric });
            return;
        }
        for (const r of rowWords) {
            const next = new Array(n);
            let ok = true;
            for (let j = 0; j < n; j++) {
                const np = colPrefix[j] + r[j];
                if (!colPrefixSet.has(np)) { ok = false; break; }
                next[j] = np;
            }
            if (!ok) continue;
            const saved = colPrefix.slice();
            for (let j = 0; j < n; j++) colPrefix[j] = next[j];
            rows.push(r);
            dfs(depth + 1);
            rows.pop();
            for (let j = 0; j < n; j++) colPrefix[j] = saved[j];
        }
    }
    dfs(0);
    return { count, symCount, examples };
}

const L = [];
L.push(`Dictionary: CSW24 (${all.length.toLocaleString()} words)`);
L.push('');

const summary = [];
for (const n of [3, 4]) {
    const dead = deadEnds(n);
    const allN = all.filter(w => w.length === n);

    const anyCols = findSquares(dead, allN, n);
    const closed = findSquares(dead, dead, n);

    summary.push(`${n}-letter dead-end set: ${dead.length} words`);
    summary.push(`  squares (columns = any valid ${n}-letter word): ${anyCols.count}  (symmetric: ${anyCols.symCount})`);
    summary.push(`  squares (columns = dead-end set members)      : ${closed.count}  (symmetric: ${closed.symCount})`);

    L.push(`########## ${n}-LETTER DEAD-END WORDS — WORD SQUARES ##########`);
    L.push(`Dead-end words (${dead.length}): ${dead.join(', ')}`);
    L.push('');
    L.push(`--- columns = ANY valid ${n}-letter CSW24 word : ${anyCols.count} squares (symmetric ${anyCols.symCount}) ---`);
    for (const ex of anyCols.examples) {
        L.push(`  ${ex.rows.join(' / ')}   (cols: ${ex.cols.join(' / ')})${ex.symmetric ? '  [symmetric]' : ''}`);
    }
    L.push('');
    L.push(`--- columns = DEAD-END set members (closed) : ${closed.count} squares (symmetric ${closed.symCount}) ---`);
    for (const ex of closed.examples) {
        L.push(`  ${ex.rows.join(' / ')}   (cols: ${ex.cols.join(' / ')})${ex.symmetric ? '  [symmetric]' : ''}`);
    }
    L.push('');
}

writeFileSync(join(__dirname, 'scratch-squares.txt'), L.join('\n') + '\n', 'utf-8');
console.log(summary.join('\n'));
console.log('\nExamples written to scripts/scratch-squares.txt');
