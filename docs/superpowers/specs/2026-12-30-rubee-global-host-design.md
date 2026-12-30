# Agent Rubee Global Host — Design

**Status:** Proposed for review; architecture accepted by project owner, implementation awaits this document's approval.
**Date:** 2026-12-30
**Repository:** `rudivirawan69-cell/gudangai-rudy-pwa`

## Intent

Make the existing Rubee assistant available as one persistent floating assistant across every authenticated application surface, including warehouse selection, Gudang Depan, and Gudang Belakang. Preserve the approved Maskot 69 asset and existing Cloudflare Worker, Supabase authentication, D1 conversation history, Agent Knowledge, and Google Sheets read-only data path.

## Goals

- Exactly one floating Rubee host per authenticated application session.
- Keep the login page free of the assistant; show Rubee only after authentication.
- Keep the floating mascot visible while switching between FRONT and BACK warehouse branches.
- Tap opens a conversation panel; holding the mascot will become push-to-talk in the voice phase.
- Close the conversation panel on warehouse/page navigation when it would obstruct work; retain the floating mascot.
- Pass an explicit warehouse context. No operational question may silently default to FRONT while the warehouse is not selected.
- Clear browser-held conversation/snapshot state, pending requests, microphone capture, and speech output on logout or identity change.
- Preserve existing page navigation, transaction behavior, theme styling, and approved mascot artwork.

## Non-goals for this phase

- No Code.gs, spreadsheet, transaction, stock, PO, Hold, or Mutasi changes.
- No Worker runtime/API behavior changes or production Worker deployment.
- No D1 schema migration or remote database writes.
- No new AI provider or runtime migration.
- No voice fallback recorder, freshness protocol, context chips, shift briefing, or observability expansion in Phase 1; these are separately gated follow-on phases.
- No replacement or regeneration of the existing Maskot 69 visual asset.

## Accepted architecture

Mount a single `GlobalRubeeHost` inside the authenticated branch of `WarehouseGate`, above the FRONT/BACK/warehouse-selector branch rendering. It receives the selected warehouse explicitly (`FRONT`, `BACK`, or `null`) and owns the floating trigger and conversation overlay. It must not be mounted separately in `AppShell` or `BackWarehouseApp`.

The existing `RubeeMiniFab` and `AIAssistantPage` are the starting UI assets. Reuse the existing assistant page and its auth/Worker contracts; adapt only the presentation boundary needed for a global overlay. Remove duplicate FAB ownership from the two warehouse branches. Keep the existing AI navigation entry functional by opening the global conversation panel rather than creating a second assistant instance.

When warehouse context is `null`, the mascot may be visible but the panel must not issue operational requests. The UI must ask the user to select a warehouse or clearly disable operational chat until selection. When switching warehouses, close the panel and invalidate any request tied to the previous warehouse before allowing the next warehouse context to be used.

## Session and privacy rules

- Authenticated identity is the boundary for the host lifecycle.
- On logout, auth loss, or user ID change: abort in-flight assistant requests, stop microphone recognition/capture, cancel TTS, close the panel, clear local component state, and clear any Rubee-specific browser cache/snapshot state owned by this feature.
- Do not delete D1 conversation history as part of browser logout.
- Never store access tokens, secrets, raw audio, or credentials in UI state, local storage, logs, or telemetry.
- Do not clear unrelated transaction drafts, pending sync queues, or other application data.

## Visual and interaction rules

- Keep the existing Maskot 69 asset and current design language across Soft Light, Deep Ocean, and Graphite Titanium.
- One mascot instance only; floating position must stay within viewport bounds.
- Phase 1 supports tap-to-open and explicit close. Drag and hold-to-talk are follow-on interaction work, not to be approximated with conflicting handlers.
- The overlay must not cover critical warehouse submit/emergency controls and must remain usable at 360–1440 px widths.
- No `!important`, no broad CSS overrides, and preserve existing IDs/test IDs where they exist.

## Data and runtime boundaries

- Browser reads context from existing React state/API contracts, not DOM scraping.
- Operational answers continue through the existing authenticated Cloudflare Worker and allowlisted read-only data actions.
- Null/unavailable must remain distinct from numeric zero.
- No client-supplied stock or temperature value is trusted as authoritative.
- The Worker remains the runtime; Supabase remains the auth source; Google Sheets remains the operational source; D1 remains conversation/telemetry storage under existing contracts.

## Alternatives considered

1. **One global host in WarehouseGate — selected.** Covers warehouse selector, FRONT, and BACK with one instance and one session lifecycle.
2. Separate FAB/panel per warehouse branch — rejected because it duplicates UI and session/voice state and risks inconsistent behavior.
3. Move Rubee runtime to Vercel or create a second agent runtime — rejected because it adds a new execution path without solving the global UI lifecycle.

## Phased delivery

1. Global host, single-instance behavior, explicit warehouse context, and logout cleanup.
2. Voice interaction: hold-to-talk, quick mute, microphone states, gesture arbitration, and accessible text fallback.
3. Live context freshness: `fetched_at`, `ttl_seconds`, `is_stale`, source timestamp, and null/zero correctness.
4. Observability: request correlation, warehouse ID, source status, Worker latency, and TTS latency; verify D1 schema before any migration.
5. Context-aware chips, verified shift delta briefing, source badges, and optional safe-zone snapping.

Each phase has its own tests and review gate. Production deployment requires a separate explicit approval after CI, security, and regression checks pass.
