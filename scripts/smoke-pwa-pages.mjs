import { writeFileSync, unlinkSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BASE_URL =
  'https://raw.githubusercontent.com/rudivirawan69-cell/gudangai-rudy-pwa/5b9dd5b2a49581415892926a6a19a5118d04eba0/scripts/smoke-pwa-pages.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const baseFile = join(here, '.smoke-base.mjs');
const bundled = join(here, '.smoke-bundled.mjs');
const patchFile = join(here, 'smoke-fix.patch');

const response = await fetch(BASE_URL);
if (!response.ok) throw new Error('Failed to download base smoke script: HTTP ' + response.status);
writeFileSync(baseFile, await response.text());

const patched = spawnSync('patch', ['-o', bundled, baseFile, patchFile], { encoding: 'utf8' });
if (patched.status !== 0) {
  console.error(patched.stdout);
  console.error(patched.stderr);
  throw new Error('Failed to apply scripts/smoke-fix.patch');
}

const result = spawnSync(process.execPath, [bundled], { stdio: 'inherit' });
try { unlinkSync(baseFile); } catch (_) {}
try { unlinkSync(bundled); } catch (_) {}
process.exit(result.status ?? 1);
