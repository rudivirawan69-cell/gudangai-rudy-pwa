# Status PO Arrival Matching Implementation Plan

1. Replace the active `getStatusPO` arrival scan in `Code.gs` with name-based matching bounded by the active PO period.
2. Add pure helpers for the exact Keterangan exclusions, CV/PT entity resolution, and per-entity quantity allocation.
3. Keep the existing response contract and add explicit per-entity arrival and remaining quantities.
4. Preserve and display CV/PT arrival fields in Status PO and Dashboard PWA views.
5. Update `scripts/test-po-period.mjs` to remove the old PO-identity requirement and add regressions for the requested matching and CV/PT rules.
6. Run the PO period tests and the repository's relevant CI checks; review the diff for unrelated changes.
