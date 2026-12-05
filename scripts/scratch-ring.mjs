// Scratch: can a 3x3 RING (perimeter of four 3-letter words, empty center) be a
// dead end? It survives the corner argument, but the central hole exposes the
// four side-middle letters to perpendicular hooks. Enumerate rings from the
// 3-letter dead-ends and test for a legal continuation:
//   - fill the center:  D?E and B?G both valid 3-letter words
//   - hook a short word off a side-middle letter (perpendicular, on the outer
//     side, broken by the hole):
//        above B (word ends in B), below G (word starts G),
//        left of D (word ends in D), right of E (word starts E)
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
const isW = (s) => s.length >= 2 && wordSet.has(s);

function deadEnds(len) {
    const t = all.filter(w => w.length === len);
    const head = new Set(), tail = new Set();
    for (const w of all) if (w.length > len) { head.add(w.slice(0, len)); tail.add(w.slice(-len)); }
    return t.filter(w => !head.has(w) && !tail.has(w));
}
const dead3 = deadEnds(3);
const alphabet = 'abcdefghijklmnopqrstuvwxyz'.split('');

// first/last letters of words length 2..8 (<=7 tiles + the hook letter)
const startsWith = new Set(), endsWith = new Set();
for (const w of all) if (w.length >= 2 && w.length <= 8) { startsWith.add(w[0]); endsWith.add(w[w.length - 1]); }

function findContinuation(ring) {
    const { A, B, C, D, E, F, G, H } = ring;
    // center fill
    for (const X of alphabet) {
        if (wordSet.has(D + X + E) && wordSet.has(B + X + G)) return { kind: 'center', letter: X, words: [D + X + E, B + X + G] };
    }
    // side-middle perpendicular hooks
    if (endsWith.has(B)) { return { kind: 'above top-mid', letter: B }; }   // some word ends in B
    if (startsWith.has(G)) { return { kind: 'below bottom-mid', letter: G }; }
    if (endsWith.has(D)) { return { kind: 'left of left-mid', letter: D }; }
    if (startsWith.has(E)) { return { kind: 'right of right-mid', letter: E }; }
    return null;
}

// Build rings: top=ABC, left=ADF, right=CEH, bottom=FGH, all dead-ends.
const rings = [];
for (const T of dead3) {
    const A = T[0], C = T[2];
    for (const L of dead3) {
        if (L[0] !== A) continue;
        const F = L[2], D = L[1];
        for (const R of dead3) {
            if (R[0] !== C) continue;
            const H = R[2], E = R[1];
            for (const Bm of dead3) {
                if (Bm[0] !== F || Bm[2] !== H) continue;
                rings.push({ top: T, left: L, right: R, bottom: Bm, A, B: T[1], C, D, E, F, G: Bm[1], H });
            }
        }
    }
}

let extendable = 0;
const deadRingList = [];
const examples = [];
for (const ring of rings) {
    const cont = findContinuation(ring);
    if (cont) {
        extendable++;
        if (examples.length < 12) examples.push({ ring, cont });
    } else {
        deadRingList.push(ring);
    }
}

const L = [];
L.push(`3-letter dead-ends: ${dead3.join(', ')}`);
L.push(`3x3 rings formable from four 3-letter dead-ends: ${rings.length}`);
L.push(`  extendable (NOT dead ends): ${extendable}`);
L.push(`  no immediate continuation (candidate dead ends): ${deadRingList.length}`);
L.push('');
L.push('Examples of rings + a legal continuation:');
for (const { ring, cont } of examples) {
    L.push('');
    L.push(`  top=${ring.top} left=${ring.left} right=${ring.right} bottom=${ring.bottom}`);
    L.push(`    grid:  ${ring.A} ${ring.B} ${ring.C}`);
    L.push(`           ${ring.D} . ${ring.E}`);
    L.push(`           ${ring.F} ${ring.G} ${ring.H}`);
    L.push(`    continuation: ${cont.kind}${cont.words ? ' -> ' + cont.words.join(' & ') : ' (using letter ' + cont.letter + ')'}`);
}
if (deadRingList.length) {
    L.push('');
    L.push('Candidate dead rings:');
    for (const ring of deadRingList) L.push(`  ${ring.A}${ring.B}${ring.C} / ${ring.D}.${ring.E} / ${ring.F}${ring.G}${ring.H}`);
}

const text = L.join('\n');
writeFileSync(join(__dirname, 'scratch-ring.txt'), text + '\n', 'utf-8');
console.log(text);
