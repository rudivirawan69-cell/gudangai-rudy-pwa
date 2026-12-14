# GudangAI_PRODIS — Agent Orchestration & Evidence Audit
Audit date: 2026-12-14
Base branch: `main`
Base commit: `1b132f02eecedecb22ee8db8babc94096bd121a2`
Branch: `audit/agent-orchestration-baseline-2026-12-14`
Scope: read-only repository, source, workflow, and integration audit. No production code, secrets, Apps Script deployment, spreadsheet cells, Supabase schema, or Cloudflare configuration changed.

## 1. Executive status

This audit establishes the current repository baseline and separates implemented code from production-verified capabilities.

| Area | Evidence-based status | What is not yet proven |
|---|---|---|
| Canonical Cloudflare deployment | Latest successful main workflow run `49221140776` completed verification, deploy, live health/CORS, and target confirmation for base commit. | It does not prove every optional integration is configured or usable. |
| Rubee Worker | Runtime, authenticated live-action routing, read-only allowlist, Workers AI model selection, optional Anthropic fallback, and skill/routing modules exist in source. | Actual provider invocation quality and all skill answer accuracy require dedicated evaluation. |
| Notion | Read-only adapter and Rubee integration are merged; PR #341 changes discovery to read configured page IDs directly. | Worker secret/vars, integration sharing, full page allowlist, and live authenticated read have not been verified. |
| Code.gs repository snapshot | Root `Code.gs` is present and statically readable. | It is not proof of the exact code currently deployed in the bound Apps Script project. |
| Spreadsheet | December front/back target identifiers are documented in repository. | Actual workbook tabs, formulas, values, permissions, and active Apps Script bindings have not been read in this audit. |
| Typed action contract | Development-only contract defines 22 actions and blocks unverified handlers/modes. | It is not imported or dispatched by production Worker. |
| Harness² | Offline deterministic routing adapter and six-scenario corpus exist. | No model-backed Harness² run, production runtime, live data evaluation, or production deployment exists. |
| AI memory | Isolated development workspace scaffold exists. | No persistent operational memory for Rubee is implemented or proven. |
| Gemini AI Studio | No production Gemini/AI Studio runtime integration was established by this audit. | Provider credentials, endpoint, routing, evaluation, and production invocation remain unverified. |

## 2. Repository and release evidence

- Repository: `rudivirawan69-cell/gudangai-rudy-pwa`.
- Default branch: `main`.
- Base commit: `1b132f02eecedecb22ee8db8babc94096bd121a2`.
- The latest successful production workflow for this commit is run [49221140776](https://github.com/rudivirawan69-cell/gudangai-rudy-pwa/actions/runs/49221140776).
- Both jobs succeeded:
  - `Verify source and production build`: Worker syntax/Wrangler target, Agent security/routing tests, application/adapters, lint, build, Rubee mobile Playwright, responsive PWA smoke.
  - `Deploy canonical Cloudflare Worker`: build, `wrangler deploy`, live Worker health/CORS, production target confirmation.
- Run `49222390631` was cancelled and is not evidence of a failed deployment. The successful run above remains the last verified successful production deploy observed in this audit.
- CodeQL run `49221142334` ended in `startup_failure`; this is separate from the successful application verification/deployment workflow and remains an infrastructure/security-scan follow-up.

## 3. PR disposition relevant to this program

The following PRs are merged:
- #332: isolated Harness² evaluation adapter and routing probe.
- #333: agent-native / development-memory foundation.
- #334: isolated AI-memory development scaffold and typed Rubee action contract.
- #336: Harness² adapter path isolation and test hardening.
- #337: isolated Notion read-only adapter.
- #338: Notion adapter integration into Rubee Worker.
- #339: combined Rubee, mutation, and operational UI stability.
- #340: Compact mode and shared bottom navigation.
- #341: allowlisted Notion page discovery correction.

Important distinctions:
- PR #337 explicitly added an adapter but did not connect it to production.
- PR #338 connected the adapter in code but explicitly left it fail-closed until Worker secret/vars are configured.
- PR #341 fixed title-only search discovery by reading configured allowlisted pages directly. It did not provision credentials or share pages with the Notion integration.
- PR #334's typed action contract is a development/test artifact; it does not dispatch actions from production Worker.
- PR #332/#336's Harness² adapter is offline CI evaluation, not a production agent framework.

## 4. Code.gs source inventory — repository snapshot only

The root `Code.gs` on the audited commit has:
- 243,054 characters.
- 4,601 lines.
- 182 top-level function declarations.
- 24 top-level const-arrow function declarations detected by a static pattern.
- No duplicate top-level function declaration names detected by the same static scan.
- `BACKEND_VERSION = "6.6.5+DEPLOY-READY"`.
- 53 `doPost` case labels, including read, write, admin, maintenance, and setup actions.

The `getAgentKnowledge(params)` implementation in this root snapshot:
- Calls `getSS()`.
- Enumerates sheet name, index, last row, last column, and hidden state.
- Returns `success:true`, `mode:"manifest"`, spreadsheet title, sheet count, sheet list, and `sourceReadAt`.
- Does not implement a full Code.gs source catalog, function context, formula map, or mutation mode.
- Does not inspect spreadsheet cell contents or formula relationships beyond sheet metadata.

### Three Code.gs candidates are not identical

| File | Lines | Function declarations | Version constant |
|---|---:|---:|---|
| `Code.gs` | 4,601 | 182 | 6.6.5+DEPLOY-READY |
| `audit-apps-script/Code_GudangAI_V6.6.5_COMBINED_PRODUCTION_FIXES.gs` | 4,713 | 178 | 6.6.5+DEPLOY-READY |
| `audit-apps-script/Code_GudangAI_V6.6.5_RELEASE_CANDIDATE.gs` | 4,179 | 172 | 6.6.5+DEPLOY-READY |

All three files differ. The root file contains `getAgentKnowledge` and `getStockoutRisk`; the two audit candidates do not contain those names. Their same version constant is not proof of equivalent code. Do not deploy or merge one candidate over another without a full function/action diff and comparison to the deployed Apps Script project.

### Cross-layer mismatch to resolve

- The PWA `AIAssistantPage.jsx` requests `getAgentKnowledge` with `mode: "context"` during authenticated page setup.
- The root Code.gs handler currently always returns `mode: "manifest"` and ignores the requested mode.
- The development action contract explicitly marks `context` and `mutasi` as non-executable until backend behavior is implemented and verified.
- Therefore sheet-manifest retrieval and full Code.gs/operational context retrieval are different capabilities. The latter is not proven available.

The previous repository documents `RUBEE_ARCHITECTURE_INVENTORY_02.md` and `RUBEE_AUDIT_FINDINGS_01.md` contain a statement that Code.gs has no `getAgentKnowledge` handler. That statement is stale against the audited root Code.gs commit and must be corrected in a separate documentation change. This audit records the current source evidence without rewriting historical audit records.

## 5. Spreadsheet access and verification boundary

Repository documentation identifies the December 2026 front and back spreadsheet targets and the Worker variable names. That is configuration intent, not live workbook evidence.

Not verified in this audit:
- Active Google Spreadsheet titles and bound IDs returned by authenticated Apps Script.
- Actual tab count, names, order, hidden status, last row/column.
- Headers, formulas, data validation, named ranges, protected ranges, and cross-sheet dependencies.
- Actual 193-item master-data composition and its live reconciliation.
- Current formulas for Stock Akhir, Sisa Stok, Aman/Waspada/Kritis, Dashboard Live, and PO.
- Active Apps Script deployment version, Script Properties, installed triggers, and permissions.

A Google Sheets / Apps Script connector with authorized read access or owner-provided read-only exports/API responses is required for the live inventory. Do not infer the actual workbook from repository IDs, sample data, old snapshots, or a manifest-only response.

## 6. Notion production activation boundary

Current source implementation:
- Server-side `NOTION_API_KEY`.
- `NOTION_ALLOWED_USER_IDS` Supabase user allowlist.
- `NOTION_ALLOWED_PAGE_IDS` page allowlist.
- Read-only page and block retrieval with bounded depth/content/time.
- Rubee reads up to three configured allowlisted page IDs directly.
- Non-Notion messages do not call Notion.
- Unauthorized user and missing configuration fail closed.

Unverified production requirements:
1. `NOTION_API_KEY` is configured as a Cloudflare Worker secret.
2. `NOTION_ALLOWED_PAGE_IDS` and `NOTION_ALLOWED_USER_IDS` are configured as Worker runtime variables.
3. The integration has been explicitly shared with the approved hub and child pages.
4. The current Supabase user ID is present in the user allowlist.
5. A live authenticated Rubee request successfully reads the expected page and returns relevant content.
6. A page outside the allowlist is denied.

The repository Wrangler file intentionally does not contain these secret/allowlist values. This audit cannot inspect Cloudflare secret values and must not request that tokens be pasted into chat, source, or logs.

## 7. Agent skills, typed actions, and Harness²

### Skills
`cloudflare/agentSkills.js` contains static skill rules, intents, action names, and a structured knowledge prompt. Static prompt definitions are not equivalent to independent callable skills with verified input/output contracts.

### Typed action contract
`dev/agent-ecosystem/rubee-actions.v1.mjs` defines 22 read-oriented actions. It explicitly blocks:
- `getMutationRecommendations`
- `getPendingAgentDrafts`
- `getAgentKnowledge` modes other than `manifest`

The contract requires Supabase bearer authentication, narrow permissions, read-only effect, and strict input validation. It is not imported by `worker.js`, so it does not add production runtime capability.

### Harness²
`tools/harness2-gudangai/README.md` states the adapter is offline and CI-only. The scenario corpus contains six deterministic routing cases. It imports the real intent router but does not call the Worker fetch handler, model provider, production API, or spreadsheet. Passing the corpus proves only the tested intent routing, not answer accuracy, live data grounding, or model quality.

## 8. Persistent memory and Gemini boundary

- `dev/ai-memory/README.md` labels the workspace scaffolded and restricted to sanitized engineering continuity.
- It is not Rubee operational memory and forbids ingestion of stock, PO, transaction, employee, supplier, customer, and production-log data.
- No production memory store, user-scoped retrieval API, retention policy, cross-session read/write path, or live memory acceptance test was verified.
- This audit did not find a configured Gemini AI Studio production provider path. Gemini should initially produce reviewed prompt/skill/evaluation artifacts; it must not be described as an active runtime provider until an explicit adapter, secure configuration, routing, and tests exist.

## 9. Work split and dependency gates

| Workstream | Owner | Required deliverable | Gate |
|---|---|---|---|
| A. Source and access audit | ChatGPT integration lead + Cloudflare engineer | Architecture map, source/secret/access matrix | Evidence and owner-access gaps documented |
| B. Code.gs forensic catalog | Claude engineer | Function/action/trigger/read-write catalog and dependency map | All repository files inventoried; deployed version separately verified |
| C. Spreadsheet forensic catalog | Claude engineer + authorized sheet reader | Live tab/header/formula/source-of-truth map | Actual workbook read-only evidence attached |
| D. Notion activation | Cloudflare engineer + owner | Secret/allowlist/share checks and live read test | Authorized page read + unauthorized denial |
| E. Typed runtime | Cloudflare engineer | Runtime dispatcher backed by verified handlers | Contract-to-handler integration tests |
| F. Reasoning and skills | Gemini AI Studio design + Claude validation | Skill specs, system prompt, benchmark | Every skill has verified actions and evaluation |
| G. Persistent memory | Cloudflare engineer + security review | User-scoped memory service and policy | Cross-session tests, access isolation, retention tests |
| H. Harness² expansion | ChatGPT + engineering agents | Live-data-safe test adapter and benchmark | Routing, answer quality, provenance, and refusal tests |
| I. Production release | ChatGPT integration lead | Reviewed PR, CI, deploy, health and feature checks | All release gates pass; explicit LIVE VERIFIED evidence |

External agent dispatch note: this repository connection can read/write GitHub, but this session has no direct execution channel into the user's separate Claude workspace or Google AI Studio project. This report defines their handoff tasks; it does not claim those external agents were invoked.

## 10. Immediate next actions

1. Obtain read-only access to the active FRONT and BACK Apps Script projects and capture their deployed version/source metadata.
2. Reconcile root `Code.gs` against both audit candidates and the deployed Apps Script source. Produce a complete function and action diff; no deployment.
3. Obtain authenticated read-only spreadsheet manifest and inspect all tabs, headers, formulas, and relationships.
4. Verify Notion Worker configuration and sharing through Cloudflare owner-side controls, then run a real authenticated read test.
5. Implement a production-safe context action only after the Code.gs and sheet contracts are verified.
6. Move the typed contract from development-only into a narrowly scoped production dispatcher only after end-to-end tests prove each handler.
7. Design operational memory separately from the development memory scaffold; security and data-retention review precedes ingestion.
8. Expand Harness² beyond six intent cases to include live-provenance fixtures, source conflicts, hallucination/refusal tests, permissions, and skill-specific answer evaluation.
9. Keep all changes on isolated branches and PRs. No direct production edits.

## 11. Non-negotiable safeguards

- Preserve Supabase Auth/schema, Apps Script transaction behavior, spreadsheet formulas, PO flow, SyncQueue, API routes, and canonical Worker domain.
- Do not change `BACKEND_VERSION` or infer production version from a candidate filename.
- Do not place Notion, Cloudflare, Supabase, or Apps Script secrets in Git, client bundles, logs, or chat.
- Keep agent actions read-only unless a separately designed, reviewed, explicitly authorized workflow is introduced.
- Every operational answer must distinguish source read time from gateway receive time.
- Mark each claim as VERIFIED, UNVERIFIED, CONFLICT, OUTDATED, or BLOCKED.
- Do not call a feature production-ready until its real runtime path and acceptance tests have passed.

## 12. Status vocabulary

`NOT STARTED` · `IN PROGRESS` · `BLOCKED` · `TESTING` · `MERGED` · `DEPLOYED` · `LIVE VERIFIED`

A merged PR is not a live feature. A successful deploy is not proof that an optional integration's credentials, permissions, or data are configured.
