// Scratch: same analysis as scratch-3letter.mjs but for 4-letter CSW24 words.
// Writes the full listing to scripts/scratch-4letter.txt and prints only a summary.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, '..', 'data');
const DIFFS = join(DATA, 'csw-diffs');
const LEN = 4;

const readList = (p) =>
    readFileSync(p, 'utf-8').split(/\r?\n/).map(w => w.trim().toLowerCase()).filter(Boolean);

// Reconstruct CSW (base + yearly diffs), identical to build-dicts.mjs
const wordSet = new Set(readList(join(DATA, 'CSW22.txt')));
if (existsSync(DIFFS)) {
    for (const f of readdirSync(DIFFS).filter(f => /\.(added|removed)\.txt$/i.test(f)).sort()) {
        const removing = /\.removed\.txt$/i.test(f);
        for (const w of readList(join(DIFFS, f))) removing ? wordSet.delete(w) : wordSet.add(w);
    }
}

const all = [...wordSet].sort();
const target = all.filter(w => w.length === LEN);

// head/tail N-grams of longer words: a word here can be extended at that end.
const headN = new Set();
const tailN = new Set();
for (const w of all) {
    if (w.length > LEN) {
        headN.add(w.slice(0, LEN));
        tailN.add(w.slice(-LEN));
    }
}

const deadEnds = target.filter(w => !headN.has(w) && !tailN.has(w));

const results = deadEnds.map(w => ({
    w,
    uses: all.filter(x => x.length > LEN && x.includes(w)),
}));

// ---- Full text file ----
const lines = [];
lines.push(`Dictionary: CSW24 (${all.length.toLocaleString()} words)`);
lines.push(`${LEN}-letter words: ${target.length.toLocaleString()}`);
lines.push(`No valid prefix AND no valid suffix (can't be hooked either end): ${deadEnds.length}`);
lines.push('='.repeat(90));
for (const { w, uses } of results) {
    lines.push('');
    lines.push(`${w.toUpperCase()}  — ${uses.length} containing word${uses.length === 1 ? '' : 's'}:`);
    lines.push(uses.length ? '    ' + uses.join(', ') : '    (appears only on its own)');
}
const totalHits = results.reduce((s, r) => s + r.uses.length, 0);
lines.push('');
lines.push(`Total containing-word hits: ${totalHits}`);
writeFileSync(join(__dirname, 'scratch-4letter.txt'), lines.join('\n') + '\n', 'utf-8');

// ---- Console summary only ----
const zero = results.filter(r => r.uses.length === 0);
const max = results.reduce((a, b) => (b.uses.length > a.uses.length ? b : a), results[0] ?? { w: '-', uses: [] });
const buckets = { '0': 0, '1-4': 0, '5-19': 0, '20-99': 0, '100+': 0 };
for (const { uses } of results) {
    const n = uses.length;
    if (n === 0) buckets['0']++;
    else if (n <= 4) buckets['1-4']++;
    else if (n <= 19) buckets['5-19']++;
    else if (n <= 99) buckets['20-99']++;
    else buckets['100+']++;
}

console.log(`Dictionary: CSW24 (${all.length.toLocaleString()} words)`);
console.log(`${LEN}-letter words: ${target.length.toLocaleString()}`);
console.log(`Dead ends (no head hook, no tail hook): ${deadEnds.length}`);
console.log(`  appearing only on their own (0 interior uses): ${zero.length}`);
console.log(`  total containing-word hits: ${results.reduce((s, r) => s + r.uses.length, 0)}`);
console.log(`  most-embedded: ${max.w.toUpperCase()} (${max.uses.length})`);
console.log(`  uses histogram: ${JSON.stringify(buckets)}`);
console.log(`\nFull listing written to scripts/scratch-4letter.txt`);
