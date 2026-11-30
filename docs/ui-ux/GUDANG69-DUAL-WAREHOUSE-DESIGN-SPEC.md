# GUDANG69_PRODIS — Dual Warehouse UI/UX Design Specification

**Status:** Approved direction; design specification prepared for review  
**Date:** 2026-12-01  
**Approach:** A — Shared Design System, Independent Warehouse Experiences  
**Scope:** Gudang Depan and Gudang Belakang

## 1. Product intent

Create one coherent, professional warehouse interface language for both warehouse applications while preserving independent operational contexts. Shared components must not imply shared stock, transactions, queues, timestamps, authentication scope, or spreadsheet sources.

## 2. Non-negotiable boundaries

- Preserve the current Gudang Depan experience and header identity/status behavior. Approved exception: add the active page label and a warehouse-switch action while retaining the existing header structure and Front-specific data/status source.
- Preserve all three existing Gudang Depan themes and their current behavior: `soft_light/light`, `deep_ocean/dark`, and `graphite_titanium/warm_productive`.
- Do not change authentication, API contracts, Cloudflare Worker, Apps Script Code.gs, spreadsheet IDs, sync queue behavior, or deployment workflows in a UI-only implementation.
- Gudang Depan and Gudang Belakang must have isolated data adapters, storage/cache namespaces, theme state, transaction context, sync state, timestamps, and error state.
- Never show Front data in a Back view or fabricate Back data, timestamp, connection status, or completed integration.
- Back UI may show a truthful setup/empty/unavailable state until the BACK API is present and verified in the target branch.
- No merge or deployment without explicit user approval.

## 3. Shared visual language

### Design principles
1. Enterprise warehouse operations: clarity and speed over decoration.
2. Mobile-first layouts; desktop expands density without changing task hierarchy.
3. Flat surfaces and clear spacing; avoid nested cards and decorative ghost-card shadows.
4. Use semantic design tokens rather than raw colors in individual components.
5. Keep labels concise; do not add helper descriptions unless they materially prevent errors.
6. Status must be communicated by text/icon as well as color.

### Tokens
- Spacing: 8px base scale; align padding, gaps, and control rhythm to multiples of 8 where practical.
- Touch targets: minimum 44 × 44 CSS px for primary interactive controls.
- Body text: target 16px; secondary labels must remain comfortably legible and never fall below 12px.
- Contrast: WCAG AA, 4.5:1 for normal text and 3:1 for large text and meaningful UI graphics.
- Motion: brief, purposeful transitions; respect reduced-motion preferences.
- Shape: consistent moderate corner radius; avoid multiple nested border/radius layers.
- Icons: consistent line icon family, semantic use, accessible names for icon-only controls.
- Status: Aman = green, Waspada = amber, Kritis = red; never rely on color alone.

### Existing themes
The existing three Front themes remain authoritative. Shared components must consume semantic tokens so they remain legible in every theme. Do not rename or migrate existing theme identifiers as part of this UI/UX work.

## 4. Navigation and information architecture

Keep existing Front navigation labels and behavior:
- Beranda
- Agent
- Input
- Stok
- Lainnya

Within the existing navigation/settings surfaces, retain the agreed labels:
- Antrean → Sinkronisasi
- Atur → Pengaturan

The Back experience uses the same information architecture where the Back product supports that function. Its header uses a distinct blue Back identity and page-specific title/actions. Hide or clearly mark unavailable functions; do not render fake working controls.

## 5. Screen requirements

### Beranda — Gudang Depan
Preserve the agreed first-screen hierarchy:
1. Total Item and Total Outlet.
2. Three stock-status summaries: Aman, Waspada, Kritis.
3. Analysis.
4. Akses Agent AI.
5. Collapsible Status sistem operasional containing the five existing system status cards.

Keep the existing header unchanged. Do not remove existing operational information outside this hierarchy.

### Beranda — Gudang Belakang
Use the same component language, but read only from the verified Back adapter. Show Back-specific totals and statuses only when the source returns them. Show honest loading, empty, unavailable, stale, and error states. Never use Front fallback data.

### Input
- Masuk, Keluar, and Rusak must have unmistakable selected states.
- PDF, Foto, QR, Suara, and Tempel input methods must also expose selected, disabled, loading, and error states where applicable.
- Keep form labels visible; validation appears beside the relevant field.
- Preserve transaction batching, queue handoff, and submission semantics; visual work must not change them.

### Stok
- Clear search and filter hierarchy.
- Keep entity selection explicit (CV, PT, Bahan Baku where supported).
- Display Stock Akhir / Sisa Stok as the current remaining stock; never substitute Stock Awal.
- Distinguish Aman, Waspada, and Kritis using text and visual status.
- Keep item detail readable on small screens.

### Riwayat
- Present Jenis transaksi, Entitas, and Status pengiriman as independent filter groups/cards.
- Preserve existing history source, pagination, copy, and local/remote merge semantics.
- Clearly distinguish transaction time unavailable from a fabricated time.

### Sinkronisasi
- Distinguish pending, syncing, success, failed, and needs-verification states.
- Never delete or mark an ambiguous transaction successful without source confirmation.
- Front and Back queue counts and actions must remain isolated.

### Agent AI
- Clearly identify the active warehouse context.
- Queries and summaries must use only that warehouse's verified context.
- Do not imply that an unavailable Back knowledge source is connected.

### PO and Settings
- Keep Front purchase-order workflows intact.
- Only show Back PO controls if the Back source and workflow actually support them.
- Share visual patterns, not business logic or stored preferences across warehouse contexts.

## 6. Responsive behavior

Validate at 360px, 375px, 768px, and 1024px.
- No unintended horizontal scrolling.
- Preserve content order and task priority.
- Tables may transform into readable rows/cards when necessary; do not shrink text until illegible.
- Sticky navigation and overlays must not cover focused fields or keyboard controls.
- Support portrait and landscape layouts.

## 7. Accessibility and interaction

- Visible keyboard focus; logical tab order.
- Accessible names for icon-only buttons.
- Use semantic status text and announce meaningful async status changes without stealing focus.
- Inputs have persistent labels and nearby validation.
- Provide loading feedback and prevent accidental repeated submissions.
- Respect reduced motion and text scaling.

## 8. Implementation and quality gates

Before implementation:
- Inspect current components and route ownership.
- Verify which Back integration files exist on the implementation branch.
- Map each screen to its actual data adapter and namespace.

For UI-only implementation:
- Work on a feature branch and submit a PR.
- Do not touch header, auth, API, Worker, Code.gs, spreadsheet IDs, sync semantics, or deploy workflows.
- Add/update focused component and responsive regression tests.
- Run `npm run lint`, `npm test`, and `npm run build`; report actual results.
- Inspect 360, 375, 768, and 1024px layouts.
- Compare all three existing Front themes.
- Confirm no Front/Back namespace or data leakage.

## 9. Explicitly out of scope

- Backend integration or repair of BACK-2.1.0.
- New spreadsheet tabs, formulas, or data model changes.
- Authentication and authorization changes.
- Cloudflare Worker, Apps Script, Supabase, or API changes.
- Deployment, domain, or CI workflow changes.
- Renaming or replacing existing Front themes.
