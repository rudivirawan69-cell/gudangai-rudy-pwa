# GudangAI Standby, Dashboard, Scroll & Rubee Voice Implementation Plan

> **For agentic workers:** Execute task-by-task using the supplied native workflow. Steps use checkbox syntax.

**Goal:** Stabilize Login/WarehouseSelector layouts, repair stock comparison cards and long PO scrolling, and add Rubee 69 voice integrated with the existing Agent conversation.

**Architecture:** Preserve authentication/routing, Worker APIs, Supabase, and transaction data. Add a standalone Web Speech hook; reuse the existing Agent send pipeline and speak only the final assistant reply. Use an SVG Mini FAB and a Three.js avatar loaded through the shared loader.

**Tech Stack:** React 19, Vite 8, Vitest, React Testing Library, Playwright if compatible, Web Speech API, Three.js 0.185.1.

**Spec:** docs/superpowers/specs/2026-12-08-gudangai-ux-rubee-voice.md

## Global Constraints
- Base commit: 0770d679a2c60648cde02648426b7b390669ad3c.
- Branch: feat/ux-voice-scroll-standby-2026-12-08.
- Do not change WarehouseGate, routing, or sessionStorage behavior.
- Do not change API/backend, Supabase Auth, Cloudflare Worker, or data/transaction schemas.
- Voice language is id-ID; states are idle -> listening -> thinking -> speaking.
- Provide stop/mute and auto-read toggle; cancel speech on new user prompt and AIAssistantPage unmount.
- Unsupported voice or denied microphone must show friendly fallback and preserve text chat.
- Mini FAB is SVG-only, at least 48x48dp, front/back operational pages only; never LoginPage/WarehouseSelector.
- Support 320px through 1440px and prefers-reduced-motion.

## Review Focus
- Mobile keyboard reduces available visual viewport and must not hide login controls.
- Long division labels and large quantities must wrap without dashboard overflow.
- PO pagination must expose every item without nested scroll traps.
- SpeechRecognition may callback after unmount; prevent stale state updates.
- Rapid sends, stop, toggle-off and navigation must never leave overlapping utterances.

---

### Task 1: Layout stabilization
Files: modify src/pages/login-page.css and src/warehouse/warehouse-selector.css; add responsive layout tests.
- [ ] Add tests for viewport/safe-area layout and keyboard/short-height behavior where supported.
- [ ] Verify regression tests fail before implementation.
- [ ] Append one authoritative final CSS layer per page: box sizing, 100dvh with 100svh fallback, safe-area padding, centered standby, vertical scrolling only when content exceeds available height, and short-height adjustments.
- [ ] Cover widths 320, 360, 390, 430, 768, 1024, 1280, 1440 and short landscape.
- [ ] Commit fix: stabilize login and warehouse selector layouts.

### Task 2: Dashboard StockComparison
Files: modify src/pages/DashboardPage.jsx, dashboardHelpersA.jsx, dashboardHelpersB.jsx and dashboard CSS; add DashboardPage tests.
- [ ] Add regression tests for long division labels, large formatted quantities, narrow viewports and symmetric CV/PT cards.
- [ ] Verify tests fail before implementation.
- [ ] Use minmax(0,1fr), min-width:0, overflow-wrap:anywhere, tabular numerics and equal-height cards. Ensure helpers do not create unbreakable labels.
- [ ] Run dashboard tests and lint.
- [ ] Commit fix: make dashboard stock comparison responsive.

### Task 3: PO and global scroll
Files: modify src/pages/POPage.jsx, src/index.css, src/po-page-polish.css and front/back shells only as needed; add PO tests and Playwright long-scroll smoke.
- [ ] Test lists over 40 items, repeated load-more actions and reaching the final item.
- [ ] Verify tests fail before implementation.
- [ ] Preserve 40-item batches; ensure each batch adds 40 and final partial batch is complete. Remove unnecessary transform/will-change/containment causing scroll/paint traps. Keep document as the primary vertical scroll owner.
- [ ] Add Playwright smoke with 500 items and assert last item is reachable; cover front and back shells.
- [ ] Commit fix: remove long-list scroll traps.

### Task 4: Rubee voice hook and controls
Files: create src/ai/useVoiceAssistant.js and test; modify src/pages/AIAssistantPage.jsx; add integration tests.
- [ ] Test four states, transcript callback, denied microphone, unsupported browser, auto-read toggle, stop, and cancellation on new prompt/unmount.
- [ ] Verify tests fail before implementation.
- [ ] Implement hook with injectable browser API access; recognition and utterance lang=id-ID. Guard stale callbacks with refs; expose startListening, stopSpeaking, setAutoRead, speakReply and cancelSpeech.
- [ ] Feed transcript to existing Agent submit handler. Speak final assistant response only when auto-read is enabled. Stop/Mute cancels immediately. New prompt calls speechSynthesis.cancel() synchronously before request. Unmount cancels speech and recognition.
- [ ] Preserve text chat on unsupported API or permission denial.
- [ ] Commit feat: add Rubee voice assistant controls.

### Task 5: 3D Rubee avatar and operational Mini FAB
Files: create RubeeVoiceAvatar.jsx/CSS and RubeeMiniFab.jsx/CSS; modify AIAssistantPage.jsx, src/App.jsx, src/warehouse/BackWarehouseApp.jsx and src/main.jsx; add component tests.
- [ ] Test SVG fallback, reduced motion, 48px controls, and FAB absence on LoginPage/WarehouseSelector but presence on both operational shells.
- [ ] Verify tests fail before implementation.
- [ ] Load Three.js only through shared loadThree() and only on AI page; animate head/visor by voice state. Use static reduced-motion pose and accessible SVG fallback on loader/WebGL failure.
- [ ] Mini FAB is inline SVG and does not load Three.js; fixed above bottom nav with safe-area spacing, minimum 48x48px, navigates to existing Agent tab.
- [ ] Commit feat: add Rubee 3D avatar and warehouse mini FAB.

### Task 6: End-to-end verification and PR
- [ ] Run npm test, npm run lint, npm run build.
- [ ] Run Playwright responsive matrix 320–1440px and 500-item PO long-scroll.
- [ ] Audit diff: protected files and behavior unchanged.
- [ ] Code review and address critical/important findings.
- [ ] Open PR to main and verify Verify GudangAI PWA and GudangAI RUDY CI are green.