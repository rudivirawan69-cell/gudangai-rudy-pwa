# Hermes Agent + LangBot adoption for GudangAI-69

Status: architecture foundation only. No production runtime, connector, secret, schema, spreadsheet, or deployment is enabled by this document.

## 1. Purpose

Adopt proven patterns from NousResearch/hermes-agent and langbot-app/LangBot to improve Rubee without replacing GudangAI's existing application, data authority, or transaction controls.
- Hermes Agent: persistent conversational memory, reusable skills, skill evaluation, delegated subagents, and scheduled automation patterns.
- LangBot: explicit tool/plugin contracts, MCP interoperability, workflow orchestration, message policy, and optional external chat adapters.
- Rubee: the single user-facing assistant and policy enforcement point inside GudangAI.
- Cloudflare Worker: canonical production API and runtime. It remains JavaScript/Workers-native.
- Apps Script + Google Sheets: operational stock and transaction source of truth.
- Supabase: existing authentication and authorized persistence boundary.

## 2. Runtime compatibility decision

Do not install the full Hermes or LangBot server inside the canonical Cloudflare Worker.
LangBot's core is a Python/Quart service with a web UI, pipeline, persistence, plugin runtime, and MCP surfaces. Hermes is a separate agent runtime with terminal backends and gateway processes. Neither is a drop-in JavaScript Worker library.
The first integration should reuse protocols and bounded concepts, not import either upstream runtime. If external messaging or a full agent runtime is later justified, deploy it as a separately hosted, isolated service and connect through authenticated, narrowly scoped APIs/MCP. It must not become a second source of stock truth.

## 3. Target architecture

User -> GudangAI PWA -> Rubee gateway -> policy/action router -> approved read-only tools -> Apps Script live read handlers -> Google Sheets.
Supporting services:
- D1: bounded agent conversation metadata, audit events, idempotency/operational metadata already owned by the application.
- Supabase: existing identity and authorization; no replacement auth provider.
- Memory: curated, non-operational engineering and user-approved assistant context. Never treat memory as live stock.
- Skills: versioned instructions and tested tool recipes. Skill activation does not grant permissions.
- MCP: optional adapter to expose only the same allowlisted read tools; MCP must not bypass the Worker authorization boundary.
- LangBot: optional external messaging bridge only after separate hosting, account ownership, channel consent, abuse controls, and security review.

## 4. Mandatory security invariants

1. All stock, PO, and transaction facts must be fetched live from verified existing sources. Memory, RAG, and skills are not operational truth.
2. Preserve Supabase bearer authentication, existing permission checks, tenant/user scoping, and fail-closed behavior.
3. Every tool has an explicit schema, permission label, effect classification, timeout, output budget, and audit event.
4. Default agent capability is read-only. No tool may write transactions, stock cells, formulas, PO records, Apps Script, D1 operational state, or spreadsheet data.
5. No direct database credentials are given to Hermes, LangBot, plugins, subagents, or model prompts.
6. MCP tools must call the same authorized service boundary; no alternate direct Apps Script or Sheets credentials.
7. Subagents inherit the caller's least-privilege scope and cannot elevate permissions or invoke hidden write tools.
8. Skills and plugins are untrusted code/instructions until reviewed, pinned, tested, and explicitly enabled.
9. External messaging is disabled by default; add per-channel allowlists, rate limits, prompt-injection defenses, redaction, and audit before activation.
10. Memory ingestion excludes credentials, access tokens, private personal data, spreadsheet rows, stock balances, PO contents, and transaction records.
11. No autonomous production code edits, automatic merge, or deployment. Changes use a reviewable branch/PR and mandatory CI.
12. Existing transaction pipeline, Apps Script contracts, idempotency, HOLD/MUTASI rules, and Worker canonical identity remain untouched.

## 5. Implementation phases

### Phase A — compatibility and contracts
- Pin immutable upstream commits and declared licenses in upstreams.lock.json.
- Maintain a development-only action contract mirroring verified Worker read actions.
- Add contract tests proving upstream additions do not enable runtime access or production deployment.

### Phase B — Rubee memory foundation
- Define memory categories, provenance, TTL, redaction, and deletion behavior.
- Keep live operational facts out of durable memory.
- Store only approved summaries, decisions, and skill metadata.
- Add retrieval tests for stale-memory rejection and source provenance.

### Phase C — skills registry
- Add versioned, reviewable skills with owner, purpose, allowed tools, input/output schema, tests, and rollback version.
- Skills can recommend a read-only action but cannot create permissions.
- Reject unknown skills and unknown tool parameters.

### Phase D — MCP adapter
- Expose only already-authorized read-only Rubee service actions.
- Require authenticated identity and explicit per-tool authorization.
- Test invalid tokens, cross-user access, mutation tool names, oversized payloads, and timeout behavior.

### Phase E — delegated agents and workflows
- Begin with deterministic internal task decomposition, not unrestricted autonomous agents.
- Delegate only read-only tasks with bounded time, token, and output budgets.
- Merge results with provenance and conflict handling.
- Scheduled jobs are read-only, observable, rate-limited, and can be disabled centrally.

### Phase F — optional LangBot bridge
- Consider only if a real operational need exists for Telegram/Slack/other channels.
- Host separately from Cloudflare Workers; do not deploy a second copy of stock business logic.
- Route messages through the existing Rubee gateway and policy layer.
- Require channel-specific identity mapping, access control, audit, consent, and incident shutdown.

## 6. Acceptance gates

- Existing npm run test:agent, npm test, lint, build, and PWA smoke tests remain green.
- New tests prove no transaction/write action is exposed through memory, skills, MCP, plugins, or subagents.
- Live operational answers retain action/source provenance and never substitute memory for live reads.
- Unauthorized and unknown requests fail closed.
- No changes to Apps Script, spreadsheet formulas, transaction execution, Supabase auth, or canonical Worker bindings in the foundation PR.
- Production deployment remains disabled until separate approval after all gates pass.

## 7. Explicit non-goals

- Do not replace Rubee with Hermes or LangBot.
- Do not run Python agent servers inside Cloudflare Workers.
- Do not duplicate the warehouse database or transaction engine.
- Do not enable autonomous purchasing, stock mutation, PO creation, or spreadsheet writes.
- Do not install plugins or external messaging adapters merely because upstream supports them.


## Phase B–D implementation contracts (development-only)

The current repository already has user-scoped Supabase memory persistence and D1 conversation history in Worker. Do not create duplicate stores. The new modules are deliberately not imported by worker.js:

- dev/agent-ecosystem/memory-policy.v1.mjs: category allowlist, explicit approval, sensitive-data and operational-data rejection. It is a policy gate for future reviewed integration, not a persistence implementation.
- dev/agent-ecosystem/skills.registry.v1.mjs: versioned skills mapped to existing verified read-only actions. Skill plans are validated only; no tool dispatch or model autonomy is enabled.
- dev/agent-ecosystem/mcp-readonly-contract.v1.mjs: MCP-compatible tool metadata and argument validation for seven allowlisted read actions. It does not expose a network endpoint or execute a tool call.
- tests/agent-ecosystem-extensions.test.mjs: checks skill/action mapping, MCP allowlisting, no-dispatch semantics, and memory rejection rules.

The current Worker memory implementation is in worker.js (loadAgentMemories/saveAgentMemory) and the existing schema extension is supabase/migrations/20261217000000_add_worker_agent_memory_columns.sql. Existing conversation history is managed by cloudflare/agentHistory.js and D1. These are the authoritative components to extend after review; no additional storage table is introduced by this phase.

Before production integration, add runtime-level validation in Worker, verify Supabase RLS and migration state, add explicit user-approved memory categories and TTL/deletion handling, and expose MCP only through authenticated Worker authorization. Do not assume a migration file in GitHub has been applied to the linked Supabase project.
