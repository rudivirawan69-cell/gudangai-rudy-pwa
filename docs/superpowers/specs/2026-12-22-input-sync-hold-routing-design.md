# Input-to-Synchronization Routing Design

Date: 2026-12-22

## Intent
Make the Input page a fast, deterministic handoff surface. Pressing KIRIM persists the complete transaction once and navigates immediately to Sinkronisasi. Sinkronisasi owns live preflight, lane classification, HOLD staging, clean bulk writes, read-back, and queue finalization.

## Goals
- Input does not call live preflight or create HOLD records.
- Every valid submitted item is durably staged in the local outbox with its original clientItemId before navigation.
- Successful handoff always navigates to `sync`.
- Sync performs live preflight for outbound transactions before any spreadsheet write.
- Only `bersih` items reach `bulkTransaction`; paired HOLD and independent HOLD are staged via the existing `stageHoldFromPreflight` action.
- Rejected or unverified items remain in the queue for safe retry/reconciliation.
- Existing idempotency, paired mutation ledger, read-back, and writer allowlist contracts remain intact.

## Non-goals
- No production merge or deployment.
- No change to Gudang Belakang isolation, authentication, Worker authorization, or spreadsheet schema.
- No redesign of HOLD/Mutasi approval UI.
- No change to inbound/damaged transaction semantics beyond consistent queue handoff.

## Approaches
1. Keep preflight in Input and add a sync redirect: rejected because Input remains slow and owns backend responsibilities, and mixed transactions are split before the outbox.
2. Move preflight and HOLD staging into Sync queue processor (chosen): Input becomes a local durable handoff; Sync owns all routing and can report per-item results. Existing backend actions and queue identity are reused.
3. Create a new server-side orchestration endpoint: rejected for this repair because it expands Worker/Apps Script contracts and increases production integration risk.

## Behavior
- Input validates only local form completeness and stable item identities, calls `stagePendingTransaction({ items: allItems, autoSend: true })`, then clears only the submitted cart items and navigates to `sync`.
- Sync groups queued items by operation/entity/date, reconciles uncertain writes first, then performs read-only live preflight for `barangKeluar` in bounded chunks.
- Preflight indices are remapped to the original group. Any rejected/missing live classification is not written. HOLD rows are staged with the same clientItemId and exact date/quantity; only after a successful, read-back-confirmed HOLD stage are they marked as confirmed HOLD.
- Only the `bersih` subset is sent to existing `submitItems` / `bulkTransaction`.
- Queue finalization removes confirmed clean and confirmed HOLD rows; failed/ambiguous rows remain with `PENDING_VERIFY` and an explanatory error.
- Navigation after handoff is always `sync`, including all-HOLD and mixed submissions.

## Constraints
- Preserve existing queue lock, clientItemId identity, idempotency nonce, read-back verification, paired mutation ledger, and retry semantics.
- Fail closed: no spreadsheet write when preflight fails or returns rejected rows for those items.
- Do not claim success before backend stage/read-back confirmation.
- Keep changes isolated to the named feature branch and require CI before considering merge/deploy.
