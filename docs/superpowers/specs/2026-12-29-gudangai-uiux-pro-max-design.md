# GudangAI-69 UI/UX Pro Max Refresh — Design Specification

**Status:** Proposed for owner approval  
**Base:** `main` at `81e450d98b808e79721f465bc74e901c3753b92b`  
**Working branch:** `uiux/pro-max-full-pwa-refresh`  
**Production target:** `https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev/`

## Intent

Raise the entire GudangAI-69 PWA to a coherent, professional warehouse-operations interface. Improve visual hierarchy, legibility, navigation, responsive behavior, interaction feedback, and accessibility without changing operational behavior.

## Approaches considered

1. **Continue the legacy visual PRs (#408/#433):** reuses prior work but inherits branch age, conflicts, and uncertain compatibility with current `main`.
2. **Clean refresh from current `main` (selected):** create an isolated feature branch, retain only verified reusable patterns from prior PRs, audit page-by-page, and implement presentation-only changes with regression gates. This minimizes inherited risk.
3. **Replace the design system wholesale:** rejected because it discards the approved three-theme identity and increases regression risk.

## Visual direction

Preserve the approved distinct theme identities:
- **Soft Light:** Soft Clay, warm neutral surfaces, restrained neumorphic depth.
- **Deep Ocean:** layered navy depth, clear cyan/blue accents, high legibility.
- **Graphite Titanium:** graphite/titanium industrial depth, crisp contours and restrained metallic accents.

Across themes use a consistent spacing/type scale, semantic color tokens, clear section hierarchy, independent surfaces (avoid nested cards), purposeful status color, readable data density, and restrained motion. Avoid low-contrast text, decorative shadow stacks, tiny labels, emoji used as icons, and hover-only interactions.

## Scope

Audit and improve the visual layer for login, warehouse selection, home/dashboard, stock, transaction input/cart, purchase orders, history, Rubee Agent, notifications, settings, and responsive navigation. Include loading, empty, error, offline, and sync states where existing screens expose them.

Target viewports: 360, 375, 390, 430, 768, 1024, and 1440 CSS px. Validate all three themes. Target WCAG 2.2 AA for contrast, keyboard/focus, labels, semantics, and touch targets.

## Non-goals and hard constraints

- No changes to authentication/session behavior, routing semantics, API contracts, Cloudflare Worker, Apps Script Code.gs, spreadsheet IDs/formulas, D1/Supabase schemas, sync queue, transaction logic, permissions, or deployment workflows.
- Preserve Gudang Depan and Gudang Belakang data/theme/storage/transaction isolation; do not fake a warehouse switch or fabricate data.
- Do not remove or weaken security controls, including Cloudflare Access.
- No merge, production deployment, rollback, or production configuration change without separate explicit authorization.
- Keep the canonical production URL unchanged.

## Implementation principles

Use the repository-local UI-UX Pro Max skill at `.agents/skills/ui-ux-pro-max/SKILL.md`, and the Superpowers discovery, planning, TDD, review, and verification workflow. First map CSS import order, page roots, shared components, existing tests, and open UI PRs. Prefer scoped semantic-token and component-level fixes over app-wide selector overrides. Add/adjust regression tests before implementation. Verify lint, unit/contract tests, production build, and Playwright visual/responsive flows before requesting review.

## Acceptance criteria

1. All target pages render coherently in all three themes without regressions to theme switching.
2. No unintended horizontal overflow at the target viewport widths.
3. Typography, contrast, focus, touch targets, form labels, status semantics, and error feedback meet the agreed accessibility targets.
4. Surfaces are visually independent; nested card-on-card patterns are removed where they obscure hierarchy.
5. Existing navigation, login, stock data, transaction flows, PO, sync, agent, and front/back isolation remain behaviorally unchanged.
6. Relevant automated tests, lint, and production build pass; screenshots and a review checklist are attached to the PR.
7. The PR remains unmerged and production remains unchanged pending owner approval.
