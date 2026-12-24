# GudangAI RUDY PWA — Design & Interaction System

> Project-specific design contract for human developers and AI coding agents.
> This document is an implementation guide, not a replacement for the CSS source of truth or application behavior.

## 1. Product intent

GudangAI is an operational warehouse PWA for stock visibility, purchase-order monitoring, warehouse input, cart review, transaction synchronization, and AI-assisted operational support.

The interface must prioritize:
- Fast, unambiguous work on Android phones and tablets.
- A coherent desktop experience with navigation adapted for wide screens.
- High legibility for quantities, stock status, dates, PO status, and sync outcomes.
- Clear separation between draft, queued, submitted, and server-confirmed data.
- Predictable interactions that prevent accidental or duplicate stock transactions.

Do not copy another brand's identity. Use external DESIGN.md references only as inspiration for documented design methods; GudangAI's own tokens, workflows, and constraints take precedence.

## 2. Source of truth and project constraints

### Visual authority

The canonical theme IDs are stable application identifiers:
- `soft_light` — Soft Light / Soft Clay (Soft Clay dominant, Neumorphism supporting)
- `deep_ocean` — Deep Ocean (Layered 3D Depth dominant)
- `graphite_titanium` — Graphite Titanium (Layered 3D Depth with firm titanium/gold contours)

The intended final visual cascade is defined by `src/css-theme-imports.css`. The canonical authority files are:
- `src/uiux-design-system-2026.css`
- `src/uiux-unified-3modes-2026.css`
- `src/uiux-theme-authority-2026.css`

The semantic theme authority (`uiux-theme-authority-2026.css`) follows legacy and component styles. The professional page composition layer (`uiux-professional-pages-2026.css`) loads immediately after it and consumes only the semantic tokens. When a visual defect is found, inspect the actual cascade, selector specificity, component markup, and computed token usage before adding overrides. Do not create another competing global theme layer.

Theme names may change for display, but do not rename the theme IDs, local-storage keys, or persisted user preferences without an explicitly approved migration.

### Non-negotiable boundaries

For UI-only work:
- Do not change Supabase Auth, API contracts, Cloudflare Worker behavior, Apps Script `Code.gs`, spreadsheet IDs, transaction payloads, sync queue semantics, or deployment workflows.
- Do not change stock calculation, PO logic, master-data matching, or source-of-truth rules as a side effect of styling.
- Keep Gudang Depan and Gudang Belakang data, themes, storage keys, and transaction contexts isolated.
- Never show Front warehouse data as Back warehouse data or simulate a successful Back API when it has not been verified.
- Work on a feature branch and use a pull request. Do not merge or deploy without explicit user approval.
- Preserve unrelated working behavior; prefer the smallest change that solves the verified defect.

## 3. Theme roles

Use semantic tokens rather than hard-coded colors inside page components.

| Role | Soft Light / Soft Clay | Deep Ocean | Graphite Titanium |
|---|---|---|---|
| Theme ID | `soft_light` | `deep_ocean` | `graphite_titanium` |
| App canvas | `#F2EEE9` | `#07182E` | `#0D0E12` |
| Main surface | `#F7F3EE` | `#102B4B` | `#1A1C22` |
| Secondary surface | `#EAE2D9` | `#17395E` | `#252832` |
| Main text | `#292B2A` | `#F4F8FF` | `#FAF6EC` |
| Muted text | `#555B57` | `#C3D7EB` | `#D2C8B6` |
| Accent | `#A86F58` | `#75BFFF` | `#D6A64C` |

Operational status colors must remain semantically consistent in all themes:
- Success / Aman / confirmed: green family.
- Warning / Waspada / pending attention: amber family.
- Danger / Kritis / failed: red family.
- Neutral / queued / informational: theme-appropriate neutral family.

Status must never be conveyed by color alone. Pair it with readable text and, where useful, an icon. Never use a pale foreground on a pale surface or a muted foreground on a similarly toned surface.

## 4. Contrast, typography, and information hierarchy

- Body text and essential labels: target WCAG contrast of at least 4.5:1.
- Large text: at least 3:1; meaningful icons and control boundaries: at least 3:1.
- Verify contrast for every theme and every state: default, hover, focus, active, disabled, loading, success, warning, and error.
- Do not reduce opacity on essential text to create a muted appearance. Use an explicit readable muted-text token.
- Stock numbers, quantities, dates, PO references, and sync counts should use clear hierarchy and tabular numerals where appropriate.
- Labels must remain visible when a field is focused or populated; placeholders are not labels.
- Use consistent type scale, line height, weight, and spacing. Avoid tiny captions for operationally important information.

## 5. Surfaces and component language

- Use one clear surface per content group. Avoid nested cards, card-within-card layouts, decorative ghost panels, and unnecessary explanatory copy.
- Separate content with spacing, typography, dividers, or a single intentional surface—not repeated containers.
- Inputs, selectors, buttons, dialogs, and tables must inherit the active theme's surface, text, border, focus, and status tokens.
- Interactive controls need visible focus states, pressed states, disabled states, and loading feedback.
- Touch controls should be comfortably usable on phones; target at least 44 × 44 CSS px where practical.
- Destructive actions must be visually distinct and require appropriate confirmation.
- Dialogs must have a clear title, purpose, primary action, secondary/cancel action, and safe dismissal behavior.

## 6. Responsive behavior

Validate at minimum:
- Phones: 360, 375, 390, and 430 CSS px.
- Tablet: 768 CSS px.
- Desktop: 1024 and 1440 CSS px.

Expected behavior:
- Mobile is the primary operational layout: compact, readable, touch-friendly, and vertically scrollable.
- Desktop must use available width deliberately. Adapt the main navigation to a right-side or otherwise desktop-appropriate sidebar pattern as specified by the product, rather than stretching the mobile navigation.
- Do not introduce horizontal page overflow. Wide data tables must have a deliberate responsive treatment.
- Keep important actions reachable without covering content. Respect safe-area insets on mobile.
- Dialogs and cart-review surfaces must fit small screens, scroll internally only when necessary, and keep confirmation actions visible.
- Do not lock body scrolling accidentally. Sticky elements must not obscure focused fields or anchor targets.
- Responsive changes must not alter the meaning or sequence of a transaction.

## 7. Operational interaction contracts

### Stock and warehouse input

- Make the selected warehouse and transaction type explicit.
- Keep item identity, quantity, unit, notes, and validation feedback visually associated.
- Show unmatched or ambiguous master-data items as warnings; do not silently convert or discard them.
- Only the approved transaction types may write stock movements: Barang masuk, Barang keluar, and Rusak.
- Do not write to Stock CV, Stock PT, Dashboard, or purchase-order source data from a UI-only change.

### Cart review

Before submission, show a review state with each item clearly identifiable and its quantity, destination/division (CV/PT where relevant), and validation status.
- The operator must be able to inspect and correct the cart before submission.
- Make the final submit action explicit; do not submit merely by opening or closing the review.
- Prevent accidental double submission and preserve the existing idempotency mechanism.
- Do not hide unmatched items or silently omit failed rows.

### Synchronization and server verification

Clearly distinguish:
1. Local draft or cart.
2. Queued / waiting to sync.
3. Request sent / processing.
4. Server-confirmed success.
5. Failed or requiring operator action.

A local queue state is not proof of server success. Show server verification only when the actual response confirms it. Preserve existing RequestID, DeviceID, payload hash, retry, and idempotency behavior. Never fabricate a success indicator from optimistic UI state.

### Notifications and AI assistant

- Unread/read states must be explicit and actions should only appear when relevant.
- AI responses must remain readable when voice is disabled and synchronized with mascot/voice behavior when voice is enabled.
- Stop or cancel speech when a new response starts or the user leaves the relevant view, following the existing implementation contract.
- Do not let visual animation block input, navigation, or access to the written answer.

## 8. Accessibility and motion

- All actions must be keyboard reachable and have visible focus.
- Use semantic buttons, labels, headings, and dialog behavior.
- Provide accessible names for icon-only controls.
- Respect `prefers-reduced-motion`; motion must not be required to understand state.
- Avoid flashing, excessive parallax, or long transitions in operational workflows.
- Ensure focus is restored sensibly after dialogs close.

## 9. Quality gates for every change

Before reporting a UI change as complete:
1. Inspect the relevant page, shared component, CSS import order, and current data/state flow.
2. State the intended behavior and edge cases before implementation.
3. Add or update a regression test before or alongside the fix.
4. Run targeted tests, lint, and production build.
5. Run responsive browser checks at the viewport widths above.
6. Verify all three themes, including text, numbers, borders, controls, dialogs, loading, empty, success, and error states.
7. Verify that unrelated authentication, API, sync, stock, PO, and warehouse isolation behavior remains unchanged.
8. Report exactly which checks ran and their actual outcomes. Never infer a passing test from a successful build.
9. Keep merge and deployment as separate approval gates.

## 10. Agent execution protocol

For non-trivial work, use this sequence:
1. Discover: inspect existing implementation and reproduce the issue.
2. Plan: define scope, files, invariants, tests, and rollback boundary.
3. Test first: create a focused failing regression test.
4. Implement: make the smallest cohesive change.
5. Verify: run targeted and full required checks, including responsive/theme coverage.
6. Review: inspect the diff for unrelated changes, data-flow changes, and accessibility regressions.
7. Deliver: summarize changed files, test evidence, remaining risks, and PR/deployment status.

When repository-specific instructions in `AGENTS.md` are stricter, follow them. This document complements `AGENTS.md`; it does not override it.
