import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { detectLiveActions } from '../worker.js';
const args = process.argv.slice(2);
const getArg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const scenarioPath = resolve(getArg('--scenarios') || 'tools/harness2-gudangai/scenarios.json');
const outputPath = resolve(getArg('--output') || 'harness2-gudangai-report.json');
const document = JSON.parse(readFileSync(scenarioPath, 'utf8'));
const results = document.scenarios.map((scenario) => {
  const actions = detectLiveActions(scenario.prompt);
  const passed = JSON.stringify(actions) === JSON.stringify(scenario.expectedActions);
  return { id: scenario.id, domain: scenario.domain, expectedActions: scenario.expectedActions, actualActions: actions, passed, failure: passed ? null : 'Intent/action mapping mismatch' };
});
const report = { adapter: 'gudangai-offline-intent-probe', version: document.version, generatedAt: new Date().toISOString(), mode: 'offline-no-network-no-production-credentials', total: results.length, passed: results.filter(x => x.passed).length, failed: results.filter(x => !x.passed).length, results };
writeFileSync(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ total: report.total, passed: report.passed, failed: report.failed, output: outputPath }));
if (report.failed) process.exitCode = 1;
