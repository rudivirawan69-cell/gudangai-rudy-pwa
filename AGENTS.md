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
