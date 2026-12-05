# Beranda Shortcuts and Page Title Icons — Design

## Intent
Make the five requested Beranda destinations obvious and functional, and give every existing primary page a consistent theme-aware title icon.

## Goals
- Beranda quick actions are exactly Cek Stok, Input, and Sinkronisasi.
- Status PO exposes PO Aktif and Status PO / Minggu ini, using existing PO routes and views.
- Existing page titles use consistent Lucide icons with the active theme accent across the three existing themes.
- Validate destinations and title icons at responsive widths.

## Non-goals
- No stock calculations, stock sources, PO data contracts, PO periods, or operational write behavior.
- No API, Supabase, Worker, Apps Script, spreadsheet, database, auth, header, or deployment workflow changes.

## Constraints
Preserve existing route IDs, theme IDs, header, warehouse separation, and current application structure. UI changes only.

## Approach
Extend the existing Beranda component and AppShell navigation contract; pass the existing PO hub selection into POPage for the weekly view. Use the shared page-title icon class and existing theme accent tokens rather than introducing a new palette.

## Acceptance
All five destinations open the intended existing screens; title icons are visible on the existing primary pages in all three themes and tested at 360/375/768/1024px. Full CI and production build must pass before merge/deploy.
