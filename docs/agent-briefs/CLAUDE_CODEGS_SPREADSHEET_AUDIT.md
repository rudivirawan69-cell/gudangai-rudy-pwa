# Agent Brief — Claude: Code.gs & Spreadsheet Forensic Audit

Role: Principal Apps Script Architect, Spreadsheet Data Architect, and Operational Process Auditor.
Repository: `rudivirawan69-cell/gudangai-rudy-pwa`
Main audited commit: `1b132f02eecedecb22ee8db8babc94096bd121a2`

## Mission

Build one accurate, evidence-backed model of the Apps Script backend and the actual active December 2026 warehouse workbooks. This is a read-only audit. Do not deploy or write to production.

## Known repository baseline

Three source candidates exist and are not identical:

| Source | Lines | Top-level functions | Status |
|---|---:|---:|---|
| `Code.gs` | 4,601 | 182 | Main-branch repository snapshot |
| `audit-apps-script/Code_GudangAI_V6.6.5_COMBINED_PRODUCTION_FIXES.gs` | 4,713 | 178 | Audit candidate |
| `audit-apps-script/Code_GudangAI_V6.6.5_RELEASE_CANDIDATE.gs` | 4,179 | 172 | Release candidate |

All three declare `BACKEND_VERSION = 6.6.5+DEPLOY-READY`, but that shared constant does not make their code equivalent. The root source has a `getAgentKnowledge` handler and `getStockoutRisk`; the two candidate files do not.

The root `getAgentKnowledge(params)` currently returns only a manifest: spreadsheet title, sheet names, index, last row, last column, hidden state, count, and sourceReadAt. It does not return full source-code context, formulas, or a complete operational knowledge graph.

The repository includes older audit documents whose function counts and statements about missing `getAgentKnowledge` are stale against the audited main commit. Treat historical docs as evidence of past state, not current truth.

## Phase CL-A1 — Identify the deployed project

Obtain owner-authorized read-only access to the active FRONT and BACK Apps Script projects. Record:
- Apps Script project/deployment identity;
- deployed version and deployment timestamp;
- active source files and their content hashes;
- Script Properties names (never values for secrets);
- installed triggers and handler names;
- bound spreadsheet titles and IDs, safely redacting IDs in public reports.

Do not infer deployed code from GitHub. If access is unavailable, mark this phase BLOCKED and continue static source audit separately.

## Phase CL-A2 — Full source inventory

For each actual project file, enumerate:
- every function and constant;
- parameters and return structures;
- functions called and callers;
- external APIs/services;
- PropertiesService, CacheService, LockService, triggers, email, and logging;
- SpreadsheetApp reads, writes, inserts, deletes, formats, and protections;
- authentication and authorization checks;
- exceptions and error envelopes.

Build a dispatcher matrix for both doPost and doGet. Classify every action as read, write, admin, maintenance, or setup. Detect side effects inherited through helper call chains. Identify duplicate names, unreachable functions, and functions referenced by triggers.

## Phase CL-A3 — Compare candidates

Diff all three repository source candidates and compare them with the active deployed Apps Script source. Produce:
- added/removed/changed functions;
- action dispatcher differences;
- trigger differences;
- spreadsheet read/write differences;
- formula and PO layout changes;
- security and idempotency differences.

Do not recommend replacing production source until the complete diff and runtime target are proven.

## Phase CL-A4 — Live spreadsheet audit

Read the actual FRONT workbook `COLD STORAGE DESEMBER '26` and BACK workbook `COLSTOR BELAKANG DESEMBER '26` using authorized read-only access.

For every tab, capture:
- exact title, order, hidden state;
- last row and column;
- headers and field types;
- primary key and entity key;
- formulas and formula ownership;
- data validation and protected ranges;
- source/target sheet relationships;
- update cadence and owning process.

Verify actual master-data composition; do not assume the historical 193-item count is still current.

## Phase CL-A5 — Operational source of truth

Trace formulas and code paths for:
- Stock Akhir CV;
- Stock Akhir PT;
- Stock Bahan Baku;
- Data Stok Per Divisi / Sisa Stok;
- Dashboard Live;
- Aman/Waspada/Kritis;
- PO active, PO weekly, arrival, and overdue state;
- Barang masuk, Barang keluar, and Rusak;
- cold storage stock and movement.

Confirm whether `Sisa Stok` is derived from Stock Akhir and whether Dashboard Live uses the expected live formulas. Record exact formula references and test rows without exposing unnecessary operational values.

## Phase CL-A6 — Reconcile Worker contracts

Compare every Worker read action to a real Apps Script dispatcher case and handler. Explicitly verify:
- `getAgentKnowledge` manifest/context/mutasi;
- `getMutationRecommendations`;
- `getPendingAgentDrafts`;
- `getStockoutRisk`;
- `getStatusPO`;
- `getTransactionHistory`.

A Worker mock test does not prove Apps Script supports an action. Mark missing or mismatched handlers as BLOCKED.

## Required outputs

1. `CODEGS-FUNCTION-CATALOG.md`
2. `CODEGS-DISPATCHER-MATRIX.md`
3. `CODEGS-DEPENDENCY-AND-SIDE-EFFECT-MAP.md`
4. `APPS-SCRIPT-DEPLOYED-VS-REPOSITORY-DIFF.md`
5. `SPREADSHEET-LIVE-MASTER-CATALOG.md`
6. `SPREADSHEET-FORMULA-AND-RELATION-MAP.md`
7. `STOCK-SOURCE-OF-TRUTH.md`
8. `OPERATIONAL-DATA-FLOW.md)
9. `CODEGS-SPREADSHEET-RISK-REGISTER.md)

## Evidence requirements

Every finding must cite source path/function, spreadsheet/tab/range/formula, or authenticated API evidence. Separate VERIFIED, UNVERIFIED, CONFLICT, OUTDATED, and BLOCKED. Do not write transactions, change formulas, install triggers, alter Script Properties, or deploy Apps Script. Never expose secret values.