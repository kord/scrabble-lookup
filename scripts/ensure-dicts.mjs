/**
 * ensure-dicts.mjs — Build the compiled dictionaries only if they're missing.
 *
 * `src/dict/compiled/` is gitignored, so a fresh clone has no compiled data and
 * importing `./compiled/manifest` fails. This runs at `postinstall` and
 * `prestart` to generate the chunks on demand — without rebuilding every time.
 *
 * Usage:  node scripts/ensure-dicts.mjs
 */

import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const manifest = join(__dirname, '..', 'src', 'dict', 'compiled', 'manifest.ts');

if (existsSync(manifest)) {
    process.exit(0);
}

console.log('Compiled dictionaries not found — building them (scripts/build-dicts.mjs)...');
execFileSync(process.execPath, [join(__dirname, 'build-dicts.mjs')], { stdio: 'inherit' });
