# GudangAI Agent Ecosystem — Implementation Status

This branch adds a development-only typed action contract and an opt-in local ai-memory initializer. It does not add either upstream as a PWA runtime dependency.

## Compatibility findings

- BuilderIO/agent-native includes a separately consumable @agent-native/actions package. Its pinned upstream README lists Vite and Cloudflare Workers as supported integration targets. Incremental adoption is technically plausible, but this branch does not install the package or alter Worker execution.
- akitaonrails/ai-memory is a separate Rust CLI/service for coding-agent continuity, not a binary to embed inside Cloudflare Workers.

## This branch

- `dev/agent-ecosystem/rubee-actions.v1.mjs`: strict development-only map of current Worker read actions.
- `dev/agent-ecosystem/rubee-actions.test.mjs`: permission, schema, bounds, and mutation-denial tests.
- `dev/ai-memory`: isolated private data-root policy and local initializer.
- No production Worker imports, routes, secrets, Supabase, Apps Script, spreadsheet, transactions, or deployment configuration are changed.

## Action contract rules

Every mapped action requires an authenticated Supabase bearer session, declares a narrow permission label, is read-only, and executes only through the existing Worker gateway. Unknown actions, mutation actions, unknown parameters, credential-shaped parameters, invalid enums, invalid dates, and out-of-range integers fail closed. The contract does not implement dispatch and does not grant new runtime capability.

Initial parameter schemas are conservative. Before a future adapter consumes them, compare each action's actual Apps Script contract and Worker call sites, then add explicit per-action fixtures. Do not loosen schemas just to pass tests.

## ai-memory rules

The local initializer uses `AI_MEMORY_DATA_DIR` and `ai-memory init` only. It does not run upstream `setup`, because that command may install lifecycle hooks and MCP integrations into user-level coding-agent configuration. Those effects require separate explicit review and approval.

## Validation

Run `npm run test:agent`. A passing test validates only this development contract and existing Agent tests; it does not prove runtime integration or production deployment.
