# GudangAI Development Memory — Isolated Workspace

Status: scaffolded. Initialize the pinned CLI only on the intended private developer workstation.

This is engineering continuity only: sanitized architecture, decisions, source paths, regressions, CI evidence, and PR handoffs. It is not Rubee operational memory. Never ingest live stock, PO, transaction, customer, employee, supplier, spreadsheet, or production-log data.

## Pinned upstream

- Repository: https://github.com/akitaonrails/ai-memory
- Commit: ac164bc1dfa60a57b6783bfd165de54536f9319b
- Recorded release: 3.7.5
- Rust requirement: 1.95+
- Local data root: dev/ai-memory/data (ignored by Git)

The pinned upstream documents AI_MEMORY_DATA_DIR and ai-memory init. Fresh initialization creates private directories and a root bearer token in an owner-only file.

## Safe initialization

1. Install/build the exact pinned source or verified release in the private development environment. Do not pipe an unreviewed latest installer into a shell. Verify the binary reports 3.7.5 and verify the release checksum.
2. From the repository root, run:

   ```bash
   node scripts/setup-ai-memory-dev.mjs
   ```

   The script checks the installed CLI version and initializes only dev/ai-memory/data. It does not overwrite existing config, start a server, install lifecycle hooks, register MCP clients, or change global agent settings.
3. Inspect generated config and owner-only bearer file locally. Never print, copy, commit, or share the bearer token.
4. Keep any later server bound to 127.0.0.1. No LAN binding, tunnel, public URL, cloud LLM provider, consolidation, auto-improve, or remote MCP bridge is approved in this phase.
5. Review any later MCP tool list and project scope separately. Rubee must not receive write, delete, admin, hook, user-management, or project-management tools.

## Data policy

Allowed: sanitized architecture, approved engineering decisions, test commands, CI failure patterns, verified fixes, source paths, and PR handoffs.

Forbidden: API keys, bearer tokens, passwords, PINs, .env contents, Cloudflare secrets, raw spreadsheet rows, stock balances, PO contents, transaction records, personal/customer/employee/supplier data, authorization headers, request payloads, production logs, or screenshots containing live operational data.

## Boundary

This workspace is disconnected from PWA runtime. It does not modify Worker, Supabase, Apps Script, spreadsheet, stock, PO, transaction, sync, production configuration, or deployment. The dev/agent-ecosystem contract is a test fixture only and is not imported by worker.js.
