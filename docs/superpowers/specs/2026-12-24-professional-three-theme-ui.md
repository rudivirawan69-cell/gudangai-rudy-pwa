# GudangAI-69 Professional Three-Theme UI — Design Spec

## Outcome
The PWA must look intentionally redesigned on every primary page, not merely recolored. Every theme has a material identity; every page has a clear hierarchy, a purposeful grid, compact copy, and predictable controls.

## Locked theme identities
- **Soft Light / Soft Clay:** warm porcelain and clay surfaces; Soft Clay is dominant, with restrained supporting Neumorphism. Tokens: app #F2EEE9, elevated #F7F3EE, muted #EAE2D9, field #F5F0EA, text #292B2A, muted text #555B57, accent #A86F58, strong accent #86533F. Front warehouse CTA #86533F; Back warehouse CTA #526F5E.
- **Deep Ocean:** midnight navy and ice blue. Layered 3D depth is dominant: distinct page plane, raised content plane, hard lower shadow, controlled luminous top edge. No Soft Clay neumorphic recipe.
- **Graphite Titanium:** near-black graphite, titanium neutral edges, restrained gold accent. Layered 3D depth with visibly firmer metallic contours, crisp border/inset edge and stronger elevation than Deep Ocean.

## Page structure
- Shared frame: 12-column desktop grid, 8-column tablet adaptation, single-column mobile; content width 1440px maximum; consistent 16/20/24px spacing; page heading and actions share one row; no duplicated nested card backgrounds.
- Dashboard: stock comparison and live status are primary; operational details are compact expandable sections; PO summary and details are separate, aligned regions; shortcuts are one consistent action grid.
- Stok: entity, division, status and search controls become one compact filter bar; item list remains dense, readable rows/cards; details use one bottom sheet.
- Input: transaction type/entity selectors are one control rail; search/PDF capture and item cart are distinct work zones; review and mutation dialogs retain their current flow and semantics.
- PO: generator hub, CS/Produksi tabs, recommendations and cart are clearly separated; item rows remain compact and scannable.
- Riwayat: filter controls compact into a responsive toolbar; transactions are ledger rows grouped by date, not stacks of cards.
- Agent/Rubee: Rubee hero is the visual anchor; controls are compact; skills are a horizontal chip rail; conversation is a clear message stream; composer stays anchored.
- Pengaturan: profile summary, theme selector and settings groups are separated; technical details are collapsed/secondary; no long helper copy in the primary viewport.
- Sinkronisasi: queue state summary, verification and item ledger are distinct; actions remain reachable and accessible.
- Notifikasi: unread summary, filters and notifications form a compact inbox, with secondary metadata visually subordinate.
- HOLD/Mutasi: queue and history tabs, filters, active records and action form are cleanly separated; preserve all confirmation and idempotency behavior.
- Login/Warehouse selector: theme-specific stage and card materials are visible before authentication; preserve login and warehouse actions.

## Copy rules
Remove repetitive explanatory/helper paragraphs that restate visible controls. Keep data provenance, safety warnings, errors, confirmations, required labels, accessible names, and information needed to make an operational decision. Do not hide important status or security facts.

## Responsive and accessibility
- Test 360, 390, 430, 768, 1024, and 1440px.
- Minimum 44px touch targets, visible keyboard focus, semantic headings/labels, sufficient contrast, reduced-motion support, safe-area padding.
- Horizontal scrolling only for true data tables; no page-level horizontal overflow.

## Non-goals / safety
Visual-only changes. Do not alter transaction handlers, state machines, API contracts, auth, routing, queue/sync behavior, worker bindings, Apps Script, Sheets, Supabase schema, or Gudang Depan/Belakang isolation. No merge or production deployment without explicit approval.
