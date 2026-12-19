# Rubee Live-Read Fail-Closed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent Agent Rubee from generating a natural-language answer when a required live data source read fails validation.

**Architecture:** Keep existing intent routing, read-only allowlist, payload validators, and model providers. After live actions complete, Worker returns a deterministic structured 502 response when any required action is not `ok`; no LLM provider is invoked. Successful reads and non-live informational prompts retain current behavior.

**Tech Stack:** Cloudflare Worker JavaScript, Node.js test runner, GitHub Actions.

**Spec:** Rubee live-read reliability diagnosis from the 2026-12-16 operator test.

## Global Constraints

- Do not modify Apps Script transactions, spreadsheet contents, formulas, or active period.
- Do not change Supabase policies, Worker secrets, bindings, or production write flags.
- Agent data access remains authenticated and read-only.
- Preserve successful live-read response shape and provider fallback behavior.
- Do not merge or deploy until all CI verification gates pass.

## Review Focus

- Upstream Apps Script returns `success:false` with a specific code → preserve that code and bypass every model.
- Upstream returns HTTP success but invalid payload/timestamp → return validator code and bypass every model.
- Multiple live actions run and one fails → reject the whole answer rather than allow a partial report to appear complete.
- No live action is required for an informational prompt → do not reject it.
- No secret, raw payload, or source content is exposed in deterministic failure response.

---

### Task 1: Deterministic fail-closed boundary for required live reads

**Files:**
- Modify: `worker.js`
- Modify: `scripts/test-agent-worker.mjs`
- Test: `scripts/test-agent-worker.mjs`

**Interfaces:**
- Consumes: `gatherLiveData(env, message, skill, correlationId)` returning `{ results: [{ action, ok, code, error, sourceReadAt, gatewayReceivedAt }] }`.
- Produces: HTTP 502 JSON with `success:false`, `code:'LIVE_DATA_UNVERIFIED'`, safe error text, `correlationId`, and `dataSources` containing action, `ok:false`, and validator code. Must not contain an LLM `reply`.

- [x] **Step 1: Add route-level regression tests** for (a) upstream `success:false` and (b) successful HTTP response with invalid source schema/timestamp. The timestamp regression already exists on current `main`; this PR adds the missing upstream `success:false` case. Assert HTTP 502, deterministic failure code, original action error code in `dataSources`, no `reply`, and zero AI-provider calls.
- [ ] **Step 2: Run the focused test command** `node --test scripts/test-agent-worker.mjs` and confirm both new tests fail because the model is still invoked.
- [x] **Step 3: Verify the fail-closed guard already present on current `main`.** The Worker checks every required live result immediately after `gatherLiveData` / Notion live-result construction and before manifest formatting or model-provider calls. Any result with `ok !== true` returns deterministic HTTP 502 and logs only failure metadata. This PR adds regression coverage; it does not duplicate the Worker implementation.
- [ ] **Step 4: Run focused and full verification**: `npm run test:agent`, `npm test`, `npm run lint`, `npm run build`. The GitHub PR workflow must also pass mobile E2E and PWA smoke checks.
- [ ] **Step 5: Review the diff** to confirm no changes to Apps Script, Supabase, warehouse transactions, Worker environment, or production deployment configuration.

## Deferred independent work

- Agent Knowledge `page/search/registry/context` implementation requires a separate Apps Script contract and tests; this PR must not claim those modes are supported.
- Dashboard Live data-layout and stock reconciliation requires a separate live Apps Script readback.
- Supabase generic read-only audit capability requires a separately authorized contract and access tests.
- Notion query relevance and pagination require a separate scoped change; partial reads must remain explicitly labeled.
