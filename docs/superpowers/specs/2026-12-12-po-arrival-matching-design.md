# Status PO Barang Masuk Matching Design

Date: 2026-12-12

## Intent
Restore accurate Status PO arrival recognition for the active weekly PO period. Transactions in the Barang masuk sheet should count when the normalized item name matches a current PO item, even when Keterangan is blank or does not contain a PO identifier.

## Rules
- Ignore only internal transfers whose Keterangan contains: "Dari stock gudang belakang", "Dari CV", or "Dari PT" (case-insensitive and whitespace-normalized). Preserve the existing RETUR exclusion.
- Match exact normalized item names within the current PO's date-to-exclusive-period-end window.
- Determine the transaction entity from the CV-/PT- item code. If the code is unavailable, infer an entity only when the matching PO item has remaining quantity in exactly one entity; when CV/PT remains ambiguous, still count the same-name arrival in a separate unassigned aggregate without inventing an entity split.
- Track CV and PT arrival quantities independently, cap each at its PO quantity, and preserve the combined Status PO response fields.
- Carry CV/PT arrival quantities through PWA normalizers and display the per-entity received/ordered amounts in Status PO and Dashboard views.
- Do not change transaction writes, stock sheets, Supabase, authentication, Worker routes, or backend version constants.

## Approaches
1. Require PO identity in Keterangan: rejected because it excludes ordinary matching inbound transactions and blank descriptions.
2. Count every same-name arrival as a combined quantity: rejected because identical names across CV/PT can be misattributed.
3. Match normalized name in the active PO period, apply only the three transfer exclusions, and allocate by CV/PT item code: selected because it meets the user's rules while keeping entity totals distinct.

## Verification
Add regression tests for blank descriptions, each excluded phrase, non-excluded unrelated descriptions, CV/PT allocation, ambiguous entity fallback, quantity caps, and the existing weekly period boundary.
