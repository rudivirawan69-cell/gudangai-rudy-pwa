# Manual HOLD and Clean Bulk Transaction Design

Date: 2026-12-24

## Decision

Implement recommendation A: HOLD is an explicit operator action in Input, not an automatic classification performed by the Sync writer.

## Business rules

1. For an outbound item, compare the full requested quantity with the current live stock of the selected entity.
2. If live stock is lower than requested quantity, the **entire original line quantity** moves to HOLD. Do not split it into an available part plus shortage.
3. A HOLD action removes that item from the Input validation cart only after the backend confirms the append-only HOLD record. The item must disappear from the validation list immediately after confirmation.
4. HOLD is stored only in `RIWAYAT HOLD & MUTASI` through the existing append-only `stageHoldFromPreflight` action. It must never create a row in `Barang keluar`, never write qty 0, and never alter the original quantity.
5. Normal transaction notes remain exactly as entered. No HOLD marker is appended to `keterangan`.
6. KIRIM accepts only clean positive-quantity rows. It persists the outbox, navigates to Sinkronisasi, and automatically starts the one-shot background sync without a second operator confirmation.
7. Sync does not run another HOLD classification. It sends clean queued rows through the existing `bulkTransaction` path and waits for exact read-back. The Apps Script bulk writer remains the final race guard: if stock changed after Input validation, it rejects the item before a main-sheet write; the item remains recoverable for manual HOLD.
8. Preserve stable `clientItemId`, transaction ID, nonce, idempotency, queue locking, and ambiguous-write read-back. Never blindly resend a timeout.
9. Bulk writes remain chunked. Keep the conservative default chunk size and only raise it when the backend explicitly advertises a supported maximum; never exceed the backend maximum of 50.
10. Mutasi and HOLD remain separate pages. HOLD shows all active HOLD lanes. Mutasi searches the official paired-code mapping from `Gabungan Data Stock per Divisi` columns H:I, shows live CV/PT stock for both pair legs, and requires the operator to choose CV → PT or PT → CV and a positive quantity.

## Mutasi direction

- CV → PT: CV is the source; write CV `Barang keluar` with `MUTASI KE PT`, and PT `Barang masuk` with `MUTASI DARI CV`.
- PT → CV: PT is the source; write PT `Barang keluar` with `MUTASI KE CV`, and CV `Barang masuk` with `MUTASI DARI PT`.
- Both legs must be executed and verified as one paired mutation. Use the existing atomic paired-mutation backend action and stable pair ID.

## User experience

- Cart rows show current remaining stock and the full requested quantity.
- A shortage row exposes `Pindah ke HOLD`; it is not split and cannot be submitted.
- A row whose live stock cannot be verified is blocked from outbound submission; it remains in the cart until stock can be refreshed.
- After a confirmed HOLD move, the row is removed from the validation cart and appears in the HOLD page.
- KIRIM stages only the remaining clean rows and immediately navigates to Sinkronisasi; sync begins automatically.
- The Mutasi page has product search, paired CV/PT identities, both remaining stock values, direction selection, quantity entry, and a verified execution action.
- The HOLD page is not filtered to independent HOLD only.

## Safety and non-goals

- No partial fulfilment of a shortage line.
- No qty 0 transaction or placeholder row in `Barang keluar`.
- No automatic HOLD classification during spreadsheet writes.
- No change to Gudang Belakang isolation, authentication, Worker authorization, stock schema, or the existing atomic paired-mutation ledger.
- No production spreadsheet write, Apps Script deployment, merge, or production deployment in this implementation branch.
- Preserve Barang Masuk behavior.

## Acceptance criteria

- A request for 35 kg with 25 kg live stock moves all 35 kg to HOLD; 0 kg is sent.
- A clean outbound request with sufficient stock reaches `bulkTransaction` with its original positive qty and unchanged description.
- A race where stock becomes insufficient after validation is rejected before the main-sheet write; no qty 0 row is created.
- A HOLD action that is ambiguous is not retried with a new identity; the same identity is read back before any retry.
- KIRIM sends no item already moved to HOLD and requires no second confirmation.
- Mutasi only uses official H:I pair mapping and confirms both transaction legs.
