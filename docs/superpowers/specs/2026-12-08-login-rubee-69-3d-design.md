# Login Rubee 69 3D and Pull-Cord Lamp — Design

## Intent
Replace the static 69 brand tile on the existing Supabase login page with a lightweight, interactive 3D mascot inspired by the supplied reference: a compact silver/white robot, dark visor, cyan eyes, teal highlights, and a glowing 69 helmet badge. Add a ceiling-hung pull-cord lamp whose light cone and scene illumination can be toggled by pulling the cord or tapping its accessible control.

## Goals
- Preserve the current Supabase login, password visibility, reset-password flow, loading/error states, and route transitions without behavioral changes.
- Start every fresh LoginPage mount with the lamp ON. OFF is transient component state only; do not persist it to localStorage, sessionStorage, cookies, or backend.
- Make the mascot feel three-dimensional and alive with idle floating, slight body/head motion, cyan emissive eyes, and user-controlled rotation by pointer/touch drag.
- Make the hanging cord visually clear and usable with both pointer drag and keyboard/tap controls.
- Fit narrow Android viewports and desktop; respect safe areas and prefers-reduced-motion.
- Provide a static CSS/SVG fallback if WebGL or the Three.js CDN is unavailable.

## Non-goals
- No changes to Supabase Auth, useAuth, credentials, session handling, password reset, API, Worker, database, warehouse selector, or other application pages.
- No persistent lamp preference and no remote 3D model dependency.
- Do not add a new runtime dependency unless the existing Three.js loading strategy proves insufficient.

## Approaches considered
1. **Three.js scene built from primitives (selected):** load the pinned Three.js 0.185.1 ESM build from jsDelivr and create the robot from focused geometry/material groups. Gives real depth and interactive rotation without introducing a new package or model asset.
2. Static animated image/CSS: smaller and easier, but cannot deliver true free 3D rotation and is not faithful to the request.
3. External GLB model: potentially closest to the reference, but introduces asset licensing, download, bundle/network, and model optimization dependencies not currently present.

## Interaction and visual decisions
- Palette: near-black navy environment, silver/white shell, deep teal armor panels, cyan eyes and 69 badge.
- Layout: dedicated visual stage above or beside the existing login form, with the form remaining fully readable and the main CTA remaining primary.
- Robot: procedural helmet shell, dark visor, two emissive eyes, 69 badge, ear modules, torso, articulated arms/legs, and restrained floating animation.
- Lamp: ceiling mount and cord above the visual stage; ON by default at every fresh page load. Pulling past a movement threshold toggles once on release; a clearly labeled button provides a single-tap alternative. The scene's spot light, glow, and ambient fill follow the same state.
- Pointer controls: drag on the robot stage rotates the model with bounded pitch and continuous yaw; lamp drag is isolated so it cannot rotate the robot.
- Accessibility: button has a changing accessible label and pressed state; keyboard activation toggles; drag has a tap alternative; focus indicator remains visible.
- Performance: cap renderer pixel ratio, pause rendering when hidden, resize with ResizeObserver where available, cleanup RAF/listeners/renderer resources, and disable continuous motion when reduced motion is requested.

## Constraints
- Preserve current page's email/password fields and every existing handler exactly unless a minimal wrapper is required.
- Reuse the app's React/Vite stack; load a pinned Three.js 0.185.1 ESM module with a runtime fallback if the CDN is unavailable.
- Do not change package.json or package-lock unless implementation evidence requires it.
- Keep the visual module isolated under src/pages/login/.
- Production rollout remains behind the existing PR/CI/deploy workflow; do not push directly to main.
