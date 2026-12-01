# Target Spreadsheet Desember 2026 — GudangAI Front & Back

## IDs sumber data (authoritative for December)

- **Gudang Depan — COLD STORAGE DESEMBER '26**
  - Spreadsheet ID: `1uMxklhGiDSKGiD07N3PQ9B391CK6on1t8HhAGFGZlmI`
  - URL: https://docs.google.com/spreadsheets/d/1uMxklhGiDSKGiD07N3PQ9B391CK6on1t8HhAGFGZlmI/edit
- **Gudang Belakang — COLSTOR BELAKANG DESEMBER '26**
  - Spreadsheet ID: `1aBsJsn88R7CtWxrJ5n85RmrDWCYJybslo8ZYW649reM`
  - URL: https://docs.google.com/spreadsheets/d/1aBsJsn88R7CtWxrJ5n85RmrDWCYJybslo8ZYW649reM/edit

November IDs must not be used as December transaction sources.

## Worker configuration

The production Wrangler configuration now records these expected IDs in:
- `GUDANGAI_FRONT_SPREADSHEET_ID`
- `GUDANGAI_BACK_SPREADSHEET_ID`

These IDs are non-secret identifiers. Apps Script deployment URLs remain separate:
- Front API: `GUDANGAI_SHEETS_API_URL`
- Back API: `GUDANGAI_BACK_API_URL`

The BACK token and FRONT API secret remain secrets and must not be added to Wrangler vars, source, or client storage.

## Apps Script configuration — FRONT

For the FRONT Apps Script project attached to the December spreadsheet, run `configureColdStorageDecember2026()` from the Apps Script editor. It opens and validates the exact target ID and title, then stores the ID as Script Property `SPREADSHEET_ID` and clears cached spreadsheet handles. This function is included in `Code.gs` in this PR; it is not executed by GitHub.

If using `setupEnvironment()`, run it only from the December FRONT spreadsheet; it stores the active bound spreadsheet ID and installs the project triggers. Verify the returned `spreadsheetId` and `spreadsheetName` before continuing.

## Apps Script configuration — BACK

The BACK Apps Script source/deployment is not managed by this repository's `Code.gs`. In its Apps Script project, set Script Property:
- `SPREADSHEET_ID = 1aBsJsn88R7CtWxrJ5n85RmrDWCYJybslo8ZYW649reM`

Use the BACK project's setup/validation function if available, then call its metadata action with the authorized token and verify that the response identifies the December BACK file. Do not point BACK to the FRONT file.

## Verification status (read-only check performed 2026-12-01)

- FRONT configured Apps Script endpoint returned `UNAUTHORIZED` without its API secret. Its active spreadsheet/period cannot be confirmed through public health.
- BACK endpoint health returned `BACK-2.1.0` and status `up`, but metadata returned `TIDAK_DIIZINKAN` without the BACK token. The actual target ID therefore remains **unverified**.
- Worker deployment secrets and Apps Script Script Properties cannot be inspected or changed through this repository connector. This PR records the expected target IDs and provides the FRONT configuration helper, but requires authorized Apps Script/Cloudflare configuration and read-back verification before declaring December live.
- BACK writes remain disabled until target ID, idempotency, and read-back are confirmed.

## Acceptance checklist

1. FRONT metadata/health authenticated response identifies the December FRONT spreadsheet and period `2026-12`.
2. BACK metadata authenticated response identifies the December BACK spreadsheet and period `2026-12`.
3. PWA FRONT API default equals the production Worker `GUDANGAI_SHEETS_API_URL` endpoint.
4. BACK PWA only calls `/api/back`; token stays in Worker secret.
5. No November source remains in runtime config.
6. A non-production transaction is read back before enabling writes.
