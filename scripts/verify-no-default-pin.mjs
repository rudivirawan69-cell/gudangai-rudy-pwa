#!/usr/bin/env node
/**
 * Regression check for Issue #346.
 * Ensures production build (dist/) does not contain the former default PIN
 * or DEFAULT_PIN identifier.
 *
 * Usage (after `npm run build`):
 *   node scripts/verify-no-default-pin.mjs
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const DIST = 'dist';
const FORBIDDEN = ['6969', 'DEFAULT_PIN'];

async function collectFiles(dir, acc = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') {
      console.error(`Directory "${dir}" not found. Run "npm run build" first.`);
      process.exit(2);
    }
    throw err;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(full, acc);
    } else if (entry.isFile()) {
      acc.push(full);
    }
  }
  return acc;
}

async function main() {
  const files = await collectFiles(DIST);
  const violations = [];

  for (const file of files) {
    // Skip binary-ish or non-text assets by extension
    if (/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|eot|mp3|mp4|webm|svg)$/i.test(file)) continue;

    let content;
    try {
      content = await readFile(file, 'utf8');
    } catch {
      continue; // binary or unreadable
    }

    for (const needle of FORBIDDEN) {
      if (content.includes(needle)) {
        violations.push({ file, needle });
      }
    }
  }

  if (violations.length > 0) {
    console.error('SECURITY REGRESSION (Issue #346): forbidden strings found in production bundle:');
    for (const v of violations) {
      console.error(`  - ${v.file} contains "${v.needle}"`);
    }
    process.exit(1);
  }

  console.log(`OK: no DEFAULT_PIN / 6969 found in ${files.length} files under ${DIST}/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
