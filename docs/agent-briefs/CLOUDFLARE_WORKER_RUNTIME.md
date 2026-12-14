# Agent Brief — Cloudflare Worker Runtime & Production Integration

Role: Senior Cloudflare Workers Engineer, AI Runtime Architect, and Application Security Engineer.
Repository: `rudivirawan69-cell/gudangai-rudy-pwa`
Production Worker: `gudangai-rudy-pwa-69`
Canonical domain: `https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev/`

## Mission

Make Rubee's production runtime source-grounded, permission-safe, observable, and capable of using verified operational knowledge. Do not build a parallel business-data backend.

## Verified baseline

- Current audited main commit: `1b132f02eecedecb22ee8db8babc94096bd121a2`.
- Live health currently reports Workers AI primary configured, Anthropic fallback enabled/configured, Supabase auth configured, read-only data tools configured, and `notionConfigured:true`.
- Health reports `agentStage: read_only_live_data`.
- Notion adapter and Rubee integration are merged (#337/#338), and discovery fix is merged (#341).
- `NOTION_API_KEY`, `NOTION_ALLOWED_PAGE_IDS`, and `NOTION_ALLOWED_USER_IDS` must remain server-side; never disclose their values.
- The 2026-12-15 Issue #343 branch removes `getMutationRecommendations` and `getPendingAgentDrafts` from the executable Worker action registry and rejects draft read/write actions before Apps Script access.
- Root `Code.gs` has `getAgentKnowledge` in manifest mode only. The branch accepts only `mode: manifest`; context/mutasi return `AGENT_KNOWLEDGE_MODE_NOT_IMPLEMENTED` before Sheets access.
- The PWA assistant, Input page, and SyncQueue no longer auto-create or submit unverified mutation drafts. These capabilities remain disabled pending a reviewed handler, persistence owner, authorization, and idempotency contract.
- Harness² is an offline CI-only evaluation adapter, not a production runtime.
- The local AI-memory scaffold is development-only; no production operational memory has been proven.
- Gemini AI Studio is not identified as a configured production provider by live health.

## Work sequence

### CF-A1 — Runtime inventory
Inspect current `worker.js`, `cloudflare/agentSkills.js`, auth helper, Wrangler bindings, routes, model selection, fallback behavior, action routing, and provenance formatting. Produce a call graph and action matrix.

### CF-A2 — Action-to-handler reconciliation
For every advertised action, record:
- Worker allowlist membership.
- Intent/skill that invokes it.
- HTTP method and request parameters.
- Apps Script dispatcher case.
- Exact handler function.
- Response schema and source timestamp.
- Auth/permission requirement.
- Read-only side-effect proof.
- Current test coverage.

Explicitly investigate:
- `getMutationRecommendations`
- `getPendingAgentDrafts`
- `getAgentKnowledge` modes `manifest`, `context`, and `mutasi`.

Do not mark a route executable merely because a Worker test stubs the gateway. If no verified handler exists, fail closed and update the capability status.

### CF-A3 — Notion live acceptance
The live health flag `notionConfigured:true` is evidence that the Worker detects configuration, not evidence that the credential is valid or pages are readable.
Run an authenticated end-to-end test only with a valid user session supplied through the approved application flow:
1. Allowed user reads approved hub page.
2. Page content and source identity are returned.
3. Retrieval timestamp is present.
4. Unauthorized user is rejected before network access.
5. Non-allowlisted page is never fetched.
6. Notion failure does not break stock, PO, login, or sync.
Keep the three-page/content/time bounds unless a reviewed requirement changes them.

### CF-A4 — Knowledge context
Design a bounded context action that reads only verified facts and includes provenance. Separate:
- repository source snapshot;
- active Apps Script source;
- live spreadsheet manifest;
- live spreadsheet data;
- Notion documentation;
- inferred/recommended analysis.

Do not claim that manifest access equals full Code.gs comprehension.

### CF-A5 — Runtime contract and security
Only add typed dispatch after the actual backend handler contracts are proven. Reject unknown actions, unknown parameters, mutation requests, missing auth, and out-of-scope users/pages. Add timeout, schema, and error tests.

### CF-A6 — Memory and Gemini readiness
Do not wire the development memory CLI into Worker. Design operational memory separately with user scope, provenance, retention, correction, and deletion policy. Do not advertise Gemini as a provider until adapter, secret, route, and live invocation test exist.

### CF-A7 — Release
Use an isolated branch. Run unit, security, integration, lint, build, Playwright, responsive smoke, and action-to-handler tests. Do not deploy until the release PR passes and the production target is verified.

## Protected systems

Do not change Supabase Auth/schema, Apps Script transaction writes, spreadsheet formulas, PO write flow, SyncQueue, canonical domain, or `BACKEND_VERSION` without a separate approved plan.

## Required deliverables

- `WORKER-ARCHITECTURE-MAP.md`
- `WORKER-ACTION-HANDLER-MATRIX.md`
- `NOTION-LIVE-ACCEPTANCE.md`
- `RUBEE-KNOWLEDGE-CONTEXT-CONTRACT.md`
- `RUNTIME-SECURITY-TEST-REPORT.md`

Every result must include source paths, commit SHA, test command, test output, and VERIFIED/UNVERIFIED/BLOCKED status. Never include secret values.