import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const expectedGroup = 'gudangai-canonical-production-deploy';
const workflows = [
  '.github/workflows/webpack.yml',
  '.github/workflows/cloudflare-canonical-recovery.yml',
];

function deployJob(source, file) {
  const lines = source.split(/\\r?\\n/);
  const start = lines.findIndex((line) => /^  deploy:\\s*$/.test(line));
  assert.notEqual(start, -1, `${file}: deploy job is missing`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^  [A-Za-z0-9_-]+:\\s*$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\\n');
}

for (const file of workflows) {
  const source = readFileSync(file, 'utf8');
  const job = deployJob(source, file);
  assert.match(job, /^    concurrency:\\s*$/m, `${file}: deploy job must declare a concurrency lock`);
  assert.match(job, new RegExp(`^      group: ${expectedGroup}$`, 'm'), `${file}: deploy job must use the shared production lock`);
  assert.match(job, /^      cancel-in-progress: false\\s*$/m, `${file}: an active production deployment must never be cancelled`);
}

console.log('Canonical deployment lock contract OK: both production workflows serialize deployments and never cancel an active deploy.');
