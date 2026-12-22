# Cloudflare Account Token Preflight and Manual Production Deploy

Date: 2026-12-22

## Intent
Restore reliable production preflight for the repository's existing Cloudflare Account API Token (cfat_) and prevent an ordinary push to main from deploying production without explicit manual approval.

## Goals
- Verify Account API Tokens using GET /accounts/{account_id}/tokens/verify.
- Keep the existing read-only D1 SELECT permission probe before migrations.
- Fail closed when token verification, token activity, or D1 query access fails.
- Permit production deployment only for workflow_dispatch on main with deploy=true.
- Keep pull-request and push verification jobs non-production.

## Non-goals
- Do not rotate, reveal, or modify GitHub secrets.
- Do not change Worker bindings, D1 schema, migrations, application code, or production data.
- Do not merge to main or deploy production as part of this repair.

## Approaches
1. Replace only the token verification endpoint. Smallest change, but leaves automatic push deployment enabled.
2. Correct Account-token verification and enforce manual-only production deployment in the same isolated CI repair. Chosen because both are directly evidenced deployment-pipeline defects and can be tested without touching runtime application behavior.
3. Replace the Account API Token with a User API Token. Rejected because the existing secret is confirmed cfat_ and Cloudflare explicitly supports account token verification.

## Design
- verifyCloudflareAccess calls the account-scoped token verification endpoint using the already-validated account ID.
- Tests assert the exact endpoint, active status, and that the D1 probe remains read-only.
- Workflow deployment condition accepts only manual dispatch on refs/heads/main when deploy=true. Push and pull_request events run verification only.
- No production deploy, merge, token rotation, or secret mutation occurs in this change.
