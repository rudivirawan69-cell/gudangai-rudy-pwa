# Standard Transaction Flow Restoration — Design Spec

## Intent
Restore the normal GudangAI transaction workflow while retaining the professional three-theme UI already present on main. Remove HOLD and Mutasi from the operator-facing navigation and workflows. Preserve all other production capabilities and warehouse isolation.

## Binding transaction rules
- Preserve original PDF quantities and each transaction's stable clientItemId / transaction identity.
- Process each item independently through the existing bulkTransaction writer; a failed item must not cancel valid items in the same batch.
- Preserve sequential bounded chunks and backend per-item validation.
- Classify outcomes per item as confirmed success, confirmed failure, or unknown.
- On timeout/late response/ambiguous outcome, perform read-back using the same transaction identity before any retry.
- Retry only when backend/read-back explicitly confirms writeOccurred:false / confirmedNotWritten; never retry an unknown write.
- Preserve already-applied local markers and reconcile them by read-back before writing.
- Do not route shortages to HOLD, create HOLD records, or stage paired Mutasi transactions in the normal queue.
- Do not alter Code.gs, Worker, Apps Script, Sheets, Supabase schema/data, credentials, bindings, authentication, or deployment configuration in this task.

## UI behavior
- Keep three themes and all existing theme tokens/material recipes: Soft Light / Soft Clay, Deep Ocean, Graphite Titanium.
- Keep dashboard, stock, input, PO, history, Rubee, settings, sync, notification, login, and warehouse selector pages.
- Remove HOLD and Mutasi from main navigation and App routes.
- Remove HOLD/Mutasi action cards, counters, links, page panels and dedicated route affordances from Sync.
- Input and Sync remain a single normal transaction path; do not create alternate write routes.
- Preserve existing history and server-side HOLD/Mutasi records; this is a UI/workflow retirement, not data deletion.

## Safety constraints
- Preserve authentication, routing for all remaining pages, warehouse separation, queue persistence, transaction IDs, read-back verification, partial processing, notifications and success receipts.
- No production writes, merges, deployment, Apps Script changes, or destructive data operations.
- No new runtime dependency. UI/UX Pro Max remains a design-time skill, not a runtime package.

## Acceptance
- Three theme contract and page-level responsive styling remain intact.
- HOLD and Mutasi are absent from operator navigation and normal Input/Sync flows.
- Normal transactions submit valid items independently and retain failures without losing successful items.
- Unknown outcomes are read back before retry; retries use the exact same identity and require confirmed not-written evidence.
- Full unit/contract suite, lint, build, and browser smoke pass before PR can be marked ready.
