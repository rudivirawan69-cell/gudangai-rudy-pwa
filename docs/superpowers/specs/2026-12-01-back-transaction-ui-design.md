# Gudang Belakang Transaction UI/UX Design

**Status:** Implementation authorized by operator, 2026-12-01  
**Product:** GUDANG69_PRODIS · Gudang Belakang  
**Design references:** `.agents/skills/ui-ux-pro-max/SKILL.md`; enabled `obra/superpowers` workflow

## Intent

Turn the already connected Gudang Belakang PWA workspace from a read-only monitoring screen into a usable cold-storage operations interface. Operators must be able to prepare and submit item-in, item-out, and damaged-item transactions without entering the Gudang Depan workflow.

## Goals

- Provide three explicit transaction modes: MASUK, KELUAR, and RUSAK.
- Allow selecting only items returned by the BACK stock API, with entity-aware filtering and visible current BACK balance.
- Support date, quantity, optional line note, and a multi-item cart.
- Review a transaction before submission and give clear loading, success, failure, and retry feedback.
- Keep a failed transaction draft and its idempotency ID so retry does not silently create a new operation.
- Enforce the Worker contract in the UI: one request, 1–35 items; valid entity; positive quantity; valid BACK SKU prefix; date in YYYY-MM-DD.
- Prevent KELUAR/RUSAK quantities above the latest displayed BACK stock balance as a client-side guard; the backend remains authoritative.
- Improve the BACK summary, stock, and history views with a mobile-first cold-storage visual language.

## Non-goals and anti-goals

- No Worker, Apps Script, Supabase auth, spreadsheet, transaction contract, queue, deployment workflow, or Wrangler configuration changes.
- Do not enable `GUDANGAI_BACK_WRITES_ENABLED`; preserve the existing server-side safety gate.
- Do not write through the FRONT queue or reuse FRONT local draft keys.
- Do not merge FRONT and BACK stock, history, transaction IDs, timestamps, or source status.
- No automatic splitting of a transaction above 35 items; that could partially apply a single operator intent.
- No silent fallback to FRONT master/catalog data when BACK stock search is unavailable.

## Visual and interaction direction

- Keep the existing BACK-only top header and its blue identity intact.
- Use a clean enterprise cold-storage visual system: deep navy text, clear blue primary action, white surfaces, restrained semantic green/amber/red states, and Lucide icons.
- Use independent surfaces with consistent spacing; avoid nested cards and decorative ghost shadows.
- Mobile-first at 360px; validate 360, 375, 768, and 1024px widths.
- Touch targets at least 44px high, visible focus, labels independent of placeholders, readable error text near the form, and reduced-motion support.
- Navigation: Ringkasan, Transaksi, Stok, Riwayat.
- Summary has quick actions for Masuk/Keluar/Rusak. Transaction screen has mode selection, entity/date, BACK item search, cart, review, and final confirmation.
- Stock screen has search and entity filter; history identifies transaction type, date, entity, and item count/quantity where returned by the API.

## Transaction behavior

- API adapter: existing `createBackApi().submitTransaction(payload)`; no new route.
- Payload: `{ type, entity, tanggal, clientTxId, items: [{ kode, qty, keterangan?, clientItemId? }] }`.
- The UI creates a stable 8–128 character `clientTxId` for an unchanged draft and reuses it after failures. This is a stable retry reference, not proof of backend idempotency; Apps Script must enforce deduplication before production writes are enabled.
- After a confirmed successful API response, refresh BACK stock/history and clear the draft.
- If the Worker returns `BACK_WRITES_DISABLED`, preserve the cart and show the returned message. Never bypass this state.
- Network/unknown errors preserve the cart and retry reference; do not auto-retry. If a timeout occurs after server acceptance, duplicate prevention depends on Apps Script honoring `clientTxId`.
- BACK transaction draft storage is namespaced separately from FRONT.

## Acceptance criteria

- Operator can prepare and review MASUK, KELUAR, and RUSAK transactions using BACK-only stock.
- Invalid/mismatched entity SKU, empty cart, zero/negative quantity, >35 lines, and over-balance KELUAR/RUSAK are blocked before submit.
- Successful submit calls only the BACK API and refreshes BACK data.
- Failed submit retains the draft and stable retry reference with an actionable message; backend deduplication must be verified separately.
- No FRONT queue/API, auth, Worker, Apps Script, spreadsheet, or deployment configuration changes.
- Responsive layout, accessible labels/focus/touch targets, existing BACK health, stock, and history behavior remain intact.
- Automated tests, lint, and production build pass in CI before the PR is considered ready.
