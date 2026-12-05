// Scratch: find 3-letter CSW24 words that have NO valid prefix (can't be the
// tail of a longer word) AND NO valid suffix (can't be the head of a longer
// word), and list every longer word that contains each one.
//
// Uses the same word set the app builds: data/CSW22.txt + data/csw-diffs/*.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, '..', 'data');
const DIFFS = join(DATA, 'csw-diffs');

const readList = (p) =>
    readFileSync(p, 'utf-8').split(/\r?\n/).map(w => w.trim().toLowerCase()).filter(Boolean);

// --- Reconstruct CSW (base + yearly diffs), identical to build-dicts.mjs ---
const wordSet = new Set(readList(join(DATA, 'CSW22.txt')));
if (existsSync(DIFFS)) {
    for (const f of readdirSync(DIFFS).filter(f => /\.(added|removed)\.txt$/i.test(f)).sort()) {
        const removing = /\.removed\.txt$/i.test(f);
        for (const w of readList(join(DIFFS, f))) removing ? wordSet.delete(w) : wordSet.add(w);
    }
}

const all = [...wordSet].sort();
const threeLetter = all.filter(w => w.length === 3);

// A 3-letter word has a "valid suffix" iff some longer word starts with it,
// and a "valid prefix" iff some longer word ends with it. Track the first/last
// 3 letters of every longer word.
const head3 = new Set();
const tail3 = new Set();
for (const w of all) {
    if (w.length > 3) {
        head3.add(w.slice(0, 3));
        tail3.add(w.slice(-3));
    }
}

const deadEnds = threeLetter.filter(w => !head3.has(w) && !tail3.has(w));

const lines = [];
lines.push(`Dictionary: CSW24 (${all.length.toLocaleString()} words)`);
lines.push(`3-letter words: ${threeLetter.length.toLocaleString()}`);
lines.push(`No valid prefix AND no valid suffix (can't be hooked either end): ${deadEnds.length}`);
lines.push('='.repeat(90));

let total = 0;
for (const w of deadEnds) {
    const uses = all.filter(x => x.length > 3 && x.includes(w));
    total += uses.length;
    lines.push('');
    lines.push(`${w.toUpperCase()}  — ${uses.length} containing word${uses.length === 1 ? '' : 's'}:`);
    lines.push(uses.length ? '    ' + uses.join(', ') : '    (appears only on its own)');
}

lines.push('');
lines.push(`Total containing-word hits: ${total}`);

const out = lines.join('\n');
writeFileSync(join(__dirname, 'scratch-3letter.txt'), out + '\n', 'utf-8');
console.log(out);
