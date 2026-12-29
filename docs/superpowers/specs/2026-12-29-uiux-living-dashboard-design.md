# GudangAI-69 — Living Dashboard & HD UI/UX Implementation Plan

Date: 2026-12-29
Repository: rudivirawan69-cell/gudangai-rudy-pwa
Branch: feat/uiux-living-dashboard-warehouse-themes
Production deployment: excluded; merge and deploy require separate approval.

## Outcome
Deliver a crisp, responsive and high-definition warehouse operations PWA with six real interaction effects, six operational UI repairs, and a vivid animated warehouse selector across Soft Light, Deep Ocean and Graphite Titanium.

## Existing architecture to preserve
- React 19 + Vite PWA; ThemeProvider in src/hooks/useTheme.jsx.
- Stable theme IDs: soft_light, deep_ocean, graphite_titanium.
- Warehouse gate: src/warehouse/WarehouseSelector.jsx.
- Three.js warehouse scene: src/warehouse/Warehouse3DScene.jsx; retain fallback, reduced-motion and cleanup.
- Dashboard: src/pages/DashboardPage.jsx; existing live signature and source timestamp remain authoritative.
- App shell: src/App.jsx; do not remount the dashboard needlessly.
- PO: src/pages/POPage.jsx; retain csItems/prodItems state and existing submit contract.
- Agent: src/pages/AIAssistantPage.jsx; retain composerRef, cameraInputRef, fileInputRef, attachment validation and scroll intent.
- Login: src/pages/LoginPage.jsx, src/pages/login/LoginRobot3D.jsx, src/pages/login/login-robot.css.
- Preserve Supabase auth, Worker/API contracts, Apps Script, transaction/PO submission, queue idempotency, official stock source and front/back warehouse isolation.

## Three visual identities
### Soft Light — Soft Clay
Warm porcelain/ivory surfaces, confident emerald-teal and restrained coral accents, tactile soft shadows, strong text contrast. Warehouse Front uses emerald/teal with warm ivory and amber cargo; Warehouse Back uses azure/blue with crisp ice-blue shelving. Avoid washed-out beige-only surfaces.

### Deep Ocean — Layered 3D Depth
Marine navy foundation, layered blue surfaces, luminous aqua and ice-blue accents, readable light text and restrained glow. Warehouse Front uses vivid aqua/teal loading details; Warehouse Back uses cobalt/ice-blue cold-storage details. Avoid flattening everything into one dark panel.

### Graphite Titanium — Titanium with defined contours
Graphite/slate foundation, titanium steel surfaces, warm gold/amber highlights and cool silver-blue secondary accents. Strong card contours and controlled reflections. Warehouse Front is gold/amber industrial; Warehouse Back is titanium/steel-blue. Avoid monochrome black/white.

Shared rules: semantic tokens for text, muted text, surface, border, focus and statuses; normal text contrast >= 4.5:1, large text >= 3:1; clear graph legends; 44–48px touch targets; respect prefers-reduced-motion; crisp geometry and restrained effects.

## Six effects
1. Animated KPI Counter — animate only when the business value changes; never on remount, tab revisit, timestamp-only update or theme change; preserve exact formatted final value.
2. Interactive Sparkline Tooltip — pointer, touch and keyboard inspection with exact value, period and series label; avoid clipping and layout shift.
3. Activity Heatmap — use only verified movement/activity data; include legend and empty/loading/error states; never fabricate missing periods.
4. Filter Chip Transition — animate selected state without remounting the page or clearing data; preserve filter semantics.
5. Status Pulse Dot — represent actual online/checking/syncing/stale/offline/error state with text/icon as well as color; pulse only for active states.
6. Collapsible Sidebar Rail — responsive desktop/tablet collapse and suitable mobile navigation; preserve existing CurvedMenu behavior unless a safe migration is proven.

## Six operational repairs
R1 Dashboard Live: retain last valid snapshot and scroll/visual state; compare normalized business signature and authoritative source timestamp; timestamp-only read changes must not restart KPI or replace data; update only when business data changes; retain and label last successful data on errors.
R2 Login: exactly one Rubee representation visible. Keep SVG while WebGL loads; reveal WebGL only after a verified non-zero rendered frame; cleanly dispose on error/context loss; do not change Supabase auth/session.
R3 Generate PO: restore visible cart from existing csItems/prodItems state; preserve CS/Production separation, edit/remove/qty/copy/save and backend confirmation; fix scroll jumps and measured rerender cost; no second cart store.
R4 Agent: restore bottom composer, text field, camera/file buttons and send control; message list scrolls independently; composer remains sticky and safe-area aware; keep Rubee standby avatar/indicator at the typing area; preserve attachment validation and warehouse context.
R5 Contrast/layout: audit all pages and states in all themes; fix pale text, badges, placeholders, icons, borders and focus; avoid broad selectors that recolor semantic status; remove unintended nested cards without changing information architecture.
R6 Theme consistency: ThemeProvider is the single source of truth; all pages, charts, status, selector, login, PO and Agent use semantic tokens; theme changes do not lose route/form/queue state.

## Warehouse selector mandatory scope
Files: src/warehouse/WarehouseSelector.jsx, src/warehouse/Warehouse3DScene.jsx, src/warehouse/warehouse-selector.css, src/uiux-warehouse-hd-2026.css (new), src/css-theme-imports.css.
- Actual Three.js materials must change with active theme: wall, roof, trim, shelves, operator uniform/vest, cargo, cold-storage glass, floor, sign and lighting.
- Theme changes must dispose old scene and create one scene; never leave duplicate canvases or render loops.
- CTA has high-contrast fill, readable label, focus/pressed states and >=48px height.
- Mobile: stacked cards, no crop or horizontal overflow. Tablet/desktop: two balanced cards when width allows.
- Keep existing WebGL fallback, reduced-motion behavior and onSelect callback.
- DPR cap, pause background/off-screen animation and prevent multiple active render loops.

## File map
Core targets: src/App.jsx; src/pages/DashboardPage.jsx; src/data/api.js (only for verified existing payload normalization); src/hooks/useSheetUpdate.js (only for timestamp semantics); src/pages/POPage.jsx; src/pages/AIAssistantPage.jsx; src/components/RubeeVoiceAvatar.jsx and stylesheet; src/pages/LoginPage.jsx; src/pages/login/LoginRobot3D.jsx; src/pages/login/login-robot.css; src/hooks/useTheme.jsx (only if a provider defect is proven); theme CSS layers and page styles discovered from imports.
New components only when existing code cannot be extended cleanly: AnimatedKpiValue.jsx, InteractiveSparkline.jsx, ActivityHeatmap.jsx, DashboardFilterChips.jsx, StatusPulseDot.jsx, each with a focused test. Add sidebar rail only if current navigation cannot safely support it.

## Implementation order
1. Warehouse palette contract, 3D material mapping and visual baseline.
2. Capture baseline screenshots at 360, 390, 430, 768, 1024 and 1440px.
3. Dashboard snapshot continuity and timestamp/signature tests.
4. KPI, sparkline, heatmap and filter effects.
5. Status semantics and responsive navigation.
6. Login Rubee first-frame lifecycle repair.
7. Generate PO cart and scroll repair.
8. Agent sticky composer/camera/file/standby layout repair.
9. App-wide contrast and three-theme audit.
10. Full build, lint, unit/contract, E2E and visual regression.
11. Code review. Merge and production deployment remain separate approval gates.

## Verification
- Theme switch while selector is open recolors both 3D scenes; one canvas per scene.
- WebGL failure/context loss retains fallback and working warehouse selection.
- Dashboard unchanged signature does not animate/reset; changed business data updates only affected values; errors preserve last valid snapshot.
- PO cart remains visible through generation, tab switching and scroll.
- Agent composer stays accessible with mobile keyboard and camera/file selection.
- Login never shows incomplete WebGL robot over SVG fallback.
- Test all three themes on all requested pages and viewport widths.
- WCAG AA text contrast, keyboard navigation, reduced-motion, no horizontal overflow, clipping or hidden composer.
- No unbounded timers/listeners/RAF loops, duplicate WebGL contexts or unnecessary dashboard remounts.

## Safety
Do not change Supabase auth/session, Worker routes, API contracts, Apps Script transaction logic, stock writes, PO submission, queue idempotency, HOLD accounting, official stock source, service-worker lifecycle or warehouse isolation without a separate evidence-backed change and review.

## Current state
This specification is stored with the implementation branch. The branch currently contains the warehouse-selector theme palette foundation and a regression contract. The remaining effects and page repairs are not complete until corresponding production code and tests are committed and verified.
