# Plan: Cloudflare Account Token Preflight and Manual Deploy Gate

## Global constraints
- Work only on fix/cloudflare-account-token-preflight-manual-deploy.
- Do not merge to main or deploy production.
- Do not read, print, rotate, or change the Cloudflare token secret.
- Preserve the read-only D1 SELECT probe and all Worker/D1 identities.

## Task 1: Pin Account API Token behavior with tests
Files: scripts/test-preflight.mjs
1. Change the token-verification test fixture to expect /accounts/{accountId}/tokens/verify.
2. Assert the User token endpoint is not called.
3. Keep assertions for active status and read-only D1 SELECT.
4. Update the D1 permission-failure fixture to recognize the account endpoint.
5. Run node --test scripts/test-preflight.mjs; expected RED because implementation still uses the user endpoint.

## Task 2: Correct the preflight endpoint
Files: scripts/preflight.mjs
1. Change only the token verification URL to /accounts/${accountId}/tokens/verify.
2. Preserve active-status validation and D1 probe.
3. Run node --test scripts/test-preflight.mjs; expected GREEN.

## Task 3: Enforce manual-only production deployment
Files: .github/workflows/webpack.yml and scripts/test-preflight.mjs (or a focused workflow policy test).
1. Add a regression assertion that deploy condition excludes push and permits only workflow_dispatch with deploy=true on main.
2. Verify the new assertion fails against the current workflow.
3. Change the deploy job condition to manual dispatch only.
4. Run focused tests and the full repository verification workflow on the draft PR.

## Completion criteria
- Account token endpoint exact path is covered by test.
- User token endpoint is no longer used by preflight.
- D1 probe remains POST with SELECT 1 AS preflight.
- Production deploy condition is manual-only.
- Pull-request CI passes.
- No merge or production deployment is performed.
