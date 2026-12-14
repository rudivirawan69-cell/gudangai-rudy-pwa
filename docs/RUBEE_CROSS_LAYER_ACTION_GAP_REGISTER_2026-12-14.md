# Rubee Cross-Layer Action Gap Register — 2026-12-14

Base main commit: `1b132f02eecedecb22ee8db8babc94096bd121a2`
Audit scope: static source inspection of PWA callers, Worker allowlists/validation, root Code.gs dispatcher, and development action contract. No live action request was made because an authenticated operator session is not available in this execution context.

## Summary

The same action name appearing in the PWA, Worker allowlist, or test fixture does not prove that the active Apps Script deployment implements it. Each action must be traced end-to-end.

| Action | PWA caller | Worker route/validation | Root Code.gs handler | Development contract | Current finding |
|---|---|---|---|---|---|
| `getAgentKnowledge` | Agent initialization requests `mode: context`; skill routing can request manifest/mutasi | Read allowlist and schema branches exist for manifest/context/mutasi | Handler exists but always returns `mode: manifest`; ignores params | Only manifest executable; context/mutasi blocked | Contract mismatch; full context is not implemented |
| `getMutationRecommendations` | Agent requests GET with `entitas: ALL` | Intent and read allowlist exist; Worker expects `recommendations[]` | No matching doPost case/function in root Code.gs | Explicitly non-executable | Advertised action cannot be treated as backend-ready |
| `getPendingAgentDrafts` | Input and Agent request GET | Front read allowlist exists; Worker expects `drafts[]` | No matching doPost case/function in root Code.gs | Explicitly non-executable | Draft retrieval is not backend-verified |
| `stageAgentDraft` | Agent and SyncQueue UI call POST | Front write allowlist; gated by `FRONT_WRITE_USER_IDS` | No matching doPost case/function in root Code.gs | Explicitly denied for agent contract | Operator draft handoff needs a verified owner/service implementation |
| `resolveAgentDraft` | Review/approval flow references action | Front write allowlist; gated by writer allowlist | No matching doPost case/function in root Code.gs | Not included as an executable read action | Approval/rejection persistence is not backend-verified |
| `getStockoutRisk` | Agent skill/action route | Read allowlist and response validation exist | Root Code.gs handler exists | Executable in contract | Source-level support exists; active deployed Apps Script version still unverified |
| `getStatusPO` | PWA and Agent | Read allowlist and period normalization exist | Root Code.gs handler exists | Executable in contract | Source-level support exists; active deployed Apps Script version still unverified |

## Evidence references

- `src/pages/AIAssistantPage.jsx`: requests `getAgentKnowledge({mode:"context"})`, `getMutationRecommendations`, `getPendingAgentDrafts`, and draft staging actions.
- `src/pages/InputPage.jsx`: requests `getPendingAgentDrafts` and expects `drafts[]` with `PENDING_APPROVAL`.
- `src/pages/SyncQueuePage.jsx`: calls `stageAgentDraft`.
- `worker.js`: defines `READ_ONLY_ACTIONS`, `FRONT_READ_ACTIONS`, `FRONT_WRITE_ACTIONS`, forwards front actions to Apps Script, and validates response schemas.
- `Code.gs`: `doPost(e)` has 53 case labels; `getAgentKnowledge(params)` returns only sheet manifest metadata.
- `dev/agent-ecosystem/rubee-actions.v1.mjs`: marks `getMutationRecommendations` and `getPendingAgentDrafts` non-executable, and permits `getAgentKnowledge` only in manifest mode.

## Required correction sequence

### Gap A — Agent context
1. Define the exact response contract for `mode: context`: architecture, stockSummary with Aman/Waspada/Kritis counts, topKritis, movement7Days, and poStatus.
2. Verify each field can be derived from existing read-only functions and real sheets.
3. Implement a read-only Apps Script handler or a Worker-side composition from verified existing read actions. Do not add hidden write behavior.
4. Add tests that compare the actual handler response against the exact Worker schema.
5. Keep `manifest` separate from `context`; do not silently return manifest for context requests.

### Gap B — Mutation recommendations
1. Specify deterministic rules for CV/PT surplus and shortage, exact SKU/entity matching, unit consistency, and minimum safety stock.
2. Reuse existing verified read functions; no write actions.
3. Return `recommendations[]` with sourceReadAt, SKU/entity, available balance, threshold, proposed quantity, and explanation.
4. Compare pending/partial PO and avoid duplicate recommendations.
5. Test positive, negative, zero, missing, and conflicting stock cases.
6. Do not call stageAgentDraft automatically.

### Gap C — Draft retrieval and approval
1. Determine the canonical persistence owner for draft records (Worker storage, Supabase table, or another approved store).
2. Verify the current stage/resolve request implementation and idempotency behavior.
3. Define owner/operator authorization and audit metadata.
4. Implement `getPendingAgentDrafts`, `stageAgentDraft`, and `resolveAgentDraft` as one consistent contract.
5. Keep approval human-controlled; approval must not silently send warehouse transactions.
6. Add retry, duplicate, stale draft, unauthorized user, and read-back tests.

## Safety requirements

- No draft API may become a direct transaction-write bypass.
- No agent action may write stock cells, PO rows, formulas, or transaction records.
- Keep operator approval and existing SyncQueue semantics.
- Do not add these actions to an agent's executable contract until the backend and end-to-end tests pass.
- Preserve Supabase Auth, current transaction idempotency, and the canonical Worker domain.

## Status

- `getAgentKnowledge manifest`: SOURCE VERIFIED.
- `getAgentKnowledge context/mutasi`: NOT IMPLEMENTED IN ROOT SOURCE; CONTRACT BLOCKED.
- `getMutationRecommendations`: HANDLER NOT FOUND IN ROOT SOURCE; CONTRACT BLOCKED.
- `getPendingAgentDrafts`: HANDLER NOT FOUND IN ROOT SOURCE; CONTRACT BLOCKED.
- `stageAgentDraft/resolveAgentDraft`: WORKER FRONT WRITE ROUTE EXISTS; ROOT CODE.GS HANDLER NOT FOUND; BLOCKED PENDING PERSISTENCE-OWNER AUDIT.
- Production Apps Script deployment equivalence: UNVERIFIED.
- Live end-to-end authenticated action results: NOT TESTED.

## Follow-up execution — 2026-12-15

The evidence-reference section above records the pre-fix repository state from the audit date. The 2026-12-15 branch removes the corresponding PWA calls and Worker execution paths; see the fail-closed table below for the updated status.

The original cross-layer gaps remain unimplemented in root Apps Script; this branch does not fabricate handlers or persistence. It closes the runtime exposure instead:

| Capability | Verified backend | Branch behavior | Current state |
|---|---|---|---|
| `getAgentKnowledge manifest` | Root `Code.gs` handler exists. | Allowed only in manifest mode. | **SOURCE VERIFIED** |
| `getAgentKnowledge context/mutasi` | No verified handler. | Rejected before Sheets gateway. | **BLOCKED / FAIL-CLOSED** |
| `getMutationRecommendations` | No verified handler. | Removed from executable read registry; operational mutation intent returns 501 before data/model calls. | **BLOCKED / FAIL-CLOSED** |
| `getPendingAgentDrafts` | No verified handler/persistence owner. | Removed from executable Front read registry; explicit 501. | **BLOCKED / FAIL-CLOSED** |
| `stageAgentDraft` / `resolveAgentDraft` | No verified handler/persistence owner. | Removed from executable Front write registry; explicit 501. | **BLOCKED / FAIL-CLOSED** |

The PWA assistant no longer auto-creates mutation drafts or falls back to demo/local stock to stage them. Re-enabling these capabilities requires a separate approved persistence and operator-approval design. No warehouse write behavior is added by this PR.
