import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const parts = [0, 1, 2, 3].map((i) => readFileSync(join(here, 'smoke-parts', `part${i}.txt`), 'utf8'));
const bundled = join(here, '.smoke-bundled.mjs');
writeFileSync(bundled, parts.join(''));
const result = spawnSync(process.execPath, [bundled], { stdio: 'inherit' });
process.exit(result.status ?? 1);
