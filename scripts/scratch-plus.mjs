// Scratch: can a "+" of two 3-letter dead-end words be a dead end (no legal
// continuation)? A plus = horizontal word H (row 1) and vertical word V (col 1)
// crossing at their shared middle letter. Clean end-cells extend H/V one-sided
// (forbidden if H,V are dead-ends), so only the 4 corner cells can be contacted.
// At a corner, one tile forms two 2-letter words. If any corner admits a legal
// tile, the plus is NOT a dead end.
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
const all = [...wordSet].sort();
const isWord2 = (s) => s.length === 2 && wordSet.has(s);

// 3-letter dead-ends
function deadEnds(len) {
    const t = all.filter(w => w.length === len);
    const head = new Set(), tail = new Set();
    for (const w of all) if (w.length > len) { head.add(w.slice(0, len)); tail.add(w.slice(-len)); }
    return t.filter(w => !head.has(w) && !tail.has(w));
}
const dead3 = deadEnds(3);
const alphabet = 'abcdefghijklmnopqrstuvwxyz'.split('');

// For a plus (H horizontal, V vertical, H[1]===V[1]) return a corner continuation
// if one exists: {corner,letter,words:[..]} else null.
function cornerContinuation(H, V) {
    // tips: left=H[0] (1,0), right=H[2] (1,2), top=V[0] (0,1), bottom=V[2] (2,1)
    // corners create two 2-letter words each.
    const tests = [
        ['top-left', (X) => [`${X}${V[0]}`, `${X}${H[0]}`]],
        ['top-right', (X) => [`${V[0]}${X}`, `${X}${H[2]}`]],
        ['bottom-left', (X) => [`${X}${V[2]}`, `${H[0]}${X}`]],
        ['bottom-right', (X) => [`${V[2]}${X}`, `${H[2]}${X}`]],
    ];
    for (const [name, mk] of tests) {
        for (const X of alphabet) {
            const [w1, w2] = mk(X);
            if (isWord2(w1) && isWord2(w2)) return { corner: name, letter: X, words: [w1, w2] };
        }
    }
    return null;
}

const out = [];
out.push(`3-letter dead-end words: ${dead3.join(', ')}`);
out.push('');

const pluses = [];
for (const H of dead3) for (const V of dead3) if (H[1] === V[1]) pluses.push([H, V]);

let notDead = 0, possibleDead = [];
for (const [H, V] of pluses) {
    const cont = cornerContinuation(H, V);
    if (cont) {
        notDead++;
    } else {
        possibleDead.push([H, V]);
    }
}

out.push(`Total plus shapes (H,V both dead-ends, shared center): ${pluses.length}`);
out.push(`Extendable via a single corner tile (NOT a dead end): ${notDead}`);
out.push(`No single-tile corner continuation (candidate dead ends): ${possibleDead.length}`);
out.push('');

if (possibleDead.length) {
    out.push('Candidate dead ends (no 2-letter corner continuation):');
    for (const [H, V] of possibleDead) out.push(`  H=${H} V=${V}`);
} else {
    out.push('Every plus has at least one legal corner continuation -> NO dead-end plus shapes.');
    out.push('');
    out.push('Examples (H / V -> one legal corner tile):');
    for (const [H, V] of pluses.slice(0, 20)) {
        const c = cornerContinuation(H, V);
        out.push(`  H=${H} V=${V}  -> ${c.corner} tile '${c.letter}' forming ${c.words.join(' & ')}`);
    }
}

const text = out.join('\n');
writeFileSync(join(__dirname, 'scratch-plus.txt'), text + '\n', 'utf-8');
console.log(text);
