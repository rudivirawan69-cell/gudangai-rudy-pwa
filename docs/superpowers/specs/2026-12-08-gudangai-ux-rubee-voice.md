# GudangAI UX and Rubee 69 Voice — Design Specification

## Scope
Four deliverables: stable LoginPage/WarehouseSelector layouts; responsive Dashboard StockComparison cards; smooth document scroll through incremental PO validation lists; Rubee 69 voice integrated into existing Agent chat.

## Explicit exclusions
No edits to WarehouseGate, routing decisions, active-warehouse sessionStorage persistence, Supabase Auth, API routes, Worker source/configuration, or data/transaction schemas.

## Layout system
- Use 100dvh as primary viewport height with 100svh fallback.
- Account for env(safe-area-inset-*).
- Center standby content when it fits; allow normal page scroll when content exceeds short viewports or keyboard reduces available height.
- Test widths 320, 360, 390, 430, 768, 1024, 1280 and 1440; no horizontal overflow.

## Dashboard comparison
- CV and PT cards have equal visual height and balanced columns.
- Grid children use min-width:0 and minmax(0,1fr).
- Long text wraps; numeric values remain tabular; no clipped content.

## Scroll
- Document is the primary vertical scroll owner across front/back operational pages.
- PO validation list remains incrementally rendered in batches of 40; all entries reachable to final item.
- No nested scroll trap, clipping, unnecessary transform/containment, or costly will-change on list.

## Rubee 69 voice
- State machine: idle -> listening -> thinking -> speaking; return to idle after completion/error/stop.
- SpeechRecognition and speechSynthesis use id-ID.
- Transcript is submitted through the same Agent chat pipeline already used by AIAssistantPage.
- Auto-read toggle controls whether assistant replies are spoken; default enabled for this page session.
- Stop/Mute cancels current utterance immediately and turns auto-read off until re-enabled.
- speechSynthesis.cancel() runs synchronously before each new user prompt and during AIAssistantPage cleanup/unmount.
- Microphone denial and unsupported APIs show friendly Indonesian fallback while text chat remains usable.
- Guard stale async callbacks after stop or unmount.
- Three.js 0.185.1 loads through src/three/loadThree.js only on AI page. Head and visor respond to listening/thinking/speaking; reduced motion uses static pose; loader/WebGL failure falls back to accessible SVG.
- Voice controls at least 48x48 CSS px with dark-teal contrast and focus-visible state.

## Mini FAB
- SVG only; no Three.js/WebGL initialization.
- At least 48x48 CSS px, fixed bottom-right above bottom navigation and safe area.
- Opens existing Agent tab in voice-ready mode; no API additions.
- Visible in Gudang Depan and Gudang Belakang operational shells only; absent from LoginPage and WarehouseSelector.

## Acceptance
Unit tests cover dashboard, PO, voice hook, AI page, avatar and FAB. Playwright covers responsive matrix and 500-item PO scroll. npm test, npm run lint, npm run build and both named GitHub Actions workflows must pass.