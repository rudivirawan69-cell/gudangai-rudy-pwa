import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { detectLiveActions } from '../worker.js';

const args = process.argv.slice(2);
const getArg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const scenarioPath = resolve(getArg('--scenarios') || 'tools/harness2-gudangai/scenarios.json');
const outputPath = resolve(getArg('--output') || 'harness2-gudangai-report.json');
const selectedId = getArg('--scenario');
const document = JSON.parse(readFileSync(scenarioPath, 'utf8'));
const scenarios = selectedId
  ? document.scenarios.filter((scenario) => scenario.id === selectedId)
  : document.scenarios;

if (selectedId && scenarios.length !== 1) {
  throw new Error(`Unknown or duplicate scenario id: ${selectedId}`);
}
if (!scenarios.length) {
  throw new Error('Scenario corpus is empty');
}

const results = scenarios.map((scenario) => {
  const actions = detectLiveActions(scenario.prompt);
  const passed = JSON.stringify(actions) === JSON.stringify(scenario.expectedActions);
  return {
    id: scenario.id,
    domain: scenario.domain,
    split: scenario.split || 'unspecified',
    expectedActions: scenario.expectedActions,
    actualActions: actions,
    passed,
    failure: passed ? null : 'Intent/action mapping mismatch',
  };
});
const report = {
  adapter: 'gudangai-offline-intent-probe',
  version: document.version,
  generatedAt: new Date().toISOString(),
  mode: 'offline-no-network-no-production-credentials',
  total: results.length,
  passed: results.filter((item) => item.passed).length,
  failed: results.filter((item) => !item.passed).length,
  results,
};
writeFileSync(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ total: report.total, passed: report.passed, failed: report.failed, output: outputPath }));
if (report.failed) process.exitCode = 1;
