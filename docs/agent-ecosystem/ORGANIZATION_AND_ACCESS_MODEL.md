# GudangAI-69 Agent Organization & Access Model

**Status:** Proposed, versioned governance contract; not an activated runtime multi-agent system.  
**Applies to:** Rubee runtime skills, future specialist agents, development agents, MCP adapters, and release workflows.

## 1. Design decision

Combine selected practices from:
- `shanraisshan/claude-code-best-practice`: feature-specific agents, scoped skills, command-to-agent-to-skill routing, lifecycle hooks, isolated review contexts, and Research → Plan → Execute → Review → Ship.
- Hermes Agent: specialist execution patterns and reusable skills, hosted separately if adopted.
- LangBot: workflow, plugin, MCP, observability, and role-based workspace concepts, hosted separately if adopted.
- Existing GudangAI: Rubee, Apps Script live-read gateway, D1 conversation history, Supabase user-scoped memory, Worker observability, existing warehouse skills, and UI UX Pro Max.

Do not copy whole frameworks or introduce multiple overlapping orchestrators. Rubee remains the single user-facing coordinator. Specialist roles are bounded capabilities, not independent owners of production.

## 2. Organization chart

```text
USER / HUMAN OPERATOR
        |
        v
RUBEE — CENTRAL COORDINATOR (existing /api/agent entrypoint)
        |
        +-- Stock Analyst
        +-- Procurement / PO Analyst
        +-- Stockout Risk Analyst
        +-- Transaction Control (read-only guard)
        +-- Spreadsheet & Apps Script Auditor (manifest-only)
        +-- Sync / Reliability Analyst
        +-- Operational Report Analyst
        +-- Cold Storage Specialist (no live action configured)
        +-- SOP & Knowledge Steward (no live action configured)
        |
        +-- Development organization (separate from runtime):
             +-- PWA / UI-UX Engineer
             +-- QA & Security Reviewer (independent review)
             +-- Release / Deployment Guardian
```

## 3. Role ownership and verified runtime routes

The registry defines 13 roles: 10 operational roles (including Rubee) and 3 development roles. The machine-readable source of truth is `organization.registry.v1.mjs`. The runtime skill names below are taken from `worker.js::SKILL_LIVE_ACTIONS`; allowed actions are checked against the development-only verified read-only action contract.

| Role | Existing Worker skill | Verified action scope | Boundary |
|---|---|---|---|
| Rubee coordinator | general | Orchestration over existing read actions | No autonomous writes |
| Stock analyst | stock | getAllStock, getStockByCode, getLowStock | CV/PT and SKU remain separate |
| Procurement analyst | purchasing | getPOAnalysis, getStatusPO | No PO creation or send |
| Stockout analyst | stockout | getStockoutRisk, getStatusPO | Estimate, never certainty |
| Transaction control | mutation | getAllStock, getStockByCode, getTransactionHistory | HOLD/mutasi explanation only; no execution |
| Spreadsheet auditor | codegs | getAgentKnowledge manifest only | No sheet-cell or production Code.gs access |
| Sync/SRE analyst | report | getDashboardData, getSyncMetrics, getLastUpdate | Read-only |
| Report analyst | meeting | getDashboardData, getStatusPO | No external sending |
| Cold storage specialist | cold | None configured | Must not invent temperature/sensor data |
| SOP steward | sop | None configured | Approved documents only |

Development-only roles do not receive warehouse API actions:
- PWA/UI-UX engineer: frontend and design assets; API/auth/Worker changes require explicit scope.
- QA/security reviewer: tests, sanitized logs, diffs, CI artifacts; independent of the implementation author.
- Release guardian: deployment configuration, health checks and CI evidence; merge/deploy/rollback require human approval.

The existing Worker has other skill labels (audit, voice, etc.). They are not promoted to separate runtime agents by this proposal until their actual live action route, ownership, and test coverage are verified.

## 4. Access sharing: share context and contracts, not credentials

“Share all access” is not a safe design. Share the common glossary, versioned skill definitions, typed handoff artifacts, correlation IDs, and relevant evidence. Do **not** share bearer tokens, API secrets, Supabase service-role keys, Cloudflare credentials, spreadsheet write access, or one another's session tokens.

| Principal | Allowed | Explicitly denied |
|---|---|---|
| Rubee runtime coordinator | Authenticated existing read gateway; own user-scoped memory/history | Sheets write, Apps Script deploy, arbitrary HTTP, secret read |
| Runtime specialist | Only actions listed for its role; same user's scoped context | Other specialist's unrestricted tools; writes; arbitrary MCP |
| Transaction-control | Stock and transaction-history reads | Transaction submit, HOLD release, mutation execution |
| Spreadsheet auditor | Manifest and repository snapshot | Cell reads outside approved API, formula edits, production script writes |
| Development agent | Branch-scoped source and tests required for assigned task | Production secrets, direct production data, unscoped repo writes |
| QA reviewer | Read diff, tests, sanitized artifacts | Approving its own implementation as independent review |
| Release guardian | Read CI/build/deployment evidence | Deploy or rollback without explicit human authorization |
| Human operator / owner | Approve exceptional access, transactions, merges and deployments | Must not bypass audit evidence |

Every connector and role must use its own scoped identity or short-lived credential where supported. Never pass a credential through prompts, shared memory, skill text, logs, or handoff artifacts.

## 5. Shared working model

Every specialist receives only:
1. A stable system glossary: CV/PT, SKU identity, Gudang Depan/Belakang, Stock Akhir, Stock Aman, PO states, HOLD/MUTASI.
2. Current task objective and explicit constraints.
3. The action allowlist and data source requirements for its role.
4. A bounded, user-scoped context summary (not the full conversation by default).
5. The handoff schema below.

Every specialist returns a structured result:
- `task_id`, `role_id`, `status`
- `facts[]`: value, unit, entity/SKU, source action, sourceReadAt
- `assumptions[]` and `unknowns[]`
- `risk_level` and `risk_reasons[]`
- `recommendation` (separate from fact)
- `blocked_actions[]`
- `evidence_refs[]`, `correlation_id`, `duration_ms`

No specialist may silently convert an estimate into fact. Missing timestamps, stale reads, source mismatch, partial results, or failed validation must downgrade the result to unverified.

## 6. Routing and collaboration rules

1. Rubee classifies the request and routes only to the smallest necessary specialist set.
2. Each specialist reads the source independently through the existing authenticated gateway; never trust another agent's paraphrased stock number as source truth.
3. Parallelize independent read-only tasks only. Keep dependent steps sequential.
4. QA reviewer independently checks high-impact numbers, SKU/entity identity, source timestamps, and recommendation logic.
5. Rubee merges findings, removes duplicates, preserves conflicting evidence, and reports uncertainty.
6. Any write, transaction, PO send, HOLD release, mutasi, credential change, schema migration, merge, or deployment stops at a human approval gate.
7. Use one correlation ID across the parent task and child handoffs; log role/action/outcome/latency, not secrets or raw sensitive payloads.
8. Limit concurrency, retries, context size, and tool calls. Retry only idempotent reads; do not retry uncertain writes.

## 7. Skill and command structure

Separate shared knowledge from specialist expertise:
- Shared core pack: warehouse glossary, entity/SKU rules, timestamp semantics, source-of-truth hierarchy, privacy, and escalation policy.
- Role pack: only the procedures, action schemas, examples, failure modes, and tests needed by that specialist.
- Handoff pack: a typed result, evidence references, correlation ID, freshness, unknowns, and next owner.

A specialist should understand the common GudangAI operating model, but should load deep domain instructions progressively rather than receive every tool and every document on every request. This reduces prompt bloat, accidental cross-domain assumptions, and tool misuse.

When a specialist discovers a new pitfall or correction, record it as a proposed role-specific skill change with a regression test and reviewer approval. Do not let live memory or autonomous self-editing silently rewrite the production skill catalog. Memory stores durable user/project context; skills store repeatable task procedures; conversation history stores what happened in a particular task.


Use the pattern:

`User request → Rubee command/router → specialist role → scoped skill → verified action → independent review → Rubee response`

Skills should be small, discoverable, versioned, and scoped by domain. Each skill must define:
- purpose and invocation triggers;
- owner role and permitted actions;
- required inputs and source freshness;
- output/handoff schema;
- refusal and escalation conditions;
- concrete tests and known failure modes (“Gotchas”).

Hooks should enforce deterministic guardrails (argument validation, permission checks, redaction, timeout, correlation, post-action evidence). Do not use an LLM prompt as the only security boundary.

## 8. Reliability and accuracy SLO candidates

Initial targets are proposed, not measured:
- 100% of current-stock and PO-state answers cite a successful live source read.
- 100% of transaction/write intents are denied by specialist agents.
- 100% of high-impact stock recommendations preserve entity + SKU identity and source timestamp.
- 100% of production releases have green required tests, smoke checks, and an explicit human approval.
- Every agent handoff is traceable by task and correlation ID.
- A specialist failure returns a partial/blocked result; it must not cause invented data or trigger a duplicate write.

Measure p50/p95 latency, live-source success rate, stale-read rate, validation rejection rate, handoff failure rate, and cost per completed task before adding more agents. Optimize for correctness first, then parallelism.

## 9. Implementation phases

### Phase 1 — Governance and inventory (this PR)
- Versioned role registry and access model.
- Map only existing verified read-only actions.
- Tests for action scope, no-write boundaries, delegation targets and role uniqueness.
- No Worker imports or runtime behavior changes.

### Phase 2 — Skill authoring and handoff contracts
- Convert each active domain route into a small skill specification.
- Add structured handoff schema and contract tests.
- Reuse existing D1 history, Supabase memory and observability; do not duplicate stores.

### Phase 3 — Controlled orchestration
- Introduce a feature-flagged, read-only specialist router behind existing auth.
- Start with stock + PO analysis; keep transaction and mutation specialist as advisory-only.
- Add per-role budgets, timeouts, source freshness checks and independent QA for critical results.

### Phase 4 — MCP and external runtime adapters
- Expose only curated tools through authenticated Worker gateway.
- Treat Hermes and LangBot as separate services/bridges, not dependencies inside Cloudflare Worker.
- Apply separate service identities, network allowlists, rate limits and audit logs.
- LangBot messaging adapters remain disabled until an explicit channel and data-retention policy are approved.

### Phase 5 — Production readiness
- Shadow evaluation against existing Rubee answers.
- Golden tests for CV/PT, SKU separation, PO status, stale timestamps, HOLD/mutasi and transaction denial.
- Load, latency, cost, failure-injection and security tests.
- Human-reviewed rollout; no automatic deploy from an agent.

## 10. Source references

- Claude Code best-practice repository: https://github.com/shanraisshan/claude-code-best-practice
- Hermes Agent: https://github.com/NousResearch/hermes-agent
- LangBot architecture: https://github.com/langbot-app/LangBot/blob/master/ARCHITECTURE.md
- GudangAI project rules: `AGENTS.md`, `docs/AGENT-TOOLING.md`, `worker.js`, `cloudflare/agentSkills.js`, `cloudflare/agentHistory.js`.

## 11. Non-goals and production safety

This proposal does not create actual agent processes, grant new account permissions, install plugins on a user's device, create service credentials, run migrations, change Apps Script, enable messaging, alter transaction code, merge a PR, or deploy the canonical Worker. Registry status is metadata and testable governance, not proof of runtime activation.
