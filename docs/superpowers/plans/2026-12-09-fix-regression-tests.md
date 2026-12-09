# Regression Test Stabilization Plan

> **For agentic workers:** Use the Superpowers systematic-debugging and test-driven-development workflow. Execute each task on the isolated branch created for this repair.

**Goal:** Restore deterministic, trustworthy CI coverage for the three failures recorded on main commit d9da56d.

**Architecture:** Correct test fixtures and test setup where the failures are caused by stale time assumptions or hidden UI state. Keep production behavior unchanged unless fresh test evidence demonstrates a real runtime defect.

**Tech Stack:** React 19, Vitest, Testing Library, GitHub Actions.

**Spec:** Main-branch CI failure logs for commit d9da56d.

## Global Constraints
- Do not change warehouse transaction, stock, purchasing, Supabase Auth, Worker/API, or Apps Script behavior.
- Preserve Agent Rubee voice/text interaction behavior.
- Do not weaken assertions to hide regressions.
- Require full application tests, lint, build, browser smoke tests, and production health check before production deployment.
- Cloudflare Worker builds must use the root asset base; GitHub Pages retains its separate subpath base.

## Review Focus
- Reminder timestamps must remain future-dated relative to the test clock.
- Quick actions are intentionally hidden while chat history is closed.
- Voice tests must isolate global fetch mocks and prove TTS cancellation after text submission.

---

### Task 1: Stabilize reminder time fixture

**Files:**
- Modify: `src/data/agentReminders.test.js`

**Steps:**
1. Replace the expired hard-coded due date with a timestamp computed sufficiently far in the future.
2. Keep the request-body assertion tied to the same computed timestamp.
3. Run the reminder test and confirm it passes.

### Task 2: Align quick-action test with hidden chat state

**Files:**
- Modify: `src/pages/AIAssistantPage.voice.test.jsx`

**Steps:**
1. Open chat history through the accessible UI control before querying quick actions.
2. Keep the 2x2 grid and four-button assertions unchanged.
3. Run the voice test file and confirm the quick-action test passes.

### Task 3: Isolate voice test globals and verify active-TTS cancellation

**Files:**
- Modify: `src/pages/AIAssistantPage.voice.test.jsx`

**Steps:**
1. Restore stubbed globals after every test.
2. Give the active-TTS test distinct health and Agent API responses in request order.
3. Keep assertions that text submission cancels speech and does not speak the text reply.
4. Run the voice test file and then the complete project test suite.

### Task 4: Verify and integrate

**Steps:**
1. Run complete CI, including lint, build, and browser smoke tests.
2. Review the diff for scope and regression risk.
3. Open a PR to main; do not deploy unless all required checks pass.
