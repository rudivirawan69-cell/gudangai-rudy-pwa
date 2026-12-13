# GudangAI Agent Ecosystem Integration

Status: **foundation only; no runtime connector or production deployment enabled**.

This document records the verified upstream projects and the integration boundary for GudangAI RUDY PWA. The upstream source is pinned in [upstreams.lock.json](./upstreams.lock.json).

## 1. Verified upstream projects

### BuilderIO/agent-native

- Repository: https://github.com/BuilderIO/agent-native
- License: MIT
- Language/runtime: TypeScript; framework-oriented monorepo.
- Core model: one validated action definition can be exposed to the agent and application UI, with shared permissions and data/state.
- Relevant capabilities: agent surfaces, skills/resources, automations, teams, PostgreSQL-backed application state, and visual-edit/remix workflows.

**Fit for GudangAI:** adopt its shared-action and approval-oriented design patterns selectively. The current GudangAI app is a Vite PWA backed by Cloudflare Workers, Supabase, and Apps Script. Agent-Native is an application framework, not a small drop-in SDK for that stack. Replacing the current application runtime with its Nitro/server/database architecture would be a re-platforming project and is explicitly out of scope for this foundation.

The framework does not grant an agent unrestricted permission to rewrite production code. Any visual/code editing capability must run in a separate development workspace, produce a diff, pass CI, and require human review before merge.

### akitaonrails/ai-memory

- Repository: https://github.com/akitaonrails/ai-memory
- License: MIT
- Language/runtime: Rust 2024, Rust 1.95 minimum.
- Core model: a git-versioned Markdown wiki is the source of truth; SQLite is a derived retrieval index.
- Interfaces: CLI, lifecycle hooks for coding agents, MCP, and an optional HTTP server.
- Security: fresh installs require bearer authentication for non-loopback exposure; remote access should use HTTPS through a trusted reverse proxy.

**Fit for GudangAI:** use it first for *development-agent continuity* across coding sessions (repository architecture, decisions, known regressions, PR handoffs, and test procedures). It is not a JavaScript package and cannot be embedded inside a Cloudflare Worker as a Rust daemon. It must run as a separate developer-side or separately hosted service.

It is not automatically a durable memory store for end-user Rubee conversations. That would be a separate product/data decision and must not be inferred from the fact that the MCP server exists.

## 2. Target architecture

```text
Developer / coding agent
        |
        +---- Agent-Native patterns
        |       shared action contracts, permission checks,
        |       reviewable edits, UI state as explicit context
        |
        +---- ai-memory CLI + lifecycle hooks
                repo-scoped Markdown memory
                SQLite retrieval index
                MCP for supported coding agents

GudangAI PWA
  React/Vite UI
       |
  existing Cloudflare Worker action/router layer
       |
  existing Supabase auth + Apps Script read/write policy
```

The PWA's existing Worker action/router remains the source of truth for business operations. Do not create a second implementation of stock, PO, transaction, or synchronization logic in Agent-Native actions.

## 3. Integration rules

### Agent-Native patterns

1. Describe each existing capability once in an action contract: name, input schema, output schema, permission, and side-effect class.
2. Keep the current Worker/API implementation as the execution target. The UI and Rubee must not bypass its authentication, validation, or audit paths.
3. Mark every action as read-only, draft-only, or mutation. Mutation actions remain unavailable to autonomous agent execution.
4. Any proposed code edit must be emitted as a patch/diff in a non-production branch.
5. Require syntax checks, unit tests, security tests, PWA smoke tests, and a human-approved PR before merge.
6. No automatic merge, production deploy, secret rotation, schema migration, or Apps Script write is authorized by this integration.

### ai-memory

Initial scope is limited to development knowledge:

- project architecture and module boundaries;
- decisions and approved technical constraints;
- test commands, CI failure patterns, and verified fixes;
- PR handoff notes and unresolved engineering tasks;
- sanitized code-level lessons that do not contain operational data.

Never ingest:

- Supabase access tokens, service-role keys, API secrets, Worker secrets, PINs, or credentials;
- raw spreadsheet rows, stock balances, PO contents, or transaction records;
- customer, employee, supplier, or other personal data;
- production logs containing authorization headers or payloads.

Use a dedicated project/workspace scope for this repository. Keep the Markdown memory directory private to the development environment unless the operator explicitly approves publishing selected sanitized pages.

## 4. Optional future Rubee-to-memory bridge

A remote MCP bridge is **not enabled in this change**. It may be evaluated later only after a separately hosted ai-memory instance is provisioned with HTTPS, bearer authentication, a strict host allowlist, and an isolated GudangAI project scope.

If approved, the first bridge must be read-only and allow only the exact memory retrieval tools required (for example `memory_query` and `memory_read_page`). Do not expose `memory_write_page`, delete, admin, user-management, or management-UI endpoints to Rubee. Do not place a bearer token in browser code, localStorage, source files, or logs. A Worker-side secret would be required, and the request must be authenticated and scoped server-side.

The bridge must fail closed when disabled, unauthenticated, timed out, or given an unapproved tool name. Memory retrieval may supplement development context; it must never override live spreadsheet facts or authorize operational writes.

## 5. Rollout gates

| Stage | Scope | Exit criteria |
|---|---|---|
| 0 — this PR | Upstream verification, pins, architecture and security contract | Documentation reviewed; no runtime behavior changed |
| 1 | Development-only ai-memory setup | Separate host/CLI provisioned; repository scope and redaction verified; no operational data captured |
| 2 | Agent-Native action contract mapping | Existing Worker actions mapped; schema and permission parity tests pass |
| 3 | Optional read-only Rubee memory retrieval | HTTPS MCP, bearer secret, exact tool allowlist, timeout/fail-closed tests, user approval |
| 4 | Agent-assisted code changes | Branch-only patch creation, complete CI evidence, explicit human PR review; no autonomous production deploy |

Stages 1–4 require separate implementation PRs. Passing Stage 0 does not imply that the runtime integrations are active.

## 6. Current system invariants

- Keep Supabase authentication and authorization unchanged.
- Keep Worker routes, Apps Script gateway, spreadsheet formulas, stock/PO models, transaction idempotency, and synchronization behavior unchanged.
- Keep the existing read-only Rubee data-action allowlist and its live-source validation.
- Do not increase the current live-action budget or weaken source attribution.
- Do not change `BACKEND_VERSION`, production bindings, Cloudflare variables/secrets, or deployment workflows.
- Do not add upstream monorepo contents as a Git submodule or copy their runtime into this Vite PWA. Pin upstream commits for traceability instead.

## 7. Upstream references

- Agent-Native README: https://github.com/BuilderIO/agent-native
- Agent-Native action implementation: https://github.com/BuilderIO/agent-native/tree/main/packages/actions
- ai-memory README: https://github.com/akitaonrails/ai-memory
- ai-memory architecture: https://github.com/akitaonrails/ai-memory/blob/main/docs/ARCHITECTURE.md
- ai-memory security: https://github.com/akitaonrails/ai-memory/blob/main/docs/security.md
- ai-memory programmatic memory / MCP: https://github.com/akitaonrails/ai-memory/blob/main/docs/programmatic-memory.md
