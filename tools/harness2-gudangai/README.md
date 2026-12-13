# GudangAI isolated Harness² evaluation adapter

This integration is CI-only and offline. It evaluates the real Worker intent router against a deterministic scenario corpus. It does not install Harness² in Cloudflare Workers, call production APIs, read spreadsheets, use credentials, write transactions, or deploy.

## Upstream compatibility boundary

The upstream Harness² CLI currently hard-codes its benchmark registry in harness2/cli/_common.py::make_adapter to JobBench, WorkBuddy-Bench, and LAB. The BenchmarkAdapter protocol is documented in harness2/core/spec.py. This repository therefore supplies a standalone evaluation adapter seam, not a claim of a native upstream CLI plugin.

The v1 adapter provides stable task discovery, execution, trajectory capture, deliverable extraction, tree safety validation, and scoring. Train/test splits are explicit in the scenario corpus; each task execution invokes only its selected scenario. Artifact run IDs are restricted to safe path components, and adapter regression tests cover split integrity, path safety, selected-task isolation, and result validation. Candidate harness overlays are rejected. Model-backed Propose–Probe–Compose is not enabled until a separately reviewed runner can apply candidate prompts in an isolated test worker.

## Run locally

Requirements: Node.js 22+ and Python 3.12+.

```bash
node scripts/harness2-gudangai-probe.mjs
python3 tools/harness2-gudangai/test_adapter.py
python3 tools/harness2-gudangai/adapter.py
npm run test:agent
```

The Node probe writes harness2-gudangai-report.json. The Python adapter writes per-scenario evidence under artifacts/harness2-gudangai/. These are local artifacts, not production data.

## Evaluation contract

A scenario passes only when the ordered actual read-action list exactly matches expectedActions. This measures intent routing, not factual warehouse answer quality. Expand with reviewed cases for PO arrival, SKU/entity separation, provenance, stockout assumptions, read-only restrictions, anti-duplicate handling, and unauthorized mutations. The current train/test labels are deterministic routing-evaluation splits, not model-training data.

## Safety and limitations

- The adapter imports the real worker.js router; it does not mock action selection.
- It never invokes the Worker fetch handler or a network client.
- It runs without production environment variables or secrets.
- Harness² model-backed execution is not run in CI; no model cost is incurred.
- A passing score covers only this corpus, not overall agent quality or production correctness.
- Never add .env, Cloudflare/Supabase/Apps Script secrets, customer data, or spreadsheet exports.
- Do not merge or deploy until CI and human review are complete.
