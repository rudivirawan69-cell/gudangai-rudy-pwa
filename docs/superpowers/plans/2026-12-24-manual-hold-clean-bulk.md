# Implementation Plan: Manual HOLD, Clean Sync, and Functional Mutasi

Date: 2026-12-24

## Scope

Repository branch: `feat/manual-hold-clean-bulk-20261224`

### Step 1 — Regression contracts (RED)
- Add source-contract tests for explicit manual HOLD, full-line quantity routing, no HOLD classification in Sync, auto handoff, paired-code search, and conservative bulk chunking.
- Add the tests to the existing `npm test` script.
- Confirm the new tests fail against the current implementation before changing product code.

### Step 2 — Input stock visibility and manual HOLD
- Use only the selected entity's non-demo live stock catalog.
- Show remaining stock on each outbound cart row.
- Add a per-row `Pindah ke HOLD` action for shortages.
- Call the existing append-only `stageHoldFromPreflight` action with the original qty and stable `clientItemId`.
- Remove the cart row only after an OPEN response with matching read-back; preserve it on errors or ambiguous results.
- Block KIRIM while any outbound row has insufficient or unverified stock. Do not split quantities.

### Step 3 — Clean, automatic Sync handoff
- Persist only remaining clean positive-quantity rows with `autoSend: true`.
- Navigate immediately to Sinkronisasi after durable staging.
- Let Sync claim and process the handoff once without a second confirmation.
- Keep `clientItemId` identity, queue serialization, exact read-back, and ambiguous-write recovery.

### Step 4 — Remove writer-side HOLD classification
- Remove the Sync-time `preflightAndStageHolds` / `stageHoldFromPreflight` routing from the normal bulk path.
- Send only positive-quantity clean rows through the existing `submitItems` → `bulkTransaction` pipeline.
- Preserve the backend's stock-race rejection guard and keep rejected items recoverable for manual HOLD.
- Do not write local or spreadsheet HOLD placeholder rows with qty 0.

### Step 5 — Functional Mutasi and complete HOLD page
- Extend the existing read-only paired-stock recommendation response with the official H:I pair list and current stock values for both entities.
- Add searchable product results to the Mutasi page; operator chooses source direction and qty.
- Use the existing atomic paired-mutation API and stable pair ID.
- Change HOLD page filtering so both paired and independent HOLD items are visible.
- Keep the history view available without using the title `Riwayat Mutasi` as the primary Mutasi page.

### Step 6 — Verification
- Run focused tests, the complete `npm test`, lint, and production build through GitHub Actions.
- Inspect the final diff and CI logs.
- Do not merge or deploy. Request explicit approval after evidence is available.

## Constraints

- Never modify `main` directly.
- No Apps Script production deployment or spreadsheet writes.
- No Supabase/D1 writes during tests.
- Do not raise bulk chunk size above the verified backend capability.
- Do not change Barang Masuk behavior.
- Any timeout or uncertain write must go through existing exact read-back reconciliation before retry.
