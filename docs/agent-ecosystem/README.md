# GudangAI Agent Ecosystem — Implementation Status

This branch adds a development-only typed action contract and an opt-in local ai-memory initializer. It does not add either upstream as a PWA runtime dependency.

## Verified upstream compatibility

- BuilderIO/agent-native provides a separately consumable `@agent-native/actions` package. Its pinned upstream README lists Vite and Cloudflare Workers as supported integration targets. Incremental adoption is technically plausible, but this branch does not install the package or alter Worker execution.
- akitaonrails/ai-memory is a separate Rust CLI/service. It must run as a separate developer-side or separately hosted service; it is not embedded inside Cloudflare Workers.

## Architecture and invariants

The existing GudangAI Worker/API and Apps Script spreadsheet remain the source of truth for business operations. The development action contract describes existing capabilities; it does not become a second business-logic implementation.

- Supabase authentication and authorization unchanged.
- Existing Worker routes, Apps Script gateway, spreadsheet formulas, stock/PO models, transaction idempotency, and synchronization remain unchanged.
- No production Worker imports, routes, secrets, Supabase schema, Apps Script, spreadsheet, transactions, or deployment configuration are changed.
- No upstream runtime dependency is installed.

## This branch

- `dev/agent-ecosystem/rubee-actions.v1.mjs`: strict development-only map of 22 current Worker read actions.
- `dev/agent-ecosystem/rubee-actions.test.mjs`: permission, schema, bounds, and mutation-denial tests.
- `dev/ai-memory`: isolated private data-root policy and local initializer.
- `scripts/setup-ai-memory-dev.mjs`: checks CLI version 3.7.5 and initializes only the repository-local data root.

## Action contract rules

Every mapped action requires an authenticated Supabase bearer session, declares a narrow permission label, and is read-only. Only actions with a verified Apps Script handler are executable through the existing Worker gateway. `getMutationRecommendations` and `getPendingAgentDrafts` remain non-executable because the repository's Apps Script snapshot has no matching handlers. `getAgentKnowledge` is executable only in `manifest` mode; `context` and `mutasi` are blocked until their backend behavior is implemented and verified. Unknown actions, mutation actions, unknown parameters, credential-shaped parameters, invalid enums, invalid dates, and out-of-range values fail closed. The contract does not implement dispatch and does not grant new runtime capability.

Initial parameter schemas are conservative. Before a future adapter consumes them, compare each action's actual Apps Script contract and Worker call sites, then add explicit per-action fixtures. Do not loosen schemas just to pass tests.

Any future agent-assisted code edit must be emitted as a reviewable patch in a non-production branch and require CI plus human review before merge. No automatic merge or production deployment is authorized.

## ai-memory privacy boundary

The local initializer uses `AI_MEMORY_DATA_DIR` and `ai-memory init` only. It does not run upstream `setup`, because that command may install lifecycle hooks and MCP integrations into user-level coding-agent configuration. Those effects require separate explicit review and approval.

Only sanitized architecture, approved engineering decisions, test commands, verified fixes, source paths, and PR handoffs may enter this memory. Never ingest credentials, production logs, personal data, spreadsheet rows, stock balances, PO contents, or transaction records. The local store is ignored by Git.

## Validation and rollout

Run `npm run test:agent`. A passing test validates only this development contract and existing Agent tests; it does not prove runtime integration or production deployment. The optional Rubee-to-memory connector remains disabled. Any future connector must be authenticated, narrowly scoped, read-only, and fail closed, with a separately reviewed human approval gate.
