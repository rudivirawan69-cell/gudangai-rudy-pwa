# Beranda Shortcuts and Page Title Icons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Deliver the approved Beranda navigation and theme-aware page-title icon changes without changing operational data behavior.

**Architecture:** Keep the existing React page IDs and AppShell navigation. Route weekly PO status through the existing PO page's current-week hub state. Reuse the active theme accent token for a shared page-title icon.

**Tech Stack:** React 19, Vite, Lucide React, Tailwind CSS, Vitest, Playwright smoke tests, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-05-beranda-shortcuts-page-icons-design.md`

## Global Constraints
- UI and client-side navigation only.
- Preserve the three existing themes, header, route IDs, responsive layout, and warehouse separation.
- Do not modify stock calculations/sources, PO data/period contracts, API, Supabase, Worker, Apps Script, spreadsheet, sync queue, database, auth, or deployment workflow.
- Validate widths 360, 375, 768, and 1024px.

## Review Focus
- Cek Stok must still route to the existing stock page.
- PO Aktif must route to the existing PO page without changing its data writer.
- Status PO Minggu ini must open the current-week view, not the previous-week or confirmation view.
- PO cards must remain pointer- and keyboard-operable when the detail list is expanded.
- Page-title icons must inherit each theme's active accent without hard-coded theme overrides.

---

### Task 1: Beranda navigation and page title icons

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/pages/DashboardPage.jsx`
- Modify: `src/pages/POPage.jsx`
- Modify: `src/pages/AIAssistantPage.jsx`, `InputPage.jsx`, `NotificationsPage.jsx`, `RiwayatPage.jsx`, `SettingsPage.jsx`, `StokPage.jsx`, `SyncQueuePage.jsx`
- Modify: `src/index.css`
- Test: `src/uiux-page-system-2026.test.js`, `scripts/smoke-pwa-pages.mjs`

- [x] Add the three requested Beranda quick actions and two PO shortcuts.
- [x] Route weekly status to the existing PO current-week hub.
- [x] Add the shared theme-aware page-title icon treatment.
- [ ] Verify all five destinations and every existing primary page title in browser smoke tests.
- [ ] Run full CI, lint, unit/regression suite, and production build.
- [ ] Review diff boundaries and confirm no protected operational files changed.
- [ ] Merge and deploy once only after all checks pass and production release authorization is in force.
