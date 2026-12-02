/**
 * BiDirectionalPrefixDictionary — Array-based version
 * 
 * Stores words in arrays organized by length:
 *   - forwardWords[length] = string[]  (all words of that length, sorted)
 *   - reverseWords[length] = string[]  (all words reversed, sorted by reversed form)
 * 
 * This allows efficient prefix and suffix lookup without a trie.
 */

export interface AnagramMatch {
    word: string;
    blanks: number;
}

export interface AnagramSearchResult {
    /** Words found (full anagrams, or longest makeable words when isPartial). */
    matches: AnagramMatch[];
    /**
     * True when no word uses every available tile, so we fell back to
     * reporting the longest words that can still be formed from a subset.
     */
    isPartial: boolean;
    /** Length of the returned words. */
    maxLength: number;
    /** Total number of tiles in the query (letters + blanks + groups). */
    totalTiles: number;
    /** Total number of matches found before any limit was applied. */
    totalFound: number;
    /** True when `matches` was capped by the search limit. */
    truncated: boolean;
}

/** Default cap on the number of anagram matches returned. */
export const DEFAULT_ANAGRAM_LIMIT = 200;

export class BiDirectionalDictionary {
    private forwardWords: Map<number, string[]>;  // length → sorted words
    private reverseWords: Map<number, string[]>;  // length → reversed words
    private wordSet: Set<string>;
    private sorted = false;                        // whether buckets are sorted
    public wordCount: number;

    constructor(wordlist: string[] = []) {
        this.forwardWords = new Map();
        this.reverseWords = new Map();
        this.wordSet = new Set();
        this.wordCount = 0;
        if (wordlist.length > 0) {
            this.insertWords(wordlist);
        }
    }

    /**
     * Load words from a compiled Record<length, "word1|word2|..."> format.
     * Words are assumed pre-sorted — no sort step needed.
     * Returns `this` for chaining.
     */
    loadCompiled(data: Record<number, string>): this {
        for (const [lenStr, wordStr] of Object.entries(data)) {
            const len = Number(lenStr);
            const words = wordStr.split('|');

            if (!this.forwardWords.has(len)) {
                this.forwardWords.set(len, []);
                this.reverseWords.set(len, []);
            }

            const fwdArr = this.forwardWords.get(len)!;
            const revArr = this.reverseWords.get(len)!;

            for (const word of words) {
                if (this.wordSet.has(word)) continue; // skip dupes across sources
                this.wordSet.add(word);
                fwdArr.push(word);
                revArr.push(word.split('').reverse().join(''));
                this.wordCount++;
            }
        }

        // Re-sort after merging multiple compiled sources
        for (const [, arr] of this.forwardWords) {
            arr.sort();
        }
        for (const [, arr] of this.reverseWords) {
            arr.sort();
        }
        this.sorted = true;

        return this;
    }

    insertWords(wordlist: string[]) {
        for (const word of wordlist) {
            this.insert(word);
        }
    }

    insert(word: string): boolean {
        if (typeof word !== 'string' || word.trim().length === 0) {
            throw new Error('Word must be a non-empty string');
        }

        const normalizedWord = word.toLowerCase().trim();

        if (this.wordSet.has(normalizedWord)) {
            return false;
        }

        this.wordSet.add(normalizedWord);

        // Store in forward array by length
        const len = normalizedWord.length;
        if (!this.forwardWords.has(len)) {
            this.forwardWords.set(len, []);
        }
        this.forwardWords.get(len)!.push(normalizedWord);

        // Store reversed in reverse array by length
        const reversed = normalizedWord.split('').reverse().join('');
        if (!this.reverseWords.has(len)) {
            this.reverseWords.set(len, []);
        }
        this.reverseWords.get(len)!.push(reversed);

        this.sorted = false;
        this.wordCount++;
        return true;
    }

    /**
     * Sort the arrays for binary search. Safe to call multiple times; it is also
     * invoked lazily (see `ensureSorted`) so callers that build a dictionary via
     * `insert`/`insertWords` don't have to remember to call it.
     */
    finalize(): BiDirectionalDictionary {
        this.sorted = false;
        this.ensureSorted();
        return this;
    }

    /** Sort the length buckets in place if they may be out of order. */
    private ensureSorted(): void {
        if (this.sorted) return;
        for (const arr of this.forwardWords.values()) arr.sort();
        for (const arr of this.reverseWords.values()) arr.sort();
        this.sorted = true;
    }

    check(word: string): boolean {
        if (typeof word !== 'string' || word.trim().length === 0) {
            throw new Error('Word must be a non-empty string');
        }
        return this.wordSet.has(word.toLowerCase().trim());
    }

    getWordCount(): number {
        return this.wordCount;
    }

    getAllWords(): string[] {
        this.ensureSorted();
        const words: string[] = [];
        const sortedLengths = Array.from(this.forwardWords.keys()).sort((a, b) => a - b);
        for (const len of sortedLengths) {
            words.push(...this.forwardWords.get(len)!);
        }
        return words;
    }

    /**
     * Finds all prefixes that can be prepended to the given word
     * to form a valid dictionary word.
     * 
     * Uses the reverse-word arrays: a word ending with our input
     * means the reversed word starts with the reversed input.
     */
    findValidPrefixes(word: string): string[] {
        if (typeof word !== 'string' || word.trim().length === 0) {
            throw new Error('Word must be a non-empty string');
        }

        this.ensureSorted();

        const normalizedWord = word.toLowerCase().trim();
        const reversedWord = normalizedWord.split('').reverse().join('');
        const prefixes: string[] = [];

        // Search through lengths longer than our word
        for (const [len, revWords] of this.reverseWords) {
            if (len <= normalizedWord.length) continue;

            // We need reversed words that START with reversedWord
            // Since revWords is sorted, binary search the range
            const start = this.lowerBound(revWords, reversedWord);
            const end = this.upperBound(revWords, this.nextPrefix(reversedWord));

            for (let i = start; i < end; i++) {
                const revDictWord = revWords[i];
                // The forward version of this dictionary word
                const forwardWord = revDictWord.split('').reverse().join('');
                const prefix = forwardWord.slice(0, forwardWord.length - normalizedWord.length);
                prefixes.push(prefix);
            }
        }

        return [...new Set(prefixes)].sort();
    }

    /**
     * Finds all suffixes that can be appended to the given word
     * to form a valid dictionary word.
     * 
     * Uses the forward-word arrays: a word starting with our input
     * is a suffix candidate.
     */
    findValidSuffixes(word: string): string[] {
        if (typeof word !== 'string' || word.trim().length === 0) {
            throw new Error('Word must be a non-empty string');
        }

        this.ensureSorted();

        const normalizedWord = word.toLowerCase().trim();
        const suffixes: string[] = [];

        // Search through lengths longer than our word
        for (const [len, words] of this.forwardWords) {
            if (len <= normalizedWord.length) continue;

            // We need forward words that START with normalizedWord
            const start = this.lowerBound(words, normalizedWord);
            const end = this.upperBound(words, this.nextPrefix(normalizedWord));

            for (let i = start; i < end; i++) {
                const dictWord = words[i];
                const suffix = dictWord.slice(normalizedWord.length);
                suffixes.push(suffix);
            }
        }

        return [...new Set(suffixes)].sort();
    }

    /**
     * Finds anagrams of the given letters.
     *
     * Supported query syntax:
     *   - Letters a–z            : tiles you hold (multiplicity respected)
     *   - ?                      : a blank/wildcard tile (matches any letter)
     *   - (xyz)                  : a "flexible" tile — any ONE of the letters
     *                              x, y or z may be used once (e.g. a hook onto
     *                              a word already on the board)
     *
     * Behaviour:
     *   1. First looks for a *complete* anagram that uses every available tile
     *      (length === totalTiles).
     *   2. If none exists, falls back to the **longest makeable words** — the
     *      greatest word length < totalTiles for which at least one word can be
     *      formed from a subset of the available tiles. `isPartial` is then true.
     *
     * @param limit Max matches to return (<= 0 means unlimited). Defaults to
     *              `DEFAULT_ANAGRAM_LIMIT`; `truncated`/`totalFound` report cuts.
     */
    findAnagrams(letters: string, limit: number = DEFAULT_ANAGRAM_LIMIT): AnagramSearchResult {
        const empty = (totalTiles = 0): AnagramSearchResult => ({
            matches: [],
            isPartial: false,
            maxLength: 0,
            totalTiles,
            totalFound: 0,
            truncated: false,
        });

        if (typeof letters !== 'string') return empty();

        const parsed = this.parseAnagramQuery(letters);
        if (!parsed || parsed.totalTiles === 0) return empty();

        const { literals, blanks, groups, totalTiles } = parsed;

        const finish = (
            matches: AnagramMatch[],
            isPartial: boolean,
            maxLength: number
        ): AnagramSearchResult => {
            this.sortAnagramMatches(matches);
            const totalFound = matches.length;
            const capped = limit > 0 && totalFound > limit ? matches.slice(0, limit) : matches;
            return {
                matches: capped,
                isPartial,
                maxLength,
                totalTiles,
                totalFound,
                truncated: capped.length < totalFound,
            };
        };

        // 1. Complete anagram — uses every available tile.
        const full = this.collectAnagramMatches(totalTiles, literals, blanks, groups);
        if (full.length > 0) return finish(full, false, totalTiles);

        // 2. Fallback — longest words makeable from a subset of the tiles.
        for (let len = totalTiles - 1; len >= 1; len--) {
            const partial = this.collectAnagramMatches(len, literals, blanks, groups);
            if (partial.length > 0) return finish(partial, true, len);
        }

        return empty(totalTiles);
    }

    /**
     * Parse an anagram query into its component resources.
     * Returns null if the query is malformed.
     */
    private parseAnagramQuery(input: string): {
        literals: Map<string, number>;
        blanks: number;
        groups: Set<string>[];
        totalTiles: number;
    } | null {
        const s = input.toLowerCase().trim();
        if (s.length === 0) return null;

        const literals = new Map<string, number>();
        const groups: Set<string>[] = [];
        let blanks = 0;

        let i = 0;
        while (i < s.length) {
            const ch = s[i];

            if (ch === ' ' || ch === '\t' || ch === '\n') {
                i++;
            } else if (ch === '?') {
                blanks++;
                i++;
            } else if (ch === '(') {
                const close = s.indexOf(')', i + 1);
                if (close === -1) return null; // unbalanced parentheses
                const inner = s.slice(i + 1, close);
                if (!/^[a-z]+$/.test(inner)) return null; // groups hold letters only
                groups.push(new Set(inner.split('')));
                i = close + 1;
            } else if (ch >= 'a' && ch <= 'z') {
                literals.set(ch, (literals.get(ch) || 0) + 1);
                i++;
            } else {
                return null; // invalid character (e.g. stray ')')
            }
        }

        let literalCount = 0;
        for (const c of literals.values()) literalCount += c;
        const totalTiles = literalCount + blanks + groups.length;

        return { literals, blanks, groups, totalTiles };
    }

    /**
     * Collect all dictionary words of `len` letters formable from the
     * available literals, blanks and flexible groups.
     */
    private collectAnagramMatches(
        len: number,
        literals: Map<string, number>,
        blanks: number,
        groups: Set<string>[]
    ): AnagramMatch[] {
        const candidates = this.forwardWords.get(len);
        if (!candidates) return [];

        const out: AnagramMatch[] = [];
        for (const word of candidates) {
            const used = this.canFormWithGroups(word, literals, blanks, groups);
            if (used !== -1) {
                out.push({ word, blanks: used });
            }
        }
        return out;
    }

    private sortAnagramMatches(matches: AnagramMatch[]): void {
        matches.sort((a, b) => {
            if (a.blanks !== b.blanks) return a.blanks - b.blanks;
            return a.word.localeCompare(b.word);
        });
    }

    /**
     * Determine how many blanks are needed to form `word`, preferring literal
     * tiles first, then flexible group tiles, then blanks.
     *
     * @returns number of blanks used, or -1 if the word cannot be formed.
     */
    private canFormWithGroups(
        word: string,
        letters: Map<string, number>,
        blankCount: number,
        groups: Set<string>[]
    ): number {
        const available = new Map(letters);
        const overflow: string[] = [];

        // Use literal tiles first.
        for (const ch of word) {
            const count = available.get(ch) || 0;
            if (count > 0) {
                available.set(ch, count - 1);
            } else {
                overflow.push(ch);
            }
        }

        let blanksNeeded = overflow.length;

        // Cover as many remaining letters as possible with flexible groups.
        // Each group can supply exactly one letter, so this is a bipartite
        // matching (augmenting-path / Kuhn's algorithm).
        if (groups.length > 0 && overflow.length > 0) {
            const groupToOverflow: number[] = new Array(groups.length).fill(-1);

            const tryAssign = (oi: number, visited: boolean[]): boolean => {
                for (let gi = 0; gi < groups.length; gi++) {
                    if (visited[gi]) continue;
                    if (!groups[gi].has(overflow[oi])) continue;
                    visited[gi] = true;
                    if (
                        groupToOverflow[gi] === -1 ||
                        tryAssign(groupToOverflow[gi], visited)
                    ) {
                        groupToOverflow[gi] = oi;
                        return true;
                    }
                }
                return false;
            };

            let matched = 0;
            for (let oi = 0; oi < overflow.length; oi++) {
                const visited = new Array(groups.length).fill(false);
                if (tryAssign(oi, visited)) matched++;
            }
            blanksNeeded = overflow.length - matched;
        }

        if (blanksNeeded > blankCount) return -1;
        return blanksNeeded;
    }

    private lowerBound(sortedArray: string[], target: string): number {
        let lo = 0;
        let hi = sortedArray.length;
        while (lo < hi) {
            const mid = Math.floor((lo + hi) / 2);
            if (sortedArray[mid] < target) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        return lo;
    }

    private upperBound(sortedArray: string[], target: string): number {
        let lo = 0;
        let hi = sortedArray.length;
        while (lo < hi) {
            const mid = Math.floor((lo + hi) / 2);
            if (sortedArray[mid] <= target) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        return lo;
    }

    private nextPrefix(s: string): string {
        // Returns the string immediately after all strings starting with s
        // in lexicographic order (e.g., "abc" → "abd")
        const chars = s.split('');
        for (let i = chars.length - 1; i >= 0; i--) {
            if (chars[i] < 'z') {
                chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
                return chars.join('');
            }
        }
        // All characters are 'z' (or `s` is empty): return a sentinel greater
        // than any word starting with `s`. '{' immediately follows 'z' in ASCII.
        return s + String.fromCharCode(0x7B);
    }

    getWordsStartingWith(prefix: string): string[] {
        this.ensureSorted();
        const normalizedPrefix = prefix.toLowerCase().trim();
        const result: string[] = [];

        // Search forward arrays for words starting with prefix
        for (const [, words] of this.forwardWords) {
            const start = this.lowerBound(words, normalizedPrefix);
            const end = this.upperBound(words, this.nextPrefix(normalizedPrefix));
            for (let i = start; i < end; i++) {
                result.push(words[i]);
            }
        }

        return result;
    }

    getWordsEndingWith(suffix: string): string[] {
        this.ensureSorted();
        const normalizedSuffix = suffix.toLowerCase().trim();
        const reversedSuffix = normalizedSuffix.split('').reverse().join('');
        const result: string[] = [];

        // Search reverse arrays for reversed words starting with reversed suffix
        for (const [, revWords] of this.reverseWords) {
            const start = this.lowerBound(revWords, reversedSuffix);
            const end = this.upperBound(revWords, this.nextPrefix(reversedSuffix));
            for (let i = start; i < end; i++) {
                const revWord = revWords[i];
                result.push(revWord.split('').reverse().join(''));
            }
        }

        return result;
    }
}
