# Manual HOLD and Clean Bulk Send Design

Date: 2026-12-24

## Intent
Separate HOLD staging from transaction submission. Operators explicitly move an insufficient-stock outbound line from the Input validation basket to the HOLD page. The normal Sync path sends only clean, positive-quantity transactions through the existing bulkTransaction writer.

## Binding rules
- For Barang Keluar, compare the full requested quantity with live remaining stock for the selected CV/PT entity.
- If requested quantity exceeds available stock, the entire line quantity is HOLD. Never split the line into available and shortage portions.
- The HOLD action is explicit in the Input basket. After the backend confirms an OPEN HOLD event with read-back matched, remove that line from the validation basket and persist the remaining draft.
- HOLD staging uses the existing append-only HOLD event action. It must not write a row to Barang Keluar or any other main transaction sheet.
- HOLD records retain the original requested quantity and remain independent of Mutasi.
- Normal submission contains only clean rows: positive quantity, no HOLD marker in transaction notes, and no locally known stock shortage.
- If live stock is missing, stale/demo, or insufficient, block submission and preserve the cart. Do not send quantity zero.
- At send time, do not run another HOLD classification or HOLD staging pass. Backend bulkTransaction remains the final atomic stock guard. If stock changes after Input validation, it must reject the line without writing a zero-quantity row; retain it for operator attention.
- After a durable outbox handoff, navigate to Sinkronisasi and automatically start one queue send without a second classification/confirmation stage.
- Preserve exact item IDs, request identity, read-back reconciliation, queue durability, paired-mutation isolation, and retry semantics.
- Keep BulkTransaction sequential and bounded. Default client chunk size is 25; never exceed backend maximum 50. Do not parallelize chunks across the Apps Script lock.
- Barang Masuk and Barang Rusak semantics remain unchanged. Existing Mutasi page and paired CV/PT mutation workflow remain separate.

## HOLD stage contract
Call stageHoldFromPreflight with the original item code, selected entity, full requested quantity, date, and original clientItemId. The server must re-check live stock, append only the HOLD event, and return success=true, status=OPEN, readBack.matched=true, and mainSheetWrite=false. If any condition is missing, retain the cart item and show the server error. Reuse the same clientItemId for retry.

## Sync contract
- Input persists only the remaining clean basket to the local outbox with autoSend=true.
- Sync consumes the auto-send marker once, then calls syncPendingQueue directly.
- syncPendingQueue reconciles PENDING_VERIFY first and submits only positive-qty, non-HOLD items through submitItems / bulkTransaction.
- No preflight classification, automatic HOLD stage, classify-only pass, or commit-ready second step in Sync.
- Exact read-back and idempotency remain the only success criteria. Ambiguous writes stay queued and are never blindly resent.

## Non-goals
- No production spreadsheet write, Apps Script deployment, D1/Supabase mutation, merge, or production deploy in this change.
- No change to Gudang Belakang isolation, authentication, writer allowlist, sheet schema, or paired Mutasi transaction design.
- No redesign of the dedicated HOLD/Mutasi pages beyond making newly staged manual HOLD records appear through the existing active HOLD queue.