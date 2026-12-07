# Notification, UI Surface, and PO Arrival Audit Design

**Status:** Authorized for implementation by operator, 2026-12-07
**Product:** GUDANG69_PRODIS
**Approach:** A — staged audit using the shared design system
**References:** `.agents/skills/ui-ux-pro-max/SKILL.md`; Superpowers brainstorming, planning, TDD, and verification

## Intent
Improve the PWA's visual clarity and card independence across pages while verifying that PO arrival status reflects real inbound transactions accurately. The user selected approach A and confirmed that the bulk-read card must appear only when unread notifications exist.

## Goals
- Keep the notification bulk action visible only when unread count is greater than zero; when activated, mark all existing notifications read without deleting them.
- Audit the full page set for unnecessary card-in-card nesting, redundant descriptions, inconsistent spacing, borders, radius, elevation, and responsive behavior.
- Keep each meaningful card visually independent; remove only redundant wrapper surfaces, not semantic grouping or useful content.
- Verify PO arrival calculations from the spreadsheet's `purchase order` and `Barang masuk` sources through Code.gs, Worker period handling, API normalization, and PWA presentation.
- Report and correct only defects proven by focused regression tests.

## Non-goals / anti-goals
- Do not change stock formulas, stock transactions, purchase-order creation, inbound write/confirmation flows, spreadsheet structure, Supabase authentication, queue/sync behavior, API contracts, or backend write permissions.
- Do not deploy to production or merge without verification and explicit operator approval.
- Do not globally flatten all containers; nested layout/grouping may remain where it is not a card surface or is required for accessibility/semantics.
- Do not infer a PO arrival from a planned date alone; actual arrival must be supported by an inbound transaction record.

## Current findings
- `src/pages/NotificationsPage.jsx` already renders the bulk-read card only for `unread > 0`, calls `markNotificationsRead()`, and refreshes the list/count. Existing tests cover visibility and the bulk action.
- `Code.gs:getStatusPO` derives status from arrival quantities and inbound transactions, with a primary item-index match and a name-based fallback.
- The name fallback is a risk when a PO number is absent or repeated item names exist; this needs a failing regression test before any behavior change.
- `StatusPOHub.jsx` and `DashboardPage.jsx` trust a textual status before reconciling it with `qtyPO` and `qtyDatang`; conflicting values can create a false completed label. Test and correct only the display normalization if confirmed.
- `worker.js` derives delayed status from the item status and `tglKedatangan`; confirm the date field semantics and period boundaries before changing it.

## Design decisions
- Notification action: keep the existing card and behavior; keep it hidden at zero unread; expose a descriptive accessible label and preserve the notification records.
- Visual system: build on existing theme tokens and page-scoped CSS. No new global color system, no indiscriminate CSS overrides.
- Card independence: each standalone card owns its own surface/border/radius/padding; inner content should not acquire a second card surface unless it represents a genuinely separate action or record.
- PO truth source: actual inbound rows in `Barang masuk`, matched to the active PO by stable PO/item identity where available; quantity-based status is authoritative. Planned arrival date is for lateness only.
- Scope: UI and tests may change broadly; operational data/write paths remain frozen.

## Acceptance criteria
- All 3 themes and responsive PWA page smoke checks remain valid.
- Notification bulk action appears iff unread count > 0; activating it marks all read and the card disappears after refresh.
- No unnecessary nested card surface remains in audited page components.
- PO status is never "SELESAI" when received quantity is below ordered quantity, and is never attributed to a different PO/item by ambiguous fallback matching.
- PO summary counts and quantities reconcile to displayed items.
- Existing transaction, stock, PO write, auth, and sync tests remain unchanged and pass.
- GitHub Actions tests/build/smoke pass. Production deployment remains gated.

## Approaches considered
1. **Staged audit with shared design system (selected):** audit components and shared page styles, make narrowly scoped corrections, and test each behavior. Lowest regression risk.
2. Full visual rewrite: rejected because it changes too much surface area at once and increases the chance of regressions.
