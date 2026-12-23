# GudangAI-69 — GitHub Copilot instructions

## Mandatory operating boundary

- Work only on the current feature or task branch. Never commit directly to `main`.
- Keep production unchanged. Do not deploy, publish, merge, or promote anything unless the user explicitly authorizes that exact action.
- Do not run `wrangler deploy`, `wrangler versions deploy`, remote D1 migrations, Cloudflare configuration writes, `clasp push`, Apps Script deployments, Supabase production mutations, or any production workflow.
- Do not invoke a `workflow_dispatch` workflow that can mutate production or warehouse data.
- Do not read, print, copy, or request production secrets. Never create committed `.env`, `.dev.vars`, credentials, tokens, service-account files, or production data snapshots.
- Do not change `wrangler.jsonc`, production bindings, secrets declarations, spreadsheet IDs, API contracts, Worker routing, Apps Script, sync queues, authentication, or deployment workflows unless the task explicitly requires it and the user has approved the scope.
- Treat warehouse stock, transaction, HOLD, and mutation data as operationally sensitive. Use fixtures and isolated mocks for tests.

## Before editing

1. Read `AGENTS.md` and the relevant project documentation.
2. Run `git status --short --branch`; preserve all existing user changes.
3. Confirm the current branch is not `main`. If it is, stop and ask for a feature branch.
4. Inspect the affected code, tests, callers, API contracts, and workflow triggers before proposing a change.
5. State the intended file scope and risks. Prefer the smallest reversible patch.

## Development and verification

- Use the lockfile and `npm ci`; do not replace the package manager or regenerate the lockfile without a reason.
- Use `npm run lint`, relevant targeted tests, `npm run test:agent` when Agent/Rubee behavior is affected, and `npm run build` as appropriate.
- Run browser tests only after installing the required browser dependencies. Report commands and actual outcomes; never claim tests passed if they were not run.
- For UI work, follow `.agents/skills/ui-ux-pro-max/SKILL.md` and validate the project's supported responsive widths.
- Preserve Gudang Depan/Gudang Belakang data, themes, storage keys, and transaction contexts as separate domains.
- For transaction or stock changes, preserve idempotency, backend validation, auditability, and rollback behavior. Never use production data to make tests pass.

## Git and delivery

- Keep commits focused and descriptive on the feature branch.
- Open or update a pull request targeting `main`; summarize scope, risks, tests, and any unverified items.
- Do not approve, merge, enable auto-merge, or deploy the pull request.
- Stop and request user approval before any action that can affect production, secrets, billing, external integrations, or live warehouse records.
