/**
 * Unit tests for the BiDirectionalDictionary search functions.
 *
 * These build tiny in-memory dictionaries so they run fast and deterministically
 * (no dependency on the ~2.8 MB compiled chunks in src/dict/compiled).
 *
 * NOTE: prefix/suffix/range searches rely on *sorted* arrays, which are only
 * produced by `loadCompiled()` or `finalize()`. The `make()` helper therefore
 * always calls `.finalize()`.
 */
import { BiDirectionalDictionary } from './dict';

/** Build a finalized dictionary from a small word list. */
function make(words: string[]): BiDirectionalDictionary {
    return new BiDirectionalDictionary(words).finalize();
}

const sorted = (xs: string[]) => [...xs].sort();

describe('BiDirectionalDictionary — basics', () => {
    it('counts unique words and ignores duplicates', () => {
        const d = make(['cat', 'cat', 'dog', 'Cat']);
        expect(d.getWordCount()).toBe(2);
        expect(d.getAllWords()).toEqual(['cat', 'dog']);
    });

    it('check() is case-insensitive and trims', () => {
        const d = make(['cat']);
        expect(d.check('cat')).toBe(true);
        expect(d.check('CAT')).toBe(true);
        expect(d.check('  cat ')).toBe(true);
        expect(d.check('dog')).toBe(false);
    });

    it('check() throws on empty input', () => {
        const d = make(['cat']);
        expect(() => d.check('')).toThrow();
        expect(() => d.check('   ')).toThrow();
    });

    it('getAllWords() is ordered by length then alphabetically', () => {
        const d = make(['dog', 'cat', 'an', 'at', 'zoo']);
        expect(d.getAllWords()).toEqual(['an', 'at', 'cat', 'dog', 'zoo']);
    });
});

describe('findValidPrefixes', () => {
    it('finds all prefixes that form longer dictionary words', () => {
        const d = make(['cat', 'scat', 'bobcat', 'cats', 'dogs']);
        // Only words that END with "cat" contribute: scat (s), bobcat (bob)
        expect(sorted(d.findValidPrefixes('cat'))).toEqual(['bob', 's']);
    });

    it('returns [] when no word contains the input as a suffix', () => {
        const d = make(['cat', 'dog']);
        expect(d.findValidPrefixes('zebra')).toEqual([]);
    });

    it('is case-insensitive', () => {
        const d = make(['scat']);
        expect(d.findValidPrefixes('CAT')).toEqual(['s']);
    });

    it('throws on empty input', () => {
        const d = make(['cat']);
        expect(() => d.findValidPrefixes('')).toThrow();
    });
});

describe('findValidSuffixes', () => {
    it('finds all suffixes that form longer dictionary words', () => {
        const d = make(['cat', 'cats', 'cater', 'catty', 'catalog', 'dog']);
        expect(sorted(d.findValidSuffixes('cat'))).toEqual(['alog', 'er', 's', 'ty']);
    });

    it('returns [] when the input is not a prefix of any word', () => {
        const d = make(['cat']);
        expect(d.findValidSuffixes('zebra')).toEqual([]);
    });

    it('throws on empty input', () => {
        const d = make(['cat']);
        expect(() => d.findValidSuffixes('')).toThrow();
    });
});

describe('getWordsStartingWith / getWordsEndingWith', () => {
    it('collects every word with the given prefix (all lengths)', () => {
        const d = make(['cat', 'cats', 'cater', 'catalog', 'dog']);
        expect(sorted(d.getWordsStartingWith('cat'))).toEqual(['cat', 'catalog', 'cater', 'cats']);
    });

    it('collects every word with the given suffix (all lengths)', () => {
        const d = make(['cat', 'scat', 'cats', 'bobcat', 'dog']);
        expect(sorted(d.getWordsEndingWith('cat'))).toEqual(['bobcat', 'cat', 'scat']);
    });

    it('returns [] for an unknown prefix/suffix', () => {
        const d = make(['cat']);
        expect(d.getWordsStartingWith('zzz')).toEqual([]);
        expect(d.getWordsEndingWith('zzz')).toEqual([]);
    });
});

describe('loadCompiled (merge + dedupe + sort)', () => {
    it('loads length-grouped data, dedupes, and sorts', () => {
        const d = new BiDirectionalDictionary();
        d.loadCompiled({ 2: 'ab|aa', 3: 'cba' });
        d.loadCompiled({ 2: 'aa|ac' }); // duplicate "aa" must be skipped
        expect(d.getWordCount()).toBe(4); // aa, ab, ac, cba(->kept as-is)
        expect(d.check('aa')).toBe(true);
        // forward words for len 2 must be sorted for binary search to work
        expect(d.getWordsStartingWith('a')).toEqual(expect.arrayContaining(['aa', 'ab', 'ac']));
    });
});

describe('findAnagrams — exact', () => {
    it('returns all full anagrams of the same length', () => {
        const d = make(['listen', 'silent', 'tinsel', 'enlist', 'banana']);
        const res = d.findAnagrams('listen');
        expect(res.isPartial).toBe(false);
        expect(res.maxLength).toBe(6);
        expect(res.totalTiles).toBe(6);
        expect(sorted(res.matches.map(m => m.word))).toEqual(['enlist', 'listen', 'silent', 'tinsel']);
        expect(res.matches.every(m => m.blanks === 0)).toBe(true);
    });

    it('is case-insensitive and ignores spaces', () => {
        const d = make(['cat', 'act']);
        const res = d.findAnagrams(' C A T ');
        expect(sorted(res.matches.map(m => m.word))).toEqual(['act', 'cat']);
    });

    it('returns empty result for empty or invalid input', () => {
        const d = make(['cat']);
        expect(d.findAnagrams('').matches).toEqual([]);
        expect(d.findAnagrams('   ').matches).toEqual([]);
        expect(d.findAnagrams('cat#').matches).toEqual([]);
        expect(d.findAnagrams('cat(l').matches).toEqual([]); // unbalanced paren
    });
});

describe('findAnagrams — blank tiles (?)', () => {
    it('uses blanks to fill missing letters', () => {
        const d = make(['cat', 'cab', 'car', 'dog']);
        const res = d.findAnagrams('ca?');
        expect(res.isPartial).toBe(false);
        // all matched words are exact-length (3) and use exactly 1 blank, sorted alpha
        expect(res.matches).toEqual([
            { word: 'cab', blanks: 1 },
            { word: 'car', blanks: 1 },
            { word: 'cat', blanks: 1 },
        ]);
    });
});

describe('findAnagrams — flexible groups (xyz)', () => {
    it('treats (xyz) as any one of the letters', () => {
        const d = make(['cats', 'cast', 'acts', 'scat']);
        const res = d.findAnagrams('cat(s)');
        expect(res.isPartial).toBe(false);
        expect(res.maxLength).toBe(4);
        expect(res.totalTiles).toBe(4);
        expect(sorted(res.matches.map(m => m.word))).toEqual(['acts', 'cast', 'cats', 'scat']);
        expect(res.matches.every(m => m.blanks === 0)).toBe(true);
    });

    it('can pick different letters from a multi-letter group', () => {
        const d = make(['star', 'stir', 'stor', 'stur', 'zzzz']);
        const res = d.findAnagrams('st(aeiou)r');
        expect(sorted(res.matches.map(m => m.word))).toEqual(['star', 'stir', 'stor', 'stur']);
    });

    it('combines a group with a blank', () => {
        const d = make(['cast']);
        const res = d.findAnagrams('ca(s)?'); // c,a literal + s from group + t from blank
        expect(res.matches).toEqual([{ word: 'cast', blanks: 1 }]);
    });
});

describe('findAnagrams — longest-makeable fallback', () => {
    it('falls back to the longest makeable words when no full anagram exists', () => {
        const d = make(['cat', 'act', 'tac', 'dog', 'cats']);
        const res = d.findAnagrams('catx'); // 4 tiles, no 4-letter word
        expect(res.isPartial).toBe(true);
        expect(res.totalTiles).toBe(4);
        expect(res.maxLength).toBe(3);
        expect(sorted(res.matches.map(m => m.word))).toEqual(['act', 'cat', 'tac']);
    });

    it('ignores an unsatisfiable group during fallback', () => {
        const d = make(['cat', 'act', 'tac']);
        const res = d.findAnagrams('cat(xyz)'); // 4 tiles; group can't help
        expect(res.isPartial).toBe(true);
        expect(res.maxLength).toBe(3);
        expect(sorted(res.matches.map(m => m.word))).toEqual(['act', 'cat', 'tac']);
    });

    it('returns nothing when no word of any length can be formed', () => {
        const d = make(['dog', 'bird']);
        const res = d.findAnagrams('qxz');
        expect(res.matches).toEqual([]);
        expect(res.isPartial).toBe(false);
    });
});

describe('lazy sorting (no explicit finalize() needed)', () => {
    it('prefix/suffix/range search works on a dictionary built via the constructor', () => {
        // Deliberately NOT calling .finalize()
        const d = new BiDirectionalDictionary(['cat', 'scat', 'bobcat', 'cats', 'cater']);
        expect(sorted(d.findValidPrefixes('cat'))).toEqual(['bob', 's']);
        expect(sorted(d.findValidSuffixes('cat'))).toEqual(['er', 's']);
        expect(sorted(d.getWordsStartingWith('cat'))).toEqual(['cat', 'cater', 'cats']);
        expect(sorted(d.getWordsEndingWith('cat'))).toEqual(['bobcat', 'cat', 'scat']);
    });

    it('picks up words inserted after construction', () => {
        const d = new BiDirectionalDictionary(['cat']);
        d.insert('scat'); // appends an out-of-order word
        expect(sorted(d.findValidPrefixes('cat'))).toEqual(['s']);
    });
});

describe('findAnagrams — result limit', () => {
    it('caps matches and reports truncation', () => {
        const d = make(['abc', 'acb', 'bac', 'bca', 'cab', 'cba']);
        const res = d.findAnagrams('abc', 3);
        expect(res.totalFound).toBe(6);
        expect(res.truncated).toBe(true);
        expect(res.matches.length).toBe(3);
    });

    it('does not truncate when under the limit', () => {
        const d = make(['cat', 'act']);
        const res = d.findAnagrams('cat', 50);
        expect(res.truncated).toBe(false);
        expect(res.totalFound).toBe(res.matches.length);
    });
});
