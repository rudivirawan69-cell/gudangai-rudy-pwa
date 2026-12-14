# GudangAI Google Sheets — isolated read-only audit

This package is deliberately separate from the PWA runtime, Cloudflare Worker, Apps Script transaction backend, and Supabase. It performs a read-only inventory of December FRONT/BACK workbooks for Issue #348 and follow-on formula audits.

## Safety contract

- The only OAuth scopes are `spreadsheets.readonly` and `drive.metadata.readonly` (Drive file metadata only; no Drive write scope).
- The script calls Sheets `spreadsheets.get` and `spreadsheets.values.get` only.
- There is no `batchUpdate`, `values.update`, Drive copy, Apps Script deployment, or production write path.
- Default operation is `READ_ONLY_DRY_RUN`.
- `--apply`, `--write`, and `--repair` are rejected.
- Formula proposals are intentionally not generated: intended business logic must be established from authoritative workbook semantics and owner-reviewed evidence first.
- Reports can contain operational formulas and workbook metadata. Keep generated JSON reports local and access-controlled; do not commit them.

## 1. Create a Google Service Account

1. In Google Cloud Console, create/select a dedicated project for GudangAI workbook auditing.
2. Enable **Google Sheets API** and **Google Drive API** (metadata read only is used to capture the workbook's modified timestamp).
3. Create a Service Account named for read-only workbook audit (not the production Worker).
4. Do not create/download a key until the account is approved under the organization's credential policy. Prefer workload identity federation where available; if a JSON key is required, store it outside the repository with filesystem permissions restricted to the operator.
5. Share only the authoritative December FRONT and BACK workbooks with the service-account email as **Viewer**. Do not use public link sharing and do not grant Editor for this read-only phase.
6. Never paste the JSON key into chat, GitHub issues, PRs, source files, Cloudflare variables, or logs.

A service account is not automatically allowed to read a spreadsheet merely because the Sheets API is enabled. The workbook owner must explicitly share each authorized workbook with the service-account email.

## 2. Install locally

Run from this directory:

```sh
npm install
```

This package is isolated from the production Worker dependency graph. Generate and commit its own package-lock.json after installation and review in the approved engineering environment. Do not run install commands in the production Worker deployment pipeline.

## 3. Configure the local environment

Use the exact December IDs from `docs/SPREADSHEET_TARGETS_DECEMBER_2026.md`. IDs are identifiers, not credentials.

```sh
export GOOGLE_APPLICATION_CREDENTIALS="/secure/path/gudangai-sheets-audit.json"
export GUDANGAI_FRONT_SPREADSHEET_ID="1uMxklhGiDSKGiD07N3PQ9B391CK6on1t8HhAGFGZlmI"
export GUDANGAI_BACK_SPREADSHEET_ID="1aBsJsn88R7CtWxrJ5n85RmrDWCYJybslo8ZYW649reM"
```

Do not place the JSON file in this repository. The credential must belong to a dedicated read-only service account shared as Viewer only.

## 4. Run tests and read-only audit

```sh
npm test
npm run audit -- --output /secure/output/issue-348-read-only-audit.json
```

The audit captures workbook ID/title, Drive modified timestamp, tab names and sheet IDs, grid dimensions, last non-empty row observed within A:ZZ and rows 1–20000, formula count and exact formula cells, and protected-range metadata.

Important limitation: the reported last non-empty row is bounded by the audit scan window (A:ZZ, rows 1–20000). If a workbook has content outside that window, extend the scan deliberately and document it. Grid row count is not the same as last populated row.

## 5. Issue #348 analysis gate

After authorized reports are available:

1. Verify each returned spreadsheet ID/title against the December FRONT/BACK source-of-truth document.
2. Confirm all expected tabs, actual tab names, protected ranges, and current formula inventory.
3. Trace every `#REF!` in FRONT `Dashboard Live!A82:F85` to its upstream reference and deleted-PO-row history. Do not reconstruct missing PO data from guesses.
4. Compare SUMIFS/SUMIF range bounds with source-tab last populated rows and growth patterns.
5. Compare Stock PT formula semantics against Stock CV and Stock Bahan Baku, including blank rows and non-negative behavior.
6. Build an owner-reviewable per-cell formula map: old formula, intended logic, proposed formula, source columns, row coverage, dependencies, test cases, and rollback formula.
7. Test proposed logic against synthetic fixtures (rows beyond prior cutoffs, blank rows, duplicate codes, and negative outcomes) before seeking write approval.

## 6. Future write phase is a separate project gate

No production write functionality is included here. A future apply utility must be a separate reviewed change, use an explicit per-cell/range allowlist, require a timestamped Drive backup, generate a before/after manifest, obtain explicit approval, perform bounded writes, then read back and verify every changed formula and calculated value. Credentials and scopes must be separately reviewed. Do not expand this read-only credential's OAuth scope.

## Non-goals

- No edits to stock transactions, PO rows, inventory values, triggers, Script Properties, sharing permissions, Apps Script code/deployments, Cloudflare Worker, Supabase, or PWA UI.
- No automatic merge/deploy to production is required for this operator utility.
