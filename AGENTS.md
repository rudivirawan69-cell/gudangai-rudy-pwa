# GudangAI PWA — Agent Instructions

## UI/UX Pro Max
For UI/UX design, audit, and implementation tasks, use the project-local UI UX Pro Max skill when it is installed at `.agents/skills/ui-ux-pro-max/SKILL.md`. Install it with `npm run uiux:setup`; refresh it with `npm run uiux:update`. Follow its design-system search and pre-delivery checks rather than inventing a new visual system.

## Non-negotiable project constraints
- Preserve the existing Gudang Depan experience unless the task explicitly authorizes a change to it.
- Do not alter the app header, authentication, API contracts, Cloudflare Worker, Apps Script Code.gs, spreadsheet IDs, sync queue, or deployment workflows during a UI-only task.
- Keep Gudang Depan and Gudang Belakang data, themes, storage keys, and transaction contexts isolated. Never display Front data as Back data or simulate a working warehouse switch without a verified Back API.
- Preserve the existing three Gudang Depan themes and their current behavior.
- Prefer responsive, accessible enterprise warehouse UI; validate 360px, 375px, 768px, and 1024px widths.
- Avoid nested cards, low-contrast text, decorative ghost-card shadows, and unnecessary descriptions.
- Run the relevant lint, tests, and production build before reporting completion. State clearly which checks were actually run.
- Work on a feature branch and open a pull request. Do not merge or deploy unless the user explicitly authorizes it.

## Superpowers development methodology
The project references the upstream `obra/superpowers` plugin for structured brainstorming, approved design/specification, implementation planning, TDD, systematic debugging, code review, and evidence-based completion. See `docs/AGENT-TOOLING.md`.

For Codex App, install Superpowers from the Plugins sidebar (Coding category) and select the official Superpowers plugin. The repository marketplace catalog is at `.agents/plugins/marketplace.json`. Plugin installation is per Codex environment; a repository manifest does not silently install or execute third-party code.

Apply the methodology with project safeguards:
- Never bypass user approval of scope or deployment.
- Keep work on an isolated branch; do not edit production main directly.
- Preserve Gudang Depan, its header, theme behavior, data sources, auth, sync, Worker, Apps Script, and deployment configuration unless explicitly authorized.
- Require tests and real verification evidence before reporting a fix as complete.
