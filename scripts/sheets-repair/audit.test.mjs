import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbookReport, columnToA1, inspectValues, quoteSheetTitle } from './audit.mjs';

test('columnToA1 converts zero-based columns', () => {
  assert.equal(columnToA1(0), 'A');
  assert.equal(columnToA1(25), 'Z');
  assert.equal(columnToA1(26), 'AA');
  assert.equal(columnToA1(701), 'ZZ');
});

test('quoteSheetTitle safely escapes apostrophes', () => {
  assert.equal(quoteSheetTitle("Gudang Depan's"), "'Gudang Depan''s'");
});

test('inspectValues records last populated row and exact formulas', () => {
  const result = inspectValues([
    ['Kode', 'Stock Akhir'],
    ['A-01', '=MAX(0,I2-(J2+K2))'],
    ['', ''],
    ['A-02', '=I4-(J4+K4)'],
  ]);
  assert.equal(result.lastNonEmptyRow, 4);
  assert.equal(result.formulaCount, 2);
  assert.deepEqual(result.formulas, [
    { cell: 'B2', formula: '=MAX(0,I2-(J2+K2))' },
    { cell: 'B4', formula: '=I4-(J4+K4)' },
  ]);
});

test('buildWorkbookReport labels the run read-only and preserves workbook metadata', () => {
  const report = buildWorkbookReport({
    data: {
      spreadsheetId: 'spreadsheet-id',
      properties: { title: 'December test', locale: 'id_ID', timeZone: 'Asia/Jakarta' },
      sheets: [{
        properties: { sheetId: 7, title: 'Dashboard Live', gridProperties: { rowCount: 100, columnCount: 6 } },
        protectedRanges: [{ protectedRangeId: 3, warningOnly: true }],
      }],
    },
  }, new Map([['Dashboard Live', [['=SUM(A1:A2)']]]]), '2026-12-15T00:00:00.000Z');

  assert.equal(report.mode, 'READ_ONLY_DRY_RUN');
  assert.equal(report.spreadsheet.spreadsheetId, 'spreadsheet-id');
  assert.equal(report.tabs[0].lastNonEmptyRow, 1);
  assert.equal(report.tabs[0].formulaCount, 1);
  assert.equal(report.safety.writesAttempted, false);
  assert.equal(report.safety.productionMutationSupported, false);
});
