import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { google } from 'googleapis';

const READ_ONLY_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
];
const DEFAULT_RANGE_END_ROW = 20000;
const DEFAULT_RANGE_END_COLUMN = 'ZZ';

export function columnToA1(index) {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function quoteSheetTitle(title) {
  return `'${String(title).replaceAll("'", "''")}'`;
}

export function inspectValues(values = []) {
  let lastNonEmptyRow = 0;
  let formulaCount = 0;
  const formulas = [];
  for (let rowIndex = 0; rowIndex < values.length; rowIndex += 1) {
    const row = Array.isArray(values[rowIndex]) ? values[rowIndex] : [];
    let rowHasValue = false;
    for (let columnIndex = 0; columnIndex < row.length; columnIndex += 1) {
      const value = row[columnIndex];
      if (value !== '' && value !== null && value !== undefined) rowHasValue = true;
      if (typeof value === 'string' && value.startsWith('=')) {
        formulaCount += 1;
        formulas.push({
          cell: `${columnToA1(columnIndex)}${rowIndex + 1}`,
          formula: value,
        });
      }
    }
    if (rowHasValue) lastNonEmptyRow = rowIndex + 1;
  }
  return { lastNonEmptyRow, formulaCount, formulas };
}

export function buildWorkbookReport(metadata, valueResults, observedAt = new Date().toISOString()) {
  const spreadsheet = metadata?.data ?? metadata;
  const tabs = (spreadsheet.sheets ?? []).map((sheet) => {
    const properties = sheet.properties ?? {};
    const title = properties.title ?? '';
    const values = valueResults.get(title) ?? [];
    const inspected = inspectValues(values);
    return {
      title,
      sheetId: properties.sheetId ?? null,
      gridRowCount: properties.gridProperties?.rowCount ?? null,
      gridColumnCount: properties.gridProperties?.columnCount ?? null,
      lastNonEmptyRow: inspected.lastNonEmptyRow,
      formulaCount: inspected.formulaCount,
      formulas: inspected.formulas,
      protectedRanges: (sheet.protectedRanges ?? []).map((item) => ({
        protectedRangeId: item.protectedRangeId ?? null,
        description: item.description ?? '',
        warningOnly: item.warningOnly ?? false,
        range: item.range ?? null,
        editors: item.editors ? {
          users: item.editors.users ?? [],
          groups: item.editors.groups ?? [],
          domainUsersCanEdit: item.editors.domainUsersCanEdit ?? false,
        } : null,
      })),
    };
  });
  return {
    schemaVersion: 1,
    mode: 'READ_ONLY_DRY_RUN',
    observedAt,
    driveMetadata: metadata?.driveMetadata ?? null,
    spreadsheet: {
      spreadsheetId: spreadsheet.spreadsheetId ?? null,
      title: spreadsheet.properties?.title ?? null,
      locale: spreadsheet.properties?.locale ?? null,
      timeZone: spreadsheet.properties?.timeZone ?? null,
      sheetsCount: tabs.length,
    },
    tabs,
    safety: {
      credentialScopes: READ_ONLY_SCOPES,
      writesAttempted: false,
      productionMutationSupported: false,
      note: 'This utility contains no Sheets write or Drive copy operation.',
    },
  };
}

function parseArgs(argv) {
  const args = { help: false, output: null, ids: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--output') args.output = argv[++i];
    else if (arg === '--spreadsheet-id') args.ids.push(argv[++i]);
    else if (arg === '--apply' || arg === '--write' || arg === '--repair') {
      throw new Error('Write/apply mode is intentionally not implemented. This package is read-only.');
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (args.output && args.output.startsWith('-')) throw new Error('Invalid --output path.');
  if (args.ids.some((id) => !id || id.startsWith('-'))) throw new Error('Invalid --spreadsheet-id value.');
  return args;
}

function printHelp() {
  process.stdout.write([
    'GudangAI Sheets Repair — read-only audit utility',
    '',
    'Required environment:',
    '  GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/service-account.json',
    '  GUDANGAI_FRONT_SPREADSHEET_ID=<December FRONT spreadsheet ID>',
    '  GUDANGAI_BACK_SPREADSHEET_ID=<December BACK spreadsheet ID>',
    '',
    'Optional:',
    '  --spreadsheet-id <id>  Audit one additional/selected workbook (repeatable)',
    '  --output <file>        Write JSON report (default: OS temp directory)',
    '',
    'Default behavior is read-only. --apply/--write/--repair are deliberately rejected.',
  ].join('\n') + '\n');
}

async function createSheetsClient() {
  const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!keyFile) throw new Error('GOOGLE_APPLICATION_CREDENTIALS is required; no credential file is bundled.');
  const auth = new google.auth.GoogleAuth({ keyFile, scopes: READ_ONLY_SCOPES });
  const authClient = await auth.getClient();
  return {
    sheets: google.sheets({ version: 'v4', auth: authClient }),
    drive: google.drive({ version: 'v3', auth: authClient }),
  };
}

async function auditWorkbook(clients, spreadsheetId) {
  const [metadata, driveFile] = await Promise.all([
    clients.sheets.spreadsheets.get({
    spreadsheetId,
    includeGridData: false,
    fields: 'spreadsheetId,properties(title,locale,timeZone),sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),protectedRanges(protectedRangeId,description,warningOnly,range))',
    }),
    clients.drive.files.get({ fileId: spreadsheetId, fields: 'id,name,mimeType,modifiedTime,webViewLink' }),
  ]);
  metadata.data.driveMetadata = {
    id: driveFile.data.id ?? null,
    name: driveFile.data.name ?? null,
    mimeType: driveFile.data.mimeType ?? null,
    modifiedTime: driveFile.data.modifiedTime ?? null,
    webViewLink: driveFile.data.webViewLink ?? null,
  };
  const valueResults = new Map();
  for (const sheet of metadata.data.sheets ?? []) {
    const title = sheet.properties?.title;
    if (!title) continue;
    const range = `${quoteSheetTitle(title)}!A1:${DEFAULT_RANGE_END_COLUMN}${DEFAULT_RANGE_END_ROW}`;
    const response = await clients.sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
      majorDimension: 'ROWS',
      valueRenderOption: 'FORMULA',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    });
    valueResults.set(title, response.data.values ?? []);
  }
  return buildWorkbookReport(metadata, valueResults);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return printHelp();

  const envIds = [
    process.env.GUDANGAI_FRONT_SPREADSHEET_ID,
    process.env.GUDANGAI_BACK_SPREADSHEET_ID,
  ].filter(Boolean);
  const spreadsheetIds = [...new Set([...envIds, ...args.ids])];
  if (spreadsheetIds.length === 0) {
    throw new Error('Set GUDANGAI_FRONT_SPREADSHEET_ID and/or GUDANGAI_BACK_SPREADSHEET_ID.');
  }

  const clients = await createSheetsClient();
  const reports = [];
  for (const spreadsheetId of spreadsheetIds) {
    reports.push(await auditWorkbook(clients, spreadsheetId));
  }

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    mode: 'READ_ONLY_DRY_RUN',
    workbookReports: reports,
  };
  const outputPath = args.output
    ? path.resolve(args.output)
    : path.join(os.tmpdir(), `gudangai-sheets-audit-${Date.now()}.json`);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  process.stdout.write(`Read-only audit completed: ${reports.length} workbook(s)\nReport: ${outputPath}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`AUDIT BLOCKED: ${error.message}\n`);
    process.exitCode = 1;
  });
}
