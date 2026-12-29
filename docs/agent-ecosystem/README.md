# GudangAI Agent Ecosystem — Implementation Status

This directory tracks safe, incremental adoption of external agent patterns. Upstream repositories are pinned by immutable commit in upstreams.lock.json; pinning is not runtime installation or production authorization.

## Upstream adoption

- BuilderIO/agent-native: typed action contracts and reviewable agent-assisted development.
- akitaonrails/ai-memory: isolated developer-side memory patterns.
- NousResearch/hermes-agent: memory, reusable skills, delegated subagents, and scheduled automation patterns.
- langbot-app/LangBot: MCP, plugin contracts, workflow orchestration, message policy, and optional messaging adapters.

See HERMES_LANGBOT_ADOPTION.md for runtime boundaries, security invariants, phases, and acceptance gates.\nSee ORGANIZATION_AND_ACCESS_MODEL.md for the proposed role hierarchy, ownership, shared context, least-privilege access matrix, delegation rules, and rollout phases.

## Architecture and invariants

The existing GudangAI Worker/API and Apps Script spreadsheet remain the source of truth for business operations.
- Supabase authentication and authorization unchanged.
- Existing Worker routes, Apps Script gateway, spreadsheet formulas, stock/PO models, transaction idempotency, and synchronization remain unchanged.
- No production Worker imports, routes, secrets, Supabase schema, Apps Script, spreadsheet, transactions, or deployment configuration are changed by this foundation.
- No upstream runtime dependency is installed.
- Hermes and LangBot are protocol/design references at this stage, not services embedded in Cloudflare Workers.

## Existing development contract

- dev/agent-ecosystem/rubee-actions.v1.mjs: strict development-only map of current Worker read actions.
- dev/agent-ecosystem/rubee-actions.test.mjs: permission, schema, bounds, and mutation-denial tests.
- dev/agent-ecosystem/organization.registry.v1.mjs: versioned specialist role registry, action scopes, delegation graph, and explicit denials.\n- tests/agent-organization.test.mjs: validates role uniqueness, delegation targets, verified read-only actions, and separation of runtime/development roles.\n- scripts/test-agent-ecosystem-lock.mjs: upstream pin, license, and rollout guard tests.

Every mapped action requires an authenticated Supabase bearer session, declares a narrow permission label, and is read-only. Only actions with a verified Apps Script handler are executable through the existing Worker gateway. Unverified knowledge modes and draft actions remain blocked. Unknown actions, mutation actions, unknown parameters, credential-shaped parameters, invalid enums, invalid dates, and out-of-range values fail closed. The contracts do not implement dispatch, create agent processes, grant account access, or grant new runtime capability. Organization metadata is not proof that a role is active in production.

## Memory privacy boundary

Only sanitized architecture, approved engineering decisions, test commands, verified fixes, source paths, and PR handoffs may enter development memory. Never ingest credentials, production logs, personal data, spreadsheet rows, stock balances, PO contents, or transaction records. Memory is not a source of live operational truth.

## Validation and rollout

Run npm run test:agent. A passing test validates the development contract and existing Agent tests; it does not prove runtime integration or production deployment. Any future connector must be authenticated, narrowly scoped, read-only, and fail closed, with a separately reviewed human approval gate. Production deployment remains disabled until separate explicit approval after CI and security review.
