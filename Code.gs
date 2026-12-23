/**
 * ============================================================
 * BACKEND GudangAI-69 V6.8.8 — Apps Script Unified Dashboard & Operations
 * ============================================================
 * Spreadsheet Target : COLD STORAGE (auto-detect bulan)
 * Versi : 6.8.8+LOCKED-CHUNK50 (build); BACKEND_VERSION tetap 6.6.6 untuk kompatibilitas PWA
 * Tanggal : 24 September 2026
 *
 * GABUNGAN TERBAIK V6.0 + V6.1 + V6.2:
 *
 * DARI V6.0 (Production Hardened):
 * - writeAuditLogSecure() — log audit transaksi lengkap
 * - verifyRowStillEmptyPath2() — verifikasi baris sebelum tulis
 * - findSafeEmptyRowAdaptively() — cari baris kosong dengan scan + buffer
 * - sendErrorEmailWithCooldown() — email error tanpa spam
 * - maybeArchiveAuditLog() — arsip log otomatis
 * - processEmailQueue() + installQueueTrigger() — akses Claude via email draft
 * - isDuplicateTransaction() — dedup fingerprint stabil
 * - testAddTransaction() — fungsi test
 *
 * DARI V6.1 (Auto-Detect):
 * - SPREADSHEET_ID dinamis (active → PropertiesService → fallback)
 * - validateTransactionDate() — validasi tanggal dalam bulan aktif
 * - getActiveMonth() — auto-detect bulan dari nama spreadsheet
 *
 * DARI V6.2 (New Features):
 * - Proteksi stok kurang dengan Qty penuh, Keterangan, dan clamp Stock Akhir
 * - resolveKodeFromNama() — input by name + fuzzy match + confidence
 * - SPECIAL_NAME_MAP + SIZE_MAP_CS
 * - syncDivisionStock() — 7 tabel divisi (DAPUR1/2, MIE, PACKING, CS, BAHAN BAKU, REKANAN)
 * - logDailySnapshot() — snapshot stok harian jam 23:00
 * - getDashboardData() — endpoint siap PWA
 * - writePORecommendations() — format tabel formal (baris 4 tanggal, data baris 6+)
 * - updateLastUpdateTimestamp() — timestamp untuk Dashboard
 *
 * CATATAN PENTING:
 * - Kolom D & E DILINDUNGI — script TIDAK menulis ke kolom ini
 * - Nama & Satuan diisi otomatis oleh VLOOKUP di sheet
 * - Ringkasan item/status/divisi dibaca dinamis dari label pada "Dashboard Live"; total tidak di-hardcode.
 * - Baseline November 2026 yang diverifikasi pengguna: 193 item (Aman 100, Waspada 17, Kritis 76); angka ini bukan konstanta program.
 * - API stok menggabungkan Stock CV + Stock PT + Stock Bahan Baku; sumber Bahan Baku dibaca dinamis berdasarkan header.
 *
 * TRIGGER (via setupEnvironment):
 * - sendDailyStockReport → setiap hari jam 07:00
 * - weeklyPOAutomation → Senin jam 08:00
 * - logDailySnapshot → setiap hari jam 23:00
 * - processEmailQueue → disabled/fail-closed; tidak menulis transaksi
 * ============================================================
 */






/**
 * SOURCE BASELINE:
 * - Current public repo Code.gs: V6.4.8+SYNC (compatibility contract).
 * - Production safety baseline retained from Code_GudangAI_V6.4.4_PATCHED.gs.
 * This file intentionally merges the two: no working safety path is removed;
 * expensive structure/dashboard rebuilds are taken off automatic triggers.
 */
// ============================================================
// 1. KONFIGURASI GLOBAL
// ============================================================
const SPREADSHEET_ID_FALLBACK = ""; // Fail-closed: target wajib berasal dari bound spreadsheet / Script Properties
const ADMIN_EMAIL = "rudivirawan69@gmail.com";
const TIMEZONE = "GMT+7";
const DATE_FORMAT = "d-MMM-yyyy";
const MAX_QTY = 100000;
const MAX_RETRY = 5;
const WRITE_COLUMNS = 6; // Kolom B s.d. G
const DUP_CACHE_TTL_SEC = 60;
const MASTER_CACHE_TTL_SEC = 1800;
const MAINTENANCE_CACHE_TTL_SEC = 21600;
const IDEMPOTENCY_SCAN_LIMIT = 2000;
const DIRTY_FLAG_KEY = "GUDANGAI_DATA_DIRTY";
const CACHE_MAINTENANCE_KEY = "GUDANGAI_CACHE_MAINTENANCE";
const SCAN_BUFFER_ROWS = 25;
const COOLDOWN_EMAIL_MS = 10 * 60 * 1000; // 10 menit
const AUDIT_LOG_ARCHIVE_THRESHOLD = 5000;
const QUEUE_SUBJECT_TAG = "GUDANGAI_QUEUE";
const CONFIG_SHEET_NAME = "Config";
const HOLD_MUTASI_SHEET_NAME = "RIWAYAT HOLD & MUTASI";
const HOLD_MUTASI_HEADERS = [
  "Event ID", "Timestamp", "Ref ID", "Hold ID Asal",
  "Jenis Event", "Status", "Arah / Pasangan",
  "Qty Target", "Qty Realisasi", "Sisa Qty", "Catatan / Operator"
];
const HOLD_CHUNK_SIZE = 50;
const APP_TITLE = "BACKEND GudangAI-69 V6.8.8 DEPLOY";
const BACKEND_VERSION = "6.6.6+HOLD-SIMPLE+AGENT-KNOWLEDGE"; // JANGAN diubah: PWA memakai string ini sebagai gerbang tulis
const BACKEND_BUILD = "6.8.8+LOCKED-CHUNK50"; // penanda build, dilaporkan di field terpisah "build"
const PO_DATE_ROW = 4;
const PO_HEADER_ROW = 5;
const PO_DATA_START_ROW = 6;
const PO_DATA_START_COL = 2; // B
const PO_DATA_NUM_COLS = 8; // B:I
const PO_LOCK_TIMEOUT_MS = 20000;
const PO_SECTION_CURRENT_ROW = 31;
const PO_DASHBOARD_MAX_VISIBLE_ROWS = 50;
const OPS_TITLE_ROWS = 2;
const OPS_HEADER_ROW = 3;
const OPS_DATA_START_ROW = 4;
const UI_PRIMARY = "#1F4E79";
const UI_PRIMARY_LIGHT = "#D9EAF7";
const UI_ROW_ALT = "#EAF2F8";
const UI_BORDER = "#B7C9D6";
const UI_TEXT = "#17324D";
const SYNC_HEARTBEAT_INTERVAL_SEC = 60;
const CIRCUIT_FAILURE_WINDOW_MS = 2 * 60 * 1000;
const CIRCUIT_FAILURE_THRESHOLD = 5;
const STOCK_VERSION_KEY = "GUDANGAI_STOCK_VERSION";
const MASTER_VERSION_KEY = "GUDANGAI_MASTER_VERSION";
const LAST_UPDATE_ISO_KEY = "LAST_UPDATE_ISO";
const SYNC_METRICS_KEY = "GUDANGAI_SYNC_METRICS";
const IDEMPOTENCY_SHEET_NAME = "Riwayat Transaksi";
const LEGACY_LEDGER_SHEET_NAME = "Idempotency Ledger"; // dinamai ulang otomatis, data lama tetap utuh
const RIWAYAT_JENIS_MAP = { "Barang masuk": "MASUK", "Barang keluar": "KELUAR", "Barang Rusak": "RUSAK", "purchase order": "PO" };
const IDEMPOTENCY_HEADERS = [
 "CreatedAt", "UpdatedAt", "TransactionID", "Nonce", "RequestID", "DeviceID",
 "Operation", "Sheet", "Entitas", "KodeBarang", "Qty", "Tanggal", "Status",
 "Row", "WriteOccurred", "ErrorCode", "Details",
 "Jenis", "Nama Barang", "Satuan", "Keterangan"
];
const MAX_IDENTITY_LENGTH = 160;
const MAX_KETERANGAN_LENGTH = 4500;
const MASTER_SHEETS_READ_ONLY = ["Stock CV", "Stock PT"];


// Mapping bulan Indonesia untuk auto-detect
const BULAN_MAP = {
 "JANUARI": 1, "FEBRUARI": 2, "MARET": 3, "APRIL": 4,
 "MEI": 5, "JUNI": 6, "JULI": 7, "AGUSTUS": 8,
 "SEPTEMBER": 9, "OKTOBER": 10, "NOVEMBER": 11, "DESEMBER": 12
};


// Special mapping nama → kode (wajib untuk nama ambigu)
const SPECIAL_NAME_MAP = {
 "ice cream indolakto": "CV-0030",
 "es cream indolakto": "CV-0030",
 "ice cream vanilla": "CV-0030",
 "es cream vanilla": "CV-0030"
};


// Size map untuk divisi CS (dipakai PO + Data Stok Per Divisi)
const SIZE_MAP_CS = {
 "CV-0001":"500 gram","CV-0002":"500 gram","CV-0003":"115/1kg","CV-0004":"500 gram",
 "CV-0005":"P:10-20cm/D:4-6cm","CV-0007":"2 kg","CV-0008":"500 gram","CV-0009":"1 kg",
 "CV-0028":"500 gram","CV-0030":"8 liter","CV-0032":"500 gram","CV-0033":"500 gram",
 "CV-0061":"parting 20","CV-0062":"8 liter","CV-0084":"500 gram","CV-0090":"420 gram",
 "CV-0091":"500 gram", "CV-0095":"24 pcs","CV-0096":"40 pcs","CV-0098":"1 kg","CV-0099":"1 kg",
 "PT-0001":"500 gram","PT-0002":"500 gram","PT-0005":"115/1kg","PT-0006":"P:10-20cm/D:4-6cm",
 "PT-0007":"500 gram","PT-0008":"2 kg","PT-0009":"500 gram","PT-0029":"8 liter",
 "PT-0035":"500 gram","PT-0037":"1 kg","PT-0044":"500 gram","PT-0051":"500 gram",
 "PT-0053":"480 gram","PT-0056":"24 pcs","PT-0057":"40 pcs", "PT-0058":"1 kg","PT-0059":"1 kg",
 "WK-0012":"500 gram","WK-0020":"500 gram","WK-0023":"500 gram","WK-0031":"parting 20",
 "WK-0032":"8 liter"
};


// Whitelist sheet transaksi
const SHEET_CONFIG = {
 "Barang masuk": { headerRow: 3, kodeColAbsolute: 3, cols: ["Tanggal","Kode Barang","Nama Barang","Satuan","QTY","Keterangan"] },
 "Barang keluar": { headerRow: 3, kodeColAbsolute: 3, cols: ["Tanggal","Kode Barang","Nama Barang","Satuan","QTY","Keterangan"] },
 "Barang Rusak": { headerRow: 3, kodeColAbsolute: 3, cols: ["Tanggal","Kode Barang","Nama Barang","Satuan","Jumlah","Keterangan"] }
};




// ============================================================
// 2. KONEKSI SPREADSHEET — DINAMIS [V6.1]
// ============================================================
let _cachedSS = null;
let _resolvedSpreadsheetId = null;


function getSpreadsheetId() {
 if (_resolvedSpreadsheetId) return _resolvedSpreadsheetId;
 try {
 const active = SpreadsheetApp.getActiveSpreadsheet();
 if (active) { _resolvedSpreadsheetId = active.getId(); return _resolvedSpreadsheetId; }
 } catch (e) {}
 try {
 const stored = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
 if (stored) { _resolvedSpreadsheetId = stored; return _resolvedSpreadsheetId; }
 } catch (e) {}
 _resolvedSpreadsheetId = SPREADSHEET_ID_FALLBACK;
 return _resolvedSpreadsheetId;
}


function getSS() {
 if (!_cachedSS) {
 _cachedSS = SpreadsheetApp.openById(getSpreadsheetId());
 }
 return _cachedSS;
}


function getConfigSheet_() {
 const ss = getSS();
 return ss.getSheetByName(CONFIG_SHEET_NAME) || ss.insertSheet(CONFIG_SHEET_NAME);
}


function readConfig_() {
 const sheet = getConfigSheet_();
 const lastRow = sheet.getLastRow();
 const config = {};
 if (lastRow < 4) return config;
 const rows = sheet.getRange(4, 1, lastRow - 3, 2).getValues();
 rows.forEach(function(row) {
 const key = String(row[0] || "").trim();
 if (key) config[key] = row[1];
 });
 return config;
}


function getConfigReadOnly_() {
 const sheet = getSS().getSheetByName(CONFIG_SHEET_NAME);
 if (!sheet) return { success:false, code:"CONFIG_SHEET_NOT_FOUND", error:"Tab Config tidak ditemukan; endpoint read-only tidak akan membuat tab." };
 const config = {};
 const lastRow = sheet.getLastRow();
 if (lastRow >= 4) {
 sheet.getRange(4, 1, lastRow - 3, 2).getValues().forEach(function(row) {
 const key = String(row[0] || "").trim();
 if (key) config[key] = row[1];
 });
 }
 const inferred = getActiveMonthFromName_();
 const activeMonth = inferred.nama !== "UNKNOWN" ? inferred : parseActivePeriod_(config.PERIODE_AKTIF);
 return { success:true, config:config, activeMonth:activeMonth, title:APP_TITLE, version:BACKEND_VERSION, build:BACKEND_BUILD };
}


function getAgentKnowledge(params) {
 const ss = getSS();
 const sheets = ss.getSheets();
 const result = getAgentKnowledge_(params || {});
 if (!result || result.success !== true) return result;
 return Object.assign({}, result, {sheetCount:sheets.length, sourceReadAt:new Date().toISOString()});
}


function setupConfigSheet() {
 const sheet = getConfigSheet_();
 const existing = readConfig_();
 const inferred = getActiveMonthFromName_();
 const inferredKey = inferred.nama !== "UNKNOWN" ? (inferred.tahun + "-" + String(inferred.bulan).padStart(2, "0")) : "";
 // Jika nama spreadsheet mengenali bulan/tahun, itu menjadi sumber periode aktif.
 // PERIODE_AKTIF lama tidak boleh membawa periode bulan sebelumnya.
 const period = inferredKey || String(existing.PERIODE_AKTIF || "");
 if (!period) throw new Error("PERIODE_AKTIF tidak dapat ditentukan. Pastikan nama spreadsheet memuat bulan + tahun aktif atau setActivePeriod() secara eksplisit.");
 const values = [
 ["PERIODE_AKTIF", period],
 ["TIMEZONE", String(existing.TIMEZONE || "GMT+7")],
 ["SPREADSHEET_ID", getSpreadsheetId()],
 ["APP_TITLE", APP_TITLE],
 ["VERSION", BACKEND_VERSION],
 ["LAST_PERIOD_CHANGE", existing.LAST_PERIOD_CHANGE || new Date()],
 ["PO_WEEK_KEY", String(existing.PO_WEEK_KEY || "")]
 ];


 // Struktur visual standar: 2 baris identitas + 1 baris header data.
 if (sheet.getMaxColumns() < 2) sheet.insertColumnsAfter(sheet.getMaxColumns(), 2 - sheet.getMaxColumns());
 sheet.getRange("A1:B2").breakApart();
 sheet.getRange("A1:B1").merge().setValue(APP_TITLE);
 sheet.getRange("A2:B2").merge().setValue("Konfigurasi sistem • periode aktif • parameter sinkronisasi • update terakhir");
 sheet.getRange("A3:B3").setValues([["KEY", "VALUE"]]);
 sheet.getRange(4, 1, values.length, 2).setValues(values);
 sheet.getRange(4, 2).setNumberFormat("@");
 formatConfigSheet_(sheet);
 return { success: true, sheet: CONFIG_SHEET_NAME, period: period, title: APP_TITLE };
}
function getActiveMonthFromName_() {
 const name = getSS().getName().toUpperCase();
 for (const [bulanStr, bulanNum] of Object.entries(BULAN_MAP)) {
 if (name.includes(bulanStr)) {
 const tahunMatch = name.match(/'(\d{2})\b/) || name.match(/\b(20\d{2})\b/);
 const tahun = tahunMatch ? (tahunMatch[1].length === 2 ? 2000 + parseInt(tahunMatch[1]) : parseInt(tahunMatch[1])) : new Date().getFullYear();
 return { bulan: bulanNum, tahun: tahun, nama: bulanStr };
 }
 }
 const now = new Date();
 return { bulan: now.getMonth() + 1, tahun: now.getFullYear(), nama: "UNKNOWN" };
}


function parseActivePeriod_(period) {
 if (Object.prototype.toString.call(period) === "[object Date]" && !isNaN(period.getTime())) {
 period = Utilities.formatDate(period, "GMT+7", "yyyy-MM");
 }
 const match = String(period || "").trim().match(/^(20\d{2})-(0[1-9]|1[0-2])$/);
 if (!match) return { valid: false, error: "PERIODE_AKTIF harus berformat YYYY-MM, contoh 2026-09." };
 const bulan = Number(match[2]);
 const nama = Object.keys(BULAN_MAP).find(function(key) { return BULAN_MAP[key] === bulan; });
 return { valid: true, bulan: bulan, tahun: Number(match[1]), nama: nama, value: match[1] + "-" + match[2] };
}


function setActivePeriod(period) {
 const parsed = parseActivePeriod_(period);
 if (!parsed.valid) return { success: false, error: parsed.error };
 const sheet = getConfigSheet_();
 if (sheet.getLastRow() < 4) setupConfigSheet();
 const last = sheet.getLastRow();
 const rows = sheet.getRange(4, 1, Math.max(1, last - 3), 2).getValues();
 let periodRow = -1;
 rows.forEach(function(row, index) { if (String(row[0]).trim() === "PERIODE_AKTIF") periodRow = index + 4; });
 if (periodRow < 0) { setupConfigSheet(); periodRow = 4; }
 sheet.getRange(periodRow, 2).setNumberFormat("@").setValue(parsed.value);
 const lastChangeRow = rows.findIndex(function(row) { return String(row[0]).trim() === "LAST_PERIOD_CHANGE"; });
 if (lastChangeRow >= 0) sheet.getRange(lastChangeRow + 4, 2).setValue(new Date());
 clearMasterCache();
 return { success: true, activeMonth: parsed, message: "Periode aktif diperbarui ke " + parsed.value + "." };
}


function setupNewPeriod(period) {
 const changed = setActivePeriod(period);
 if (!changed.success) return changed;
 setupConfigSheet();
 try { formatOperationalSheets_(); } catch (e) {}
 try { syncDivisionStock(); } catch (e2) {}
 try { refreshDashboard(); } catch (e3) {}
 return { success: true, activeMonth: changed.activeMonth, message: "Periode baru siap. Data transaksi lama tidak dihapus; gunakan tanggal/periode untuk pemisahan laporan." };
}


function getActiveMonth() {
 const inferred = getActiveMonthFromName_();
 if (inferred.nama !== "UNKNOWN") return inferred;
 const config = readConfig_();
 const configured = parseActivePeriod_(config.PERIODE_AKTIF);
 if (configured.valid) return { bulan: configured.bulan, tahun: configured.tahun, nama: configured.nama };
 return inferred;
}


function parseTransactionDate_(value) {
 if (value instanceof Date && !isNaN(value.getTime())) {
 return new Date(value.getTime());
 }
 const raw = String(value == null ? "" : value).trim();
 if (!raw) return null;

 // ISO: yyyy-mm-dd atau yyyy-mm-ddTHH:mm:ss...
 let m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
 if (m) {
 const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
 const dt = new Date(y, mo - 1, d);
 return (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) ? dt : null;
 }

 // d-m-yyyy / d/m/yy (format Indonesia: hari di depan)
 m = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/);
 if (m) {
 const d = Number(m[1]), mo = Number(m[2]);
 let y = Number(m[3]);
 if (y < 100) y += 2000;
 const dt = new Date(y, mo - 1, d);
 return (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) ? dt : null;
 }

 // d-MMM-yyyy / d-MMM-yy (termasuk singkatan bulan Indonesia)
 m = raw.toUpperCase().match(/^(\d{1,2})[-/ ]([A-ZÀ-ÿ]{3,9})[-/ ](\d{2}|\d{4})$/);
 if (m) {
 const monthMap = {
 JAN:1, JANUARI:1, FEB:2, FEBRUARI:2, MAR:3, MARET:3, APR:4, APRIL:4,
 MAY:5, MEI:5, JUN:6, JUNI:6, JUL:7, JULI:7, AUG:8, AGU:8, AGUSTUS:8,
 SEP:9, SEPT:9, SEPTEMBER:9, OCT:10, OKT:10, OKTOBER:10,
 NOV:11, NOVEMBER:11, DEC:12, DES:12, DESEMBER:12
 };
 const mo = monthMap[m[2]];
 if (!mo) return null;
 const d = Number(m[1]);
 let y = Number(m[3]);
 if (y < 100) y += 2000;
 const dt = new Date(y, mo - 1, d);
 return (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) ? dt : null;
 }

 const parsed = new Date(raw);
 return isNaN(parsed.getTime()) ? null : parsed;
}


function normalizeTransactionDateKey_(value) {
 const parsed = parseTransactionDate_(value);
 if (!parsed) return String(value == null ? "" : value).trim();
 return Utilities.formatDate(parsed, TIMEZONE, "yyyy-MM-dd");
}


function validateTransactionDate(dateStr) {
 const activeMonth = getActiveMonth();
 const inputDate = parseTransactionDate_(dateStr);
 if (!inputDate) {
 return { valid: false, error: "Format tanggal tidak valid: '" + dateStr + "'. Gunakan d-MMM-yyyy atau yyyy-MM-dd." };
 }
 if (inputDate.getMonth() + 1 !== activeMonth.bulan || inputDate.getFullYear() !== activeMonth.tahun) {
 return { valid: false, error: "Tanggal '" + dateStr + "' tidak sesuai spreadsheet aktif (" + activeMonth.nama + " " + activeMonth.tahun + ")." };
 }
 return { valid: true, normalized: Utilities.formatDate(inputDate, TIMEZONE, "yyyy-MM-dd") };
}


function jsonResponse(obj) {
 return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}




// Attach an Apps Script source-read timestamp only to successful read responses.
// This timestamp is generated after the underlying read action returns; it is
// never synthesized by the Worker/gateway and is never added to write actions.
function withSourceReadAt_(result) {
 if (!result || typeof result !== "object" || Array.isArray(result)) {
 return { success: false, code: "INVALID_READ_RESPONSE", error: "Respons baca tidak valid." };
 }
 if (result.success !== true) return result;
 if (!result.sourceReadAt) result.sourceReadAt = new Date().toISOString();
 return result;
}


// ============================================================
// 3. ENTRY POINT: doPost / doGet
// ============================================================
function doPost(e) {
 const t0 = Date.now();
 try {
 if (!e || !e.postData || !e.postData.contents) {
 return jsonResponse({ success: false, error: "Payload kosong" });
 }
 const parsedBody = JSON.parse(e.postData.contents);
 const body = normalizeIncomingRequest_(parsedBody);
 if (parsedBody && parsedBody.schemaVersion && String(parsedBody.schemaVersion) !== "1.0") {
 return jsonResponse({ success: false, status: "REJECTED", code: "UNSUPPORTED_SCHEMA_VERSION", requestId: body.requestId || null, error: "schemaVersion tidak didukung." });
 }
 const secret = PropertiesService.getScriptProperties().getProperty("API_SECRET");
 if (!secret) {
 return jsonResponse({ success: false, status: "REJECTED", code: "API_SECRET_NOT_CONFIGURED", requestId: body.requestId || null, error: "Backend belum dikonfigurasi. Jalankan setupEnvironment() terlebih dahulu." });
 }
 if (!body.secret || body.secret !== secret) {
 return jsonResponse({ success: false, status: "REJECTED", code: "UNAUTHORIZED", requestId: body.requestId || null, error: "Unauthorized" });
 }
 const action = body.action || "addTransaction";
 switch (action) {
 case "validateTransaction": return jsonResponse(withSourceReadAt_(validateTransactionRequest_(body)));
 case "validateImportedItems": return jsonResponse(withSourceReadAt_(validateImportedItems_(body)));
 case "getRequestStatus": return jsonResponse(withSourceReadAt_(getRequestStatus_(body)));
 case "syncTransaction": return jsonResponse(syncTransaction(body));
 case "syncBatch":
 case "bulkSync": return jsonResponse(bulkTransaction(Object.assign({}, body, { _syncMode: true })));
 case "getTransactionStatus": return jsonResponse(withSourceReadAt_(getTransactionStatus(body)));
 case "bootstrap": return jsonResponse(withSourceReadAt_(getPwaBootstrap(body)));
 case "addTransaction": return jsonResponse(addTransaction(body));
 case "addTransactionBatch": return jsonResponse(bulkTransaction(Object.assign({}, body, { transactions: body.transactions || body.items || body.rows })));
 case "bulkTransaction": return jsonResponse(bulkTransaction(body));
 case "reconcileBatch": return jsonResponse(reconcileBatch_(body));
 case "getStock":
 case "getStockByCode": return jsonResponse(withSourceReadAt_(getStockByCode(body.kode || body.kodeBarang, body.entitas)));
 case "getAllStock":
 case "getStockAll": return jsonResponse(withSourceReadAt_(getAllStock(body.entitas || body.entity || "ALL")));
 case "getLowStock": return jsonResponse(withSourceReadAt_(getLowStock()));
 case "getStockoutRisk": return jsonResponse(withSourceReadAt_(getStockoutRisk(body)));
 case "getLastUpdate": return jsonResponse(withSourceReadAt_({ success: true, timestamp: getLastUpdateTimestamp() }));
 case "getTransactionHistory": return jsonResponse(withSourceReadAt_(getTransactionHistory(body)));
 case "searchByName": return jsonResponse(withSourceReadAt_(searchByName(body.query || body.q || body.nama)));
 case "getDashboard":
 case "getDashboardData": return jsonResponse(withSourceReadAt_(getDashboardData()));
 case "getDashboardLegacy": return jsonResponse(withSourceReadAt_(getDashboard()));
 case "refreshDashboard": return jsonResponse(refreshDashboard(body.force === true || body.force === "true"));
 case "syncDivision":
 case "syncDivisionStock": return jsonResponse(syncDivisionStock());
 case "writePO":
 case "writePORecommendations":
 case "generatePO": return jsonResponse(writePORecommendations());
 case "writePurchaseOrder":
 case "submitPO":
 case "sendPO": return jsonResponse(writePurchaseOrder_(body));
 case "runPOAnalysis":
 case "getPOAnalysis": return jsonResponse(withSourceReadAt_(analyzePORecommendations_()));
 case "logDailySnapshot": return jsonResponse(logDailySnapshot());
 case "clearMasterCache": return jsonResponse(clearMasterCache());
 case "maintenanceCleanup": return jsonResponse(maintenanceCleanup(true));


 case "getAgentKnowledge": return jsonResponse(getAgentKnowledge(body));
 case "getAgentRegistry": return jsonResponse(withSourceReadAt_(getAgentRegistry_(getSS())));
 case "executePairedMutation": return jsonResponse(executePairedMutation_(body));
 case "preflightHoldMutationBatch": return jsonResponse(withSourceReadAt_(preflightHoldMutationBatch_(body)));
 case "stageHoldFromPreflight": return jsonResponse(stageHoldFromPreflight_(body));
 case "completeHoldIndependent": return jsonResponse(completeHoldIndependent_(body));
 case "setupHoldMutationHistorySheet": return jsonResponse(setupHoldMutationHistorySheet_());
 case "releaseHold": return jsonResponse(releaseHold_(body));
 case "cancelHold": return jsonResponse(cancelHold_(body));
 case "getHoldMutationHistory": return jsonResponse(withSourceReadAt_(getHoldMutationHistory_(body)));
 case "getActiveHoldMutationQueue": return jsonResponse(withSourceReadAt_(getActiveHoldMutationQueue_(body)));
 case "getConfig": return jsonResponse(withSourceReadAt_(getConfigReadOnly_()));
 case "diagnoseStockFormulas": return jsonResponse(withSourceReadAt_(diagnoseStockFormulaPatterns_()));
 case "setupConfig": return jsonResponse(setupConfigSheet());
 case "setActivePeriod": return jsonResponse(setActivePeriod(body.period || body.periode || body.activePeriod));
 case "setupNewPeriod": return jsonResponse(setupNewPeriod(body.period || body.periode || body.activePeriod));
 case "status": return jsonResponse(withSourceReadAt_({ success: true, status: "OK", version: BACKEND_VERSION, build: BACKEND_BUILD, requestId: body.requestId, title: APP_TITLE, spreadsheet: getSS().getName(), activeMonth: getActiveMonth(), serverTime: new Date().toISOString() }));
 case "ping": return jsonResponse(withSourceReadAt_(getHealthStatus_(body)));
 case "healthCheck": return jsonResponse(withSourceReadAt_(getHealthStatus_(body)));
 case "getStockDelta": return jsonResponse(withSourceReadAt_(getStockDelta(body)));
 case "getStatusPO": return jsonResponse(withSourceReadAt_(getStatusPO(body)));
 case "recordPOArrival": return jsonResponse(recordPOArrival(body));
 case "getPORequestStatus": return jsonResponse(withSourceReadAt_(getPORequestStatus(body)));
 case "refreshDashboardPO": return jsonResponse(refreshDashboardPOSection_());
 case "getSyncMetrics": return jsonResponse(withSourceReadAt_(getSyncMetrics()));
 case "getMutationRecommendations": return jsonResponse(withSourceReadAt_(getMutationRecommendations_(body)));
 case "stageAgentDraft": return jsonResponse(stageAgentDraft_(body));
 case "getPendingAgentDrafts": return jsonResponse(withSourceReadAt_(getPendingAgentDrafts_()));
 case "resolveAgentDraft": return jsonResponse(resolveAgentDraft_(body));
 default: return jsonResponse({ success: false, error: "Action tidak dikenali: " + action });
 }
 } catch (err) {
 try { sendErrorEmailWithCooldown("doPost", err, { requestId: (typeof body !== "undefined" && body) ? body.requestId : "" }); } catch (notifyErr) {}
 return jsonResponse({ success: false, status: "REJECTED", code: "SERVER_ERROR", requestId: (typeof body !== "undefined" && body) ? body.requestId : null, error: err.message, _meta: { execMs: Date.now() - t0 } });
 }
}


function doGet(e) {
 const params = (e && e.parameter) ? e.parameter : {};
 const action = params.action || "status";
 const secret = PropertiesService.getScriptProperties().getProperty("API_SECRET");
 if (!secret) {
 return jsonResponse({ success: false, status: "REJECTED", code: "API_SECRET_NOT_CONFIGURED", error: "Backend belum dikonfigurasi. Jalankan setupEnvironment() terlebih dahulu." });
 }
 if (!params.secret || params.secret !== secret) {
 return jsonResponse({ success: false, status: "REJECTED", code: "UNAUTHORIZED", error: "Unauthorized" });
 }
 // GET sengaja read-only. Semua write/admin action harus POST agar tidak
 // terpanggil oleh browser prefetch, crawler, atau pembukaan ulang URL.
 const blocked = ["addTransaction", "syncTransaction", "bulkTransaction", "writePO", "writePORecommendations", "writePurchaseOrder", "submitPO", "sendPO",
 "refreshDashboard", "refreshAllData", "syncDivision", "syncDivisionStock", "logDailySnapshot",
 "setupConfig", "setActivePeriod", "setupNewPeriod"];
 if (blocked.indexOf(action) >= 0) {
 return jsonResponse({ success: false, status: "REJECTED", code: "GET_WRITE_BLOCKED", error: "Operasi write/admin harus menggunakan POST terautentikasi." });
 }
 switch (action) {
 case "status":
 case "healthCheck":
 case "ping": return jsonResponse(withSourceReadAt_(getHealthStatus_({ requestId: e.parameter.requestId })));
 case "getConfig": return jsonResponse(withSourceReadAt_(getConfigReadOnly_()));
 case "runPOAnalysis":
 case "getPOAnalysis": return jsonResponse(withSourceReadAt_(analyzePORecommendations_()));
 case "diagnoseStockFormulas": return jsonResponse(withSourceReadAt_(diagnoseStockFormulaPatterns_()));
 case "getStock":
 case "getStockByCode": return jsonResponse(withSourceReadAt_(getStockByCode(e.parameter.kode || e.parameter.kodeBarang, e.parameter.entitas)));
 case "getAllStock":
 case "getStockAll": return jsonResponse(withSourceReadAt_(getAllStock(e.parameter.entitas || e.parameter.entity || "ALL")));
 case "getLowStock": return jsonResponse(withSourceReadAt_(getLowStock()));
 case "getDashboard":
 case "getDashboardData": return jsonResponse(withSourceReadAt_(getDashboardData()));
 case "getDashboardLegacy": return jsonResponse(withSourceReadAt_(getDashboard()));
 case "getTransactionHistory": return jsonResponse(withSourceReadAt_(getTransactionHistory({
 sheet: e.parameter.sheet,
 limit: e.parameter.limit,
 days: e.parameter.days,
 beforeRow: e.parameter.beforeRow
 })));
 case "getTransactionStatus": return jsonResponse(withSourceReadAt_(getTransactionStatus({ transactionId: e.parameter.transactionId, nonce: e.parameter.nonce, sheet: e.parameter.sheet })));
 case "searchByName": return jsonResponse(withSourceReadAt_(searchByName(e.parameter.query || e.parameter.q)));
 case "getLastUpdate": return jsonResponse(withSourceReadAt_({ success: true, timestamp: getLastUpdateTimestamp() }));
 case "maintenanceCleanup": return jsonResponse(maintenanceCleanup(false));
 case "bootstrap": return jsonResponse(withSourceReadAt_(getPwaBootstrap({ entitas: e.parameter.entitas || "ALL" })));
 case "getStockDelta": return jsonResponse(withSourceReadAt_(getStockDelta({ sinceTimestamp: e.parameter.sinceTimestamp, entitas: e.parameter.entitas || "ALL" })));
 case "getStatusPO": return jsonResponse(withSourceReadAt_(getStatusPO()));
 case "getPORequestStatus": return jsonResponse(withSourceReadAt_(getPORequestStatus({ requestId: e.parameter.requestId, transactionId: e.parameter.transactionId })));
 case "getSyncMetrics": return jsonResponse(withSourceReadAt_(getSyncMetrics()));
 case "getAgentKnowledge": return jsonResponse(withSourceReadAt_(getAgentKnowledge_(e.parameter || {})));
 case "getAgentRegistry": return jsonResponse(withSourceReadAt_(getAgentRegistry_(getSS())));
 case "getStockoutRisk": return jsonResponse(withSourceReadAt_(getStockoutRisk(e.parameter || {})));
 case "getMutationRecommendations": return jsonResponse(withSourceReadAt_(getMutationRecommendations_(e.parameter || {})));
 case "getMovement7Days": return jsonResponse(withSourceReadAt_({ success: true, readOnly: true, movement7Days: getMovement7Days_(getSS()) }));
 default: return jsonResponse({ success: false, status: "REJECTED", code: "UNKNOWN_ACTION", error: "Action tidak dikenali: " + action });
 }
}




// ============================================================
// 4. TRANSAKSI UTAMA — MERGED V6.0 safety + V6.1 validation + V6.2 features
// ============================================================
function normalizeIdentity_(value, fieldName, required) {
 const raw = String(value == null ? "" : value).trim();
 if (!raw) {
 if (required) throw new Error(fieldName + " wajib diisi untuk sinkronisasi outbox.");
 return "";
 }
 if (raw.length > MAX_IDENTITY_LENGTH || /[\u0000-\u001F\u007F]/.test(raw) || /[;|]/.test(raw)) {
 throw new Error(fieldName + " tidak valid atau terlalu panjang. Karakter ; dan | tidak diizinkan.");
 }
 return raw;
}


function normalizeIncomingRequest_(input) {
 const source = (input && typeof input === "object") ? input : {};
 const body = Object.assign({}, source);
 const payload = (source.payload && typeof source.payload === "object") ? source.payload : null;
 if (payload) {
 Object.keys(payload).forEach(function(key) {
 if (body[key] === undefined) body[key] = payload[key];
 });
 body.action = source.action || source.operation || payload.action || "addTransaction";
 if (!body.transactionId && source.offlineContext) body.transactionId = source.offlineContext.transactionId;
 if (!body.nonce && source.offlineContext) body.nonce = source.offlineContext.nonce;
 // Envelope offline dengan operation addTransaction tetap masuk gate sync.
 if (body.action === "addTransaction" && source.queueApproved === true && source.offlineContext && source.offlineContext.createdOffline === true) {
 body.action = "syncTransaction";
 }
 if ((body.action === "syncTransaction" || body.action === "addTransaction") && Array.isArray(body.transactions)) {
 body.action = "bulkTransaction";
 body._syncMode = true;
 }
 }
 if (!body.requestId) body.requestId = "REQ-" + Utilities.getUuid();
 if (!body.client || typeof body.client !== "object") body.client = {};
 if (!body.offlineContext || typeof body.offlineContext !== "object") body.offlineContext = {};
 return body;
}


const BULK_MAX_ITEMS = 50;
let _ledgerSheet = null;


// Cari sheet Riwayat Transaksi. Jika masih bernama lama (Idempotency Ledger),
// ganti nama di tempat: baris & riwayat lama TIDAK hilang dan tidak ada sheet baru.
function findRiwayatSheet_() {
 const ss = getSS();
 let sheet = ss.getSheetByName(IDEMPOTENCY_SHEET_NAME);
 if (sheet) return sheet;
 const legacy = ss.getSheetByName(LEGACY_LEDGER_SHEET_NAME);
 if (legacy) { legacy.setName(IDEMPOTENCY_SHEET_NAME); return legacy; }
 return null;
}


function getIdempotencyLedgerSheet_() {
 if (_ledgerSheet) return _ledgerSheet;
 const ss = getSS();
 let sheet = findRiwayatSheet_();
 if (!sheet) sheet = ss.insertSheet(IDEMPOTENCY_SHEET_NAME);
 if (sheet.getMaxColumns() < IDEMPOTENCY_HEADERS.length) {
 sheet.insertColumnsAfter(sheet.getMaxColumns(), IDEMPOTENCY_HEADERS.length - sheet.getMaxColumns());
 }


 // Jalur transaksi harus ringan: hanya memastikan struktur minimum ada.
 // Formatter penuh dijalankan oleh setupEnvironment()/maintenance, bukan setiap write.
 ensureOperationalHeaderLayout_(sheet, IDEMPOTENCY_HEADERS);
 const title = "RIWAYAT TRANSAKSI — GUDANGAI 69";
 const subtitle = "Semua transaksi Masuk • Keluar • Rusak • PO • waktu server • status tulis • anti-double-write";
 const first = String(sheet.getRange(1, 1).getDisplayValue() || "");
 if (first !== title) {
 sheet.getRange(1, 1, 2, IDEMPOTENCY_HEADERS.length).breakApart();
 sheet.getRange(1, 1, 1, IDEMPOTENCY_HEADERS.length).merge().setValue(title);
 sheet.getRange(2, 1, 1, IDEMPOTENCY_HEADERS.length).merge().setValue(subtitle);
 }
 const header = sheet.getRange(OPS_HEADER_ROW, 1, 1, IDEMPOTENCY_HEADERS.length).getValues()[0];
 if (header.join("|") !== IDEMPOTENCY_HEADERS.join("|")) sheet.getRange(OPS_HEADER_ROW, 1, 1, IDEMPOTENCY_HEADERS.length).setValues([IDEMPOTENCY_HEADERS]);
 try { sheet.setFrozenRows(OPS_HEADER_ROW); } catch (e) {}
 _ledgerSheet = sheet;
 return sheet;
}


function buildLedgerIndex_() {
 const idx = { byTx: Object.create(null), byNonce: Object.create(null) };
 const sh = getIdempotencyLedgerSheet_();
 if (!sh || sh.getLastRow() < OPS_DATA_START_ROW) return idx;
 const last = sh.getLastRow();
 const n = Math.min(5000, last - OPS_HEADER_ROW);
 const start = Math.max(OPS_DATA_START_ROW, last - n + 1);
 const rows = sh.getRange(start, 1, last - start + 1, IDEMPOTENCY_HEADERS.length).getValues();
 rows.forEach(function(r, i) {
 const rec = mapIdempotencyRow_(r, start + i);
 const tx = String(rec.transactionId || "").trim();
 const nonce = String(rec.nonce || "").trim();
 if (tx) idx.byTx[tx] = rec;
 if (nonce) idx.byNonce[nonce] = rec;
 });
 return idx;
}


function mapIdempotencyRow_(row, rowNumber) {
 const r = row || [];
 return {
 rowNumber: rowNumber,
 createdAt: r[0] || "", updatedAt: r[1] || "", transactionId: String(r[2] || ""), nonce: String(r[3] || ""),
 requestId: String(r[4] || ""), deviceId: String(r[5] || ""), operation: String(r[6] || ""),
 sheet: String(r[7] || ""), entitas: String(r[8] || ""), kodeBarang: String(r[9] || ""),
 qty: r[10], tanggal: String(r[11] || ""), status: String(r[12] || ""), dataRow: r[13] || "",
 writeOccurred: String(r[14] || ""), errorCode: String(r[15] || ""), details: String(r[16] || ""),
 jenis: String(r[17] || ""), nama: String(r[18] || ""), satuan: String(r[19] || ""), keterangan: String(r[20] || "")
 };
}


function findIdempotencyRecord_(transactionId, nonce) {
 const sheet = findRiwayatSheet_();
 if (!sheet || sheet.getLastRow() < OPS_DATA_START_ROW) return null;
 const lastRow = sheet.getLastRow();
 const rowCount = Math.min(IDEMPOTENCY_SCAN_LIMIT, lastRow - OPS_HEADER_ROW);
 const startRow = Math.max(OPS_DATA_START_ROW, lastRow - rowCount + 1);
 const rows = sheet.getRange(startRow, 1, rowCount, IDEMPOTENCY_HEADERS.length).getValues();
 const tx = String(transactionId || "").trim();
 const no = String(nonce || "").trim();
 for (let i = rows.length - 1; i >= 0; i--) {
 const rec = mapIdempotencyRow_(rows[i], startRow + i);
 if ((tx && rec.transactionId === tx) || (no && rec.nonce === no)) return rec;
 }
 return null;
}


function appendIdempotencyRecord_(record) {
 const sheet = getIdempotencyLedgerSheet_();
 const now = new Date().toISOString();
 const values = [[
 record.createdAt || now, now, record.transactionId || "", record.nonce || "", record.requestId || "", record.deviceId || "",
 record.operation || "syncTransaction", record.sheet || "", record.entitas || "", record.kodeBarang || "", record.qty == null ? "" : record.qty,
 record.tanggal || "", record.status || "IN_PROGRESS", record.dataRow || "", record.writeOccurred == null ? "unknown" : record.writeOccurred,
 record.errorCode || "", redactSensitiveString_(String(record.details || "")).substring(0, 5000),
 record.jenis || RIWAYAT_JENIS_MAP[record.sheet] || "", record.nama || "", record.satuan || "",
 String(record.keterangan || "").substring(0, 1000)
 ]];
 sheet.getRange(sheet.getLastRow() + 1, 1, 1, IDEMPOTENCY_HEADERS.length).setValues(values);
 return mapIdempotencyRow_(values[0], sheet.getLastRow());
}


function updateIdempotencyRecord_(record, patch) {
 if (!record || !record.rowNumber) return null;
 const sheet = findRiwayatSheet_();
 if (!sheet) return null;
 const merged = Object.assign({}, record, patch || {});
 const now = new Date().toISOString();
 const values = [[
 merged.createdAt || now, now, merged.transactionId || "", merged.nonce || "", merged.requestId || "", merged.deviceId || "",
 merged.operation || "syncTransaction", merged.sheet || "", merged.entitas || "", merged.kodeBarang || "", merged.qty == null ? "" : merged.qty,
 merged.tanggal || "", merged.status || "IN_PROGRESS", merged.dataRow || "", merged.writeOccurred == null ? "unknown" : merged.writeOccurred,
 merged.errorCode || "", redactSensitiveString_(String(merged.details || "")).substring(0, 5000),
 merged.jenis || RIWAYAT_JENIS_MAP[merged.sheet] || "", merged.nama || "", merged.satuan || "",
 String(merged.keterangan || "").substring(0, 1000)
 ]];
 sheet.getRange(record.rowNumber, 1, 1, IDEMPOTENCY_HEADERS.length).setValues(values);
 return mapIdempotencyRow_(values[0], record.rowNumber);
}


function appendIdentityMarker_(keterangan, transactionId, nonce) {
 // Hanya kembalikan keterangan user (maksimal panjang). Jangan sisipkan GUDANGAI_TX / NONCE.
 // Read-back dan anti-duplikat mengandalkan Idempotency Ledger, bukan kolom Keterangan.
 const base = String(keterangan || "").trim();
 return base.substring(0, MAX_KETERANGAN_LENGTH);
}


function readBackTransactionByIdentity_(identity, preferredSheet, preloadedRecord) {
 const targetId = String(identity && identity.transactionId || "").trim();
 const targetNonce = String(identity && identity.nonce || "").trim();
 if (!targetId && !targetNonce) return { matched: false, error: "IDENTITY_REQUIRED" };


 // The transaction sheet intentionally contains no technical identity marker.
 // The ledger's preallocated dataRow is therefore the only safe read-back locator.
 const record = preloadedRecord || findIdempotencyRecord_(targetId, targetNonce);
 if (!record || !record.dataRow) {
 return { matched: false, transactionId: targetId || null, nonce: targetNonce || null, error: "LEDGER_ROW_NOT_RESERVED" };
 }


 const sheetName = String(record.sheet || preferredSheet || "").trim();
 if (!sheetName || (preferredSheet && sheetName !== preferredSheet) || !(sheetName in SHEET_CONFIG)) {
 return { matched: false, transactionId: targetId || null, nonce: targetNonce || null, error: "LEDGER_SHEET_MISMATCH" };
 }
 const config = SHEET_CONFIG[sheetName];
 const rowNumber = Number(record.dataRow);
 if (!Number.isInteger(rowNumber) || rowNumber <= config.headerRow) {
 return { matched: false, transactionId: targetId || null, nonce: targetNonce || null, error: "LEDGER_ROW_INVALID" };
 }


 const sheet = getSS().getSheetByName(sheetName);
 if (!sheet || rowNumber > sheet.getMaxRows()) {
 return { matched: false, transactionId: targetId || null, nonce: targetNonce || null, error: "TARGET_ROW_NOT_FOUND" };
 }
 const r = sheet.getRange(rowNumber, 2, 1, 6).getValues()[0];
 const dateMatches = normalizeTransactionDateKey_(r[0]) === normalizeTransactionDateKey_(record.tanggal);
 const codeMatches = String(r[1] || "").trim() === String(record.kodeBarang || "").trim();
 const qtyMatches = Number(r[4]) === Number(record.qty) || (Number(r[4]) === 0 && /HOLD/i.test(String(r[5] || "")));
 if (!dateMatches || !codeMatches || !qtyMatches) {
 return { matched: false, transactionId: targetId || null, nonce: targetNonce || null, row: rowNumber, error: "LEDGER_ROW_PAYLOAD_MISMATCH" };
 }
 return {
 matched: true, sheet: sheetName, row: rowNumber,
 tanggal: normalizeTransactionDateKey_(r[0]), kodeBarang: String(r[1] || "").trim(),
 namaBarang: r[2], satuan: r[3], qty: Number(r[4]) || 0, keterangan: String(r[5] || ""),
 transactionId: record.transactionId || targetId || null, nonce: record.nonce || targetNonce || null
 };
}




function readBackByRecord_(rec) {
 const cfg = SHEET_CONFIG[rec.sheet];
 const row = Number(rec.dataRow);

 // bulkTransaction writes only after every item has a persisted row reservation.
 // Therefore a fresh bulk claim with no dataRow cannot have touched the transaction
 // sheet; it is safe to resume through addTransaction using the same TX/nonce.
 const unreservedBulkClaim = !!rec
   && rec.operation === "bulkTransaction"
   && rec.status !== "APPLIED"
   && !rec.dataRow
   && /^Batch claim\b/.test(String(rec.details || ""));
 if (unreservedBulkClaim) {
   return { matched: false, rowEmpty: true, row: null, unreserved: true };
 }

 if (!cfg || !Number.isInteger(row) || row <= cfg.headerRow) return { matched: false, rowEmpty: false };
 const sh = getSS().getSheetByName(rec.sheet);
 if (!sh || row > sh.getMaxRows()) return { matched: false, rowEmpty: false };
 const r = sh.getRange(row, 2, 1, 6).getValues()[0];
 const empty = [r[0], r[1], r[4], r[5]].every(function(v) { return v === "" || v == null; });
 const matched = normalizeTransactionDateKey_(r[0]) === normalizeTransactionDateKey_(rec.tanggal)
 && String(r[1] || "").trim() === String(rec.kodeBarang || "").trim()
 && (Number(r[4]) === Number(rec.qty) || (Number(r[4]) === 0 && /HOLD/i.test(String(r[5] || ""))));
 return { matched: matched, rowEmpty: empty, row: row };
}


function reconcileBatch_(body) {
 const ids = ((body && body.transactionIds) || []).map(function(x) { return String(x || "").trim(); }).filter(Boolean);
 if (!ids.length) return { success: false, status: "REJECTED", code: "IDS_REQUIRED", error: "transactionIds wajib diisi." };
 if (ids.length > 200) return { success: false, status: "REJECTED", code: "IDS_LIMIT", error: "Maksimal 200 ID." };
 const idx = buildLedgerIndex_();
 const out = ids.map(function(id) {
 const rec = idx.byTx[id] || idx.byNonce[id];
 if (!rec) return { transactionId: id, status: "NOT_FOUND", writeOccurred: false, retryable: true };
 const rb = readBackByRecord_(rec);
 if (rb.matched) {
 if (rec.status !== "APPLIED") updateIdempotencyRecord_(rec, { status: "APPLIED", writeOccurred: true, errorCode: "" });
 return { transactionId: id, status: "APPLIED", row: rb.row, writeOccurred: true, retryable: false };
 }
 return { transactionId: id, status: rec.status || "UNKNOWN", row: rb.row || null, writeOccurred: rb.rowEmpty ? false : "unknown", retryable: !!rb.rowEmpty };
 });
 const count = function(status) { return out.filter(function(x) { return x.status === status; }).length; };
 return {
 success: true, status: "OK", total: out.length,
 applied: count("APPLIED"), notFound: count("NOT_FOUND"),
 retryable: out.filter(function(x) { return x.retryable; }).length,
 items: out, serverTime: new Date().toISOString()
 };
}


function identityPayloadMatches_(record, body) {
 if (!record) return true;
 return String(record.sheet) === String(body.sheet) && String(record.entitas).toUpperCase() === String(body.entitas).toUpperCase() &&
 String(record.kodeBarang) === String(body.kodeBarang) && Number(record.qty) === Number(body.qty) &&
 String(record.tanggal || "") === String(body.tanggal || "");
}


function validateImportedItems_(body) {
 body = body || {};
 const rawEntity = String(body.entitas || body.entity || "ALL").trim().toUpperCase();
 const isMixed = rawEntity === "ALL" || rawEntity === "MIXED" || rawEntity === "";
 if (!isMixed && ["CV", "PT"].indexOf(rawEntity) < 0) {
 return { success: false, status: "REJECTED", code: "ENTITY_REQUIRED", error: "entitas harus CV, PT, atau ALL." };
 }
 const raw = body.items || body.rows || body.data || [];
 if (!Array.isArray(raw) || !raw.length) {
 return { success: false, status: "REJECTED", code: "ITEMS_REQUIRED", error: "items wajib berisi minimal satu item." };
 }
 if (raw.length > 500) {
 return { success: false, status: "REJECTED", code: "ITEMS_LIMIT", error: "Maksimal 500 item per validasi." };
 }


 const mergeDuplicates = body.mergeDuplicates === true;
 const expectedItemCount = body.expectedItemCount != null && body.expectedItemCount !== "" ? Number(body.expectedItemCount) : null;
 const expectedGrandTotal = body.expectedGrandTotal != null && body.expectedGrandTotal !== "" ? Number(body.expectedGrandTotal) : null;


 const out = [], seen = Object.create(null);
 let matched = 0, review = 0, rejected = 0, actualGrandTotal = 0;


 raw.forEach(function(item, idx) {
 const itemEntRaw = String((item && (item.entitas || item.entity)) || (isMixed ? "" : rawEntity)).trim().toUpperCase();
 const kode = String((item && (item.kode || item.kodeBarang)) || "").trim();
 const nama = String((item && (item.nama || item.name || item.nameFromPdf)) || "").trim();
 const qty = Number(item && (item.totalQty != null ? item.totalQty : item.qty));


 if (!nama && !kode) {
 rejected++;
 out.push({ index: idx + 1, status: "REJECTED", code: "NAME_REQUIRED", confidence: 0, error: "Nama barang/kode kosong." });
 return;
 }
 if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_QTY) {
 rejected++;
 out.push({ index: idx + 1, status: "REJECTED", code: "INVALID_QTY", confidence: 0, nama: nama, kode: kode, qty: item && item.qty, error: "Total Qty tidak valid." });
 return;
 }
 actualGrandTotal += qty;


 const candidateEntities = (itemEntRaw === "CV" || itemEntRaw === "PT") ? [itemEntRaw] : ["CV", "PT"];
 let resolved = null, resolvedEntity = "", confidence = 0, matchType = "", ambiguousEntities = [];


 if (kode) {
 for (let eIdx = 0; eIdx < candidateEntities.length; eIdx++) {
 const ent = candidateEntities[eIdx];
 const stock = getStockByCode(kode, ent);
 if (stock && stock.success) {
 resolved = stock; resolvedEntity = ent; confidence = 100; matchType = "CODE_EXACT";
 break;
 }
 }
 }


 if (!resolved && nama) {
 const hits = [];
 candidateEntities.forEach(function(ent) {
 const r = resolveKodeFromNama(nama, ent);
 if (r && r.success) {
 const stock = getStockByCode(r.kode, ent);
 if (stock && stock.success) {
 const conf = Number(String(r.confidence || "0").replace("%", "")) || 0;
 const mType = r.flags && r.flags.indexOf("FUZZY_MATCH") >= 0 ? "FUZZY" : "NAME_EXACT";
 hits.push({ stock: stock, ent: ent, conf: conf, mType: mType });
 }
 }
 });
 if (hits.length === 1) {
 resolved = hits[0].stock; resolvedEntity = hits[0].ent; confidence = hits[0].conf; matchType = hits[0].mType;
 } else if (hits.length > 1) {
 hits.sort(function(a, b) { return b.conf - a.conf; });
 resolved = hits[0].stock; resolvedEntity = hits[0].ent;
 ambiguousEntities = hits.map(function(h) { return h.ent + ":" + h.stock.kode; });
 confidence = Math.min(85, hits[0].conf);
 matchType = "AMBIGUOUS_ENTITY";
 }
 }


 if (!resolved) {
 rejected++;
 out.push({
 index: idx + 1, status: "UNMATCHED", code: "MASTER_NOT_FOUND", confidence: 0,
 nama: nama, kode: kode || null, entitas: itemEntRaw || null, qty: qty,
 error: "Tidak cocok dengan master " + candidateEntities.join("/") + "."
 });
 return;
 }


 const finalKode = String(resolved.kode || kode).trim();
 const duplicateKey = resolvedEntity + "|" + finalKode;
 if (seen[duplicateKey]) {
 if (mergeDuplicates) {
 const prev = seen[duplicateKey];
 prev.qty += qty;
 prev.sourceRows.push(idx + 1);
 prev.mergedCount = prev.sourceRows.length;
 return;
 }
 out.push({
 index: idx + 1, status: "DUPLICATE_MERGE", code: "DUPLICATE_MASTER_ITEM",
 confidence: confidence, entitas: resolvedEntity, kode: finalKode,
 nama: resolved.nama || nama, namaPdf: nama, satuan: resolved.satuan || item.satuan || "",
 qty: qty, error: "Item master sama; gabungkan qty sebelum kirim."
 });
 review++;
 return;
 }


 const status = confidence >= 100 && !ambiguousEntities.length ? "MATCHED" : "REVIEW";
 if (status === "MATCHED") matched++; else review++;
 const entry = {
 index: idx + 1,
 sourceRows: [idx + 1],
 status: status,
 code: ambiguousEntities.length ? "AMBIGUOUS_ENTITY_REVIEW" : (status === "MATCHED" ? "MASTER_MATCH" : "FUZZY_REVIEW"),
 confidence: confidence,
 entitas: resolvedEntity,
 kode: finalKode,
 nama: resolved.nama || nama,
 namaPdf: nama,
 satuan: resolved.satuan || item.satuan || "",
 qty: qty,
 matchType: matchType,
 ambiguousEntities: ambiguousEntities.length ? ambiguousEntities : undefined
 };
 seen[duplicateKey] = entry;
 out.push(entry);
 });


 // Checksum kelengkapan 100% terhadap dokumen sumber (PDF / Rekap Order)
 const countMismatch = expectedItemCount !== null && Number.isFinite(expectedItemCount) && raw.length !== expectedItemCount;
 const totalMismatch = expectedGrandTotal !== null && Number.isFinite(expectedGrandTotal) && Math.abs(actualGrandTotal - expectedGrandTotal) > 1e-4;
 const completenessOk = !countMismatch && !totalMismatch;


 const total = raw.length;
 const pct = total ? Math.round((matched / total) * 100) : 0;
 const allOk = rejected === 0 && review === 0 && completenessOk;


 let finalCode = "VALIDATION_OK";
 if (countMismatch) finalCode = "RECAP_COUNT_MISMATCH";
 else if (totalMismatch) finalCode = "RECAP_TOTAL_MISMATCH";
 else if (rejected > 0) finalCode = "VALIDATION_FAILED";
 else if (review > 0) finalCode = "VALIDATION_REVIEW";


 return {
 success: allOk,
 status: allOk ? "VALIDATED" : (completenessOk ? (rejected ? "REJECTED" : "REVIEW_REQUIRED") : "COMPLETENESS_MISMATCH"),
 code: finalCode,
 entity: rawEntity,
 total: total,
 matched: matched,
 review: review,
 rejected: rejected,
 confidencePct: pct,
 completeness: {
 ok: completenessOk,
 extractedItemCount: total,
 expectedItemCount: expectedItemCount,
 countDiff: expectedItemCount !== null ? total - expectedItemCount : 0,
 extractedGrandTotal: actualGrandTotal,
 expectedGrandTotal: expectedGrandTotal,
 grandTotalDiff: expectedGrandTotal !== null ? actualGrandTotal - expectedGrandTotal : 0
 },
 items: out,
 serverTime: new Date().toISOString(),
 masterVersion: getCurrentSyncVersions_().masterVersion
 };
}


function getRequestStatus_(body) {
 const requestId = String(body && (body.requestId || body.transactionId) || "").trim();
 if (!requestId) return { success: false, status: "REJECTED", code: "IDENTITY_REQUIRED", error: "requestId wajib diisi." };
 const tx = String(body && body.transactionId || "").trim();
 const nonce = String(body && body.nonce || "").trim();
 if (tx || nonce) return getTransactionStatus({ requestId: requestId, transactionId: tx || requestId, nonce: nonce || tx || requestId, sheet: body.sheet });
 const sh = findRiwayatSheet_();
 if (!sh || sh.getLastRow() < OPS_DATA_START_ROW) return { success: false, status: "NOT_FOUND", code: "REQUEST_NOT_FOUND", requestId: requestId, writeOccurred: false };
 const last = sh.getLastRow();
 const start = Math.max(OPS_DATA_START_ROW, last - IDEMPOTENCY_SCAN_LIMIT + 1);
 const rows = sh.getRange(start, 1, last - start + 1, IDEMPOTENCY_HEADERS.length).getValues();
 for (let i = rows.length - 1; i >= 0; i--) {
 const rec = mapIdempotencyRow_(rows[i], start + i);
 if (rec.requestId !== requestId) continue;
 const rb = readBackTransactionByIdentity_({ transactionId: rec.transactionId, nonce: rec.nonce }, rec.sheet);
 if (rb && rb.matched && rec.status !== "APPLIED") updateIdempotencyRecord_(rec, { status: "APPLIED", dataRow: rb.row, writeOccurred: true, errorCode: "" });
 return { success: rb.matched || rec.status === "APPLIED", status: rb.matched ? "APPLIED" : (rec.status || "UNKNOWN"), code: rb.matched ? "READBACK_CONFIRMED" : (rec.errorCode || "REQUEST_FOUND"), requestId: requestId, transactionId: rec.transactionId, nonce: rec.nonce, writeOccurred: rb.matched ? true : rec.writeOccurred, readBack: rb, record: rec };
 }
 return { success: false, status: "NOT_FOUND", code: "REQUEST_NOT_FOUND", requestId: requestId, writeOccurred: false };
}


function getTransactionStatus(body) {
 const transactionId = String(body && (body.transactionId || (body.offlineContext && body.offlineContext.transactionId)) || "").trim();
 const nonce = String(body && (body.nonce || (body.offlineContext && body.offlineContext.nonce)) || "").trim();
 if (!transactionId && !nonce) return { success: false, status: "REJECTED", code: "IDENTITY_REQUIRED", error: "transactionId atau nonce wajib diisi." };

 // Serialize reconciliation with writers. Without the same ScriptLock, a status
 // request could observe the reserved row between ledger claim and sheet write,
 // incorrectly report NOT_WRITTEN, and race the original request.
 const lock = LockService.getScriptLock();
 if (!lock.tryLock(15000)) {
   return {
     success: false, status: "UNKNOWN", code: "READBACK_LOCK_TIMEOUT",
     transactionId: transactionId || null, nonce: nonce || null,
     writeOccurred: "unknown", retryable: false,
     error: "Backend masih memproses transaksi. Item tetap antre; ulangi verifikasi."
   };
 }
 try {
   const rec = findIdempotencyRecord_(transactionId, nonce);
   if (!rec) {
     return {
       success: false, status: "NOT_FOUND", code: "IDENTITY_NOT_FOUND",
       transactionId: transactionId || null, nonce: nonce || null,
       writeOccurred: false, retryable: false,
       readBack: { matched: false, rowEmpty: false, error: "LEDGER_IDENTITY_NOT_FOUND" }
     };
   }

   // When both identity fields are supplied, they must resolve to the same ledger row.
   // A mixed TX/nonce pair must never verify or recover another transaction.
   if ((transactionId && rec.transactionId && rec.transactionId !== transactionId)
       || (nonce && rec.nonce && rec.nonce !== nonce)) {
     return {
       success: false, status: "CONFLICT", code: "IDENTITY_PAIR_MISMATCH",
       transactionId: transactionId || null, nonce: nonce || null,
       writeOccurred: false, retryable: false,
       error: "transactionId dan nonce tidak menunjuk ke satu record ledger yang sama."
     };
   }

   const readBack = readBackByRecord_(rec);
   if (readBack.matched) {
     const updated = rec.status === "APPLIED" ? rec : updateIdempotencyRecord_(rec, {
       status: "APPLIED", dataRow: readBack.row, writeOccurred: true, errorCode: ""
     });
     return {
       success: true, status: "APPLIED", code: "READBACK_CONFIRMED",
       transactionId: transactionId || rec.transactionId,
       nonce: nonce || rec.nonce, writeOccurred: true,
       record: updated, readBack: readBack
     };
   }

   // Only a reserved, verifiably empty destination row is safe to retry.
   // A missing ledger, partial row, payload mismatch, or APPLIED-but-empty row
   // is ambiguous and must never trigger a second write.
   const safeEmptyReservation = readBack.rowEmpty === true
     && rec.status !== "APPLIED"
     && String(rec.writeOccurred || "").toLowerCase() !== "true";
   if (safeEmptyReservation) {
     const updated = updateIdempotencyRecord_(rec, {
       status: "FAILED", writeOccurred: false,
       errorCode: "READBACK_CONFIRMED_NOT_WRITTEN",
       details: "Read-back confirmed reserved destination row is empty; safe retry may reuse the same transactionId and nonce."
     });
     return {
       success: false, status: "NOT_WRITTEN", code: "READBACK_CONFIRMED_NOT_WRITTEN",
       confirmedNotWritten: true,
       transactionId: transactionId || rec.transactionId,
       nonce: nonce || rec.nonce, writeOccurred: false, retryable: true,
       record: updated,
       readBack: { matched: false, rowEmpty: true, row: readBack.row }
     };
   }

   return {
     success: false, status: "UNKNOWN", code: readBack.error || rec.errorCode || "READBACK_AMBIGUOUS",
     transactionId: transactionId || rec.transactionId,
     nonce: nonce || rec.nonce, writeOccurred: rec.writeOccurred,
     retryable: false, record: rec,
     readBack: { matched: false, rowEmpty: readBack.rowEmpty === true, row: readBack.row || null, error: readBack.error || "ROW_NOT_CONFIRMED_EMPTY" }
   };
 } finally {
   lock.releaseLock();
 }
}


/**
 * Membuat representasi snapshot stok yang stabil/deterministik.
 *
 * Prinsip:
 * - Tidak mengubah urutan all.items yang dikirim ke client.
 * - Hanya salinan array yang di-sort untuk kebutuhan hashing.
 * - Urutan ditentukan oleh entitas lalu kode (case-insensitive).
 * - Field hashing dibatasi pada data yang relevan sehingga field sementara
 * atau perubahan urutan internal tidak memicu false full-sync.
 */
function buildStableStockSnapshot_(items) {
 if (!Array.isArray(items)) return "[]";


 const normalized = items.map(function(item) {
 const stockAmanRaw = item && item.stockAman;
 return {
 kode: String(item && item.kode || "").trim(),
 nama: String(item && item.nama || "").trim(),
 satuan: String(item && item.satuan || "").trim(),
 stockAkhir: Number(item && item.stockAkhir) || 0,
 stockAman: stockAmanRaw == null ? null : (Number(stockAmanRaw) || 0),
 divisi: String(item && item.divisi || "").trim(),
 entitas: String(item && item.entitas || "").trim().toUpperCase(),
 stockValue: Number(item && (item.stockValue != null ? item.stockValue : item.nilaiStok)) || 0
 };
 });


 normalized.sort(function(a, b) {
 const ea = a.entitas;
 const eb = b.entitas;
 if (ea < eb) return -1;
 if (ea > eb) return 1;
 const ka = a.kode.toUpperCase();
 const kb = b.kode.toUpperCase();
 if (ka < kb) return -1;
 if (ka > kb) return 1;
 return 0;
 });


 return JSON.stringify(normalized);
}


function getPwaBootstrap(body) {
 const entitas = String(body && body.entitas || "ALL").toUpperCase();
 const all = getAllStock(entitas === "CV" || entitas === "PT" ? entitas : "ALL");
 if (!all.success) return all;


 const capturedAt = new Date().toISOString();


 // PATCH: checksum bootstrap deterministik.
 // Urutan array dari getAllStock() tidak digunakan langsung untuk hashing.
 // Dengan demikian reorder item tanpa perubahan data tidak menghasilkan versi baru.
 const stableItems = buildStableStockSnapshot_(all.items);
 const stableRecords = JSON.parse(stableItems);


 // Master version: identitas master + parameter stok aman/divisi.
 const masterText = JSON.stringify(stableRecords.map(function(i) {
 return [i.kode, i.entitas, i.nama, i.satuan, i.divisi, i.stockAman];
 }));


 // Stock version: hanya nilai stok yang relevan untuk perubahan stok.
 const stockText = JSON.stringify(stableRecords.map(function(i) {
 return [i.kode, i.entitas, i.stockAkhir, i.stockValue];
 }));


 const masterVersion = sha256Short_(masterText);
 const stockVersion = sha256Short_(stockText);
 const checksum = stockVersion;
 const snapshotId = "SNAP-" + Utilities.formatDate(new Date(), TIMEZONE, "yyyyMMdd-HHmmss") + "-" + checksum;


 setSyncVersions_(masterVersion, stockVersion, capturedAt);


 return {
 success: true,
 status: "OK",
 version: BACKEND_VERSION, build: BACKEND_BUILD,
 serverTime: capturedAt,
 capturedAt: capturedAt,
 snapshotId: snapshotId,
 activePeriod: getActiveMonth(),
 lastUpdate: getLastUpdateTimestamp(),
 masterVersion: masterVersion,
 stockVersion: stockVersion,
 checksum: checksum,
 entity: entitas,
 count: all.count,
 items: all.items
 };
}


function syncTransaction(body) {
 const request = normalizeIncomingRequest_(body);
 if (request.queueApproved !== true) return { success: false, status: "REJECTED", code: "QUEUE_APPROVAL_REQUIRED", requestId: request.requestId, error: "queueApproved=true wajib untuk sinkronisasi outbox." };
 let transactionId = "", nonce = "";
 try {
 transactionId = normalizeIdentity_(request.transactionId || (request.offlineContext && request.offlineContext.transactionId), "transactionId", false);
 nonce = normalizeIdentity_(request.nonce || (request.offlineContext && request.offlineContext.nonce) || transactionId, "nonce", true);
 } catch (e) { return { success: false, status: "REJECTED", code: "INVALID_IDENTITY", requestId: request.requestId, error: e.message }; }
 if (!transactionId) transactionId = nonce;
 request.transactionId = transactionId;
 request.nonce = nonce;
 request.action = "addTransaction";
 request._syncMode = true;
 const validation = validateTransactionRequest_(request, { requireDate: true, requireEntity: true });
 if (!validation.valid) return Object.assign(validation, { requestId: request.requestId, transactionId: transactionId, nonce: nonce, status: "REJECTED", writeOccurred: false });
 return addTransaction(request);
}


function addTransaction(body, internalOpts) {
 internalOpts = (internalOpts && typeof internalOpts === "object") ? internalOpts : {};
 const t0 = Date.now();
 if (!body || typeof body !== "object") return { success: false, status: "REJECTED", code: "INVALID_BODY", error: "Body kosong / tidak valid" };
 const request = normalizeIncomingRequest_(body);
 const sheetName = String(request.sheet || "").trim();
 if (!(sheetName in SHEET_CONFIG)) return { success: false, status: "REJECTED", code: "SHEET_NOT_ALLOWED", requestId: request.requestId, error: "Sheet tidak diizinkan: " + sheetName };
 const config = SHEET_CONFIG[sheetName];
 const ss = getSS();
 const sheet = ss.getSheetByName(sheetName);
 if (!sheet) return { success: false, status: "REJECTED", code: "SHEET_NOT_FOUND", requestId: request.requestId, error: "Sheet fisik tidak ditemukan: " + sheetName };


 const validation = validateTransactionRequest_(request, { requireDate: !!request._syncMode, requireEntity: true });
 if (!validation.valid) return Object.assign(validation, { requestId: request.requestId, status: "REJECTED", writeOccurred: false });


 const entitas = String(validation.entitas || normalizeEntityGroup_(request.entitas, request.kodeBarang).entitas || "").trim().toUpperCase();
 const kode = String(request.kodeBarang || "").trim();
 const numericQty = Number(request.qty);
 const formattedDate = request.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT);
 const expectedDateKey = normalizeTransactionDateKey_(formattedDate);
 const finalDateCheck = validateTransactionDate(formattedDate);
 if (!finalDateCheck.valid) return { success: false, status: "REJECTED", code: "INVALID_DATE", requestId: request.requestId, transactionId: request.transactionId || null, error: finalDateCheck.error, writeOccurred: false };
 const originalKeterangan = String(request.keterangan || "").trim();
 const holdReference = request.holdTransactionId || request.realisasiHoldId || request.holdId || null;
 const holdCheck = validateHoldReference_(holdReference);
 if (!holdCheck.valid) return { success: false, status: "REJECTED", code: "HOLD_REFERENCE_REJECTED", requestId: request.requestId, error: holdCheck.error, writeOccurred: false };


 let transactionId;
 let nonce;
 try {
 transactionId = normalizeIdentity_(request.transactionId, "transactionId", false);
 nonce = normalizeIdentity_(request.nonce || transactionId, "nonce", !!request._syncMode);
 if (!transactionId) transactionId = nonce || ("TX-" + Utilities.formatDate(new Date(), TIMEZONE, "yyyyMMdd-HHmmss") + "-" + Utilities.getUuid().substring(0, 8));
 if (!nonce) nonce = transactionId;
 } catch (e) {
 return { success: false, status: "REJECTED", code: "INVALID_IDENTITY", requestId: request.requestId, error: e.message, writeOccurred: false };
 }


 const client = request.client || {};
 const deviceId = String(client.deviceId || "").trim();
 const operation = request._syncMode ? "syncTransaction" : "addTransaction";
 const skipScriptLock = internalOpts.skipScriptLock === true;
 const deferPostWriteSync = internalOpts.deferPostWriteSync === true;
 const forceHoldOnly = internalOpts.forceHoldOnly === true;
 const requireFullQty = internalOpts.requireFullQty === true;
 const allowNegativeStock = internalOpts.allowNegativeStock === true || (internalOpts.autoResume === true && internalOpts.allowNegativeOnResume === true);
 const lock = skipScriptLock ? null : LockService.getScriptLock();
 let ledgerRecord = null;
 let attempts = 0;
 let targetRow = -1;
 let writeTouched = false;
 let lastError = null;
 let success = false;
 let finalQty = numericQty;
 let keterangan = originalKeterangan;
 let shortageMode = false;
 let availableQtyAtDecision = null;
 let normalizationStatus = { success: true, mode: "NOT_REQUIRED" };
 const flags = [];
 let itemNama = "";
 let itemSatuan = "";


 try {
 if (!skipScriptLock && !lock.tryLock(15000)) return { success: false, status: "UNKNOWN", code: "LOCK_TIMEOUT", requestId: request.requestId, transactionId: transactionId, nonce: nonce, writeOccurred: "unknown", error: "Lock backend tidak tersedia; lakukan read-back sebelum retry." };
 try {
 ledgerRecord = findIdempotencyRecord_(transactionId, nonce);
 if (ledgerRecord && !identityPayloadMatches_(ledgerRecord, { sheet: sheetName, entitas: entitas, kodeBarang: kode, qty: numericQty, tanggal: expectedDateKey })) {
 return { success: false, status: "CONFLICT", code: "IDENTITY_REUSE_CONFLICT", requestId: request.requestId, transactionId: transactionId, nonce: nonce, writeOccurred: false, error: "Identity sudah pernah dipakai untuk payload berbeda." };
 }
 if (ledgerRecord) {
 const priorRead = readBackByRecord_(ledgerRecord);
 if (priorRead && priorRead.matched) {
 let priorDetails = {};
 try { priorDetails = JSON.parse(String(ledgerRecord.details || "{}")); } catch (_detailsErr) {}
 ledgerRecord = updateIdempotencyRecord_(ledgerRecord, { status: "APPLIED", dataRow: priorRead.row, writeOccurred: true, errorCode: "" });
 return {
   success: true, status: "APPLIED", code: "IDEMPOTENT_REPLAY", requestId: request.requestId,
   transactionId: transactionId, nonce: nonce, sheet: sheetName, row: priorRead.row, kode: kode,
   qty: numericQty, originalQty: numericQty, readBack: priorRead, replayed: true,
   shortage: priorDetails.shortage === true,
   availableQtyAtDecision: priorDetails.availableQtyAtDecision == null ? null : Number(priorDetails.availableQtyAtDecision),
   holdQty: priorDetails.holdQty == null ? 0 : Number(priorDetails.holdQty),
   keterangan: String(ledgerRecord.keterangan || "")
 };
 }
 // Never write a second row over an APPLIED, partial, missing, or mismatched reservation.
 // Only a ledger-owned destination row that is verifiably empty can be resumed.
 const safeUnreservedClaim = !ledgerRecord.dataRow
   && ledgerRecord.status !== "APPLIED"
   && String(ledgerRecord.writeOccurred || "").toLowerCase() === "false";
 const safeEmptyReservation = (priorRead && priorRead.rowEmpty === true || safeUnreservedClaim)
   && ledgerRecord.status !== "APPLIED"
   && String(ledgerRecord.writeOccurred || "").toLowerCase() !== "true";
 if (!safeEmptyReservation) {
   return {
     success: false, status: "UNKNOWN", code: "READBACK_AMBIGUOUS",
     requestId: request.requestId, transactionId: transactionId, nonce: nonce,
     sheet: sheetName, writeOccurred: ledgerRecord.writeOccurred,
     retryable: false, readBack: priorRead || { matched: false, rowEmpty: false },
     error: "Baris reservasi tidak terbukti kosong atau payload tidak cocok. Transaksi ditahan agar tidak membuat duplikasi."
   };
 }
 const priorRecoveredFrom = (ledgerRecord.status === "UNKNOWN" || ledgerRecord.writeOccurred === "unknown") ? "UNKNOWN_RECOVERED_TO_RETRY" : "";
 ledgerRecord = updateIdempotencyRecord_(ledgerRecord, { status: "IN_PROGRESS", requestId: request.requestId, deviceId: deviceId, errorCode: "", writeOccurred: false, details: priorRecoveredFrom || "Retry after confirmed empty read-back" });
 if (priorRecoveredFrom) flags.push("AUTO_RECOVERED_FROM_UNKNOWN");
 } else {
 ledgerRecord = appendIdempotencyRecord_({ transactionId: transactionId, nonce: nonce, requestId: request.requestId, deviceId: deviceId, operation: operation, sheet: sheetName, entitas: entitas, kodeBarang: kode, qty: numericQty, tanggal: expectedDateKey, status: "IN_PROGRESS", writeOccurred: false, details: "Claimed before write" });
 }


 const stockInfo = getStockByCode(kode, entitas);
 if (!stockInfo || !stockInfo.success) throw new Error("Kode Barang Tidak Dikenal atau entitas tidak cocok: " + kode);
 itemNama = String(stockInfo.nama || "");
 itemSatuan = String(stockInfo.satuan || stockInfo.unit || "");
 if (sheetName === "Barang keluar" && numericQty > 0) {
 const sisa = Math.max(0, Number(stockInfo.stockAkhir) || 0);
 availableQtyAtDecision = sisa;
 const kekurangan = Math.max(0, numericQty - sisa);
 if (forceHoldOnly && kekurangan <= 0) throw new Error("STOCK_BECAME_AVAILABLE: Stok sudah mencukupi; item harus masuk jalur transaksi bersih.");
 if (requireFullQty && kekurangan > 0) throw new Error("INSUFFICIENT_STOCK_RACE: Stok berubah dan tidak lagi mencukupi realisasi HOLD.");
 if (kekurangan > 0) {
 if (allowNegativeStock) {
 shortageMode = false;
 finalQty = numericQty;
 flags.push("ALLOW_NEGATIVE_ACTUAL", "STOCK_KURANG_ALLOWED");
 } else {
 shortageMode = true;
 finalQty = 0;
 const satuan = String(stockInfo.satuan || stockInfo.unit || "pack").trim() || "pack";
 const structured = numericQty + " " + satuan + " pending > sisa stock " + sisa + " " + satuan + " > kurang " + kekurangan + " " + satuan;
 keterangan = keterangan ? (keterangan + " | " + structured) : structured;
 flags.push("STOCK_KURANG", "STOCK_KURANG_HOLD", "QTY_HOLD_0");
 try {
 MailApp.sendEmail(ADMIN_EMAIL, "[GudangAI][STOCK KURANG] " + kode + " " + (stockInfo.nama || ""),
 "Entitas: " + entitas + "\nItem: " + kode + " — " + (stockInfo.nama || "") + "\nOrder keluar: " + numericQty + "\nStok tersedia: " + sisa + "\nKekurangan: " + kekurangan + "\n\nHOLD: Qty transaksi ditulis 0.");
 } catch (mailErr) { console.error("Email stock kurang gagal: " + mailErr.message); }
 }
 }
 }
 keterangan = appendIdentityMarker_(keterangan, transactionId, nonce);


 const maxRowAttempts = Math.max(3, Number(MAX_RETRY) || 3);
 while (attempts < maxRowAttempts && !success) {
 attempts++;
 try {
 targetRow = findSafeEmptyRowAdaptively(sheet, config);
 if (!verifyRowStillEmptyPath2(sheet, targetRow)) {
 // Baris terisi proses lain sebelum setValues -> belum ada write yang dicoba; cari baris lain.
 flags.push("ROW_COLLISION_RETRIED");
 throw new Error("Baris target " + targetRow + " terisi proses paralel.");
 }

 // Persist the exact destination row before touching the transaction sheet.
 // If setValues throws after a server-side commit, read-back can still inspect this row.
 ledgerRecord = updateIdempotencyRecord_(ledgerRecord, {
   dataRow: targetRow, status: "IN_PROGRESS", writeOccurred: false,
   details: "Reserved target row before first sheet write"
 });
 if (!ledgerRecord || Number(ledgerRecord.dataRow) !== targetRow) {
   throw new Error("IDEMPOTENCY_ROW_RESERVATION_FAILED: " + transactionId);
 }

 // Hanya kolom writable: B:C dan F:G. Kolom D:E tetap terlindungi.
 // Set the ambiguity flag BEFORE the network-backed Spreadsheet call.
 writeTouched = true;
 sheet.getRange(targetRow, 2, 1, 2).setValues([[formattedDate, kode]]);
 sheet.getRange(targetRow, 6, 1, 2).setValues([[finalQty, keterangan]]);
 // HARD RULE: transaksi API tidak pernah menulis/mengubah Stock CV/Stock PT.
 // Stock CV/PT adalah MASTER/SOURCE OF TRUTH dan hanya dibaca untuk validasi stok.
 normalizationStatus = { success: true, mode: "MASTER_READ_ONLY_ENFORCED" };
 SpreadsheetApp.flush();
 const vBC = sheet.getRange(targetRow, 2, 1, 2).getValues()[0];
 const vFG = sheet.getRange(targetRow, 6, 1, 2).getValues()[0];
 if (normalizeTransactionDateKey_(vBC[0]) !== expectedDateKey || String(vBC[1] || "").trim() !== kode || Number(vFG[0]) !== finalQty || String(vFG[1] || "") !== keterangan) {
 throw new Error("Verifikasi integritas gagal di baris " + targetRow + ".");
 }
 success = true;
 } catch (err) {
 lastError = err;
 if (!shouldRetryWrite_(writeTouched)) break;
 if (attempts < maxRowAttempts) Utilities.sleep(Math.min(1500, Math.pow(2, attempts) * 250));
 }
 }
 } finally {
 if (!skipScriptLock && lock && lock.hasLock()) lock.releaseLock();
 }
 } catch (outerErr) {
 lastError = outerErr;
 }


 const execMs = Date.now() - t0;
 if (success) {
 ledgerRecord = updateIdempotencyRecord_(ledgerRecord, { status: "APPLIED", dataRow: targetRow, writeOccurred: true, errorCode: "", nama: itemNama, satuan: itemSatuan, keterangan: keterangan, details: JSON.stringify({ shortage: shortageMode, attempts: attempts, execMs: execMs, availableQtyAtDecision: availableQtyAtDecision, holdQty: shortageMode ? Math.max(0, Number(numericQty) - Math.max(0, Number(availableQtyAtDecision) || 0)) : 0 }) });
 writeAuditLogSecure("WRITE_TRANSACTION", "SUCCESS", { requestId: request.requestId, transactionId: transactionId, nonce: nonce, deviceId: deviceId, sheet: sheetName, row: targetRow, entitas: entitas, kode: kode, qty: finalQty, originalQty: numericQty, shortage: shortageMode, retries: attempts - 1, execMs: execMs }, "", transactionId);
 if (shortageMode) {
   writeAuditLogSecure("SHORTAGE_HOLD", "HOLD_CREATED", { requestId: request.requestId, transactionId: transactionId, nonce: nonce, entitas: entitas, kode: kode, orderQty: numericQty, availableQty: availableQtyAtDecision == null ? 0 : availableQtyAtDecision, holdQty: 0, keterangan: keterangan }, "", transactionId);
   try {
     const availableAtDecision = availableQtyAtDecision == null ? 0 : Number(availableQtyAtDecision);
     const shortageQty = Math.max(0, Number(numericQty) - Math.max(0, availableAtDecision));
     const holdQty = shortageQty > 0 ? shortageQty : Math.max(0, Number(numericQty) || 0);
     appendHoldMutationEvent_(getSS(), {
       eventId: transactionId + ":HOLD_OPEN", refId: transactionId, holdId: transactionId,
       eventType: "HOLD", status: "OPEN",
       direction: String(entitas || "").toUpperCase() + " " + String(kode || "").toUpperCase(),
       qtyTarget: holdQty, qtyRealized: 0, sisaQty: holdQty,
       note: String(keterangan || "HOLD kekurangan stok")
     });
   } catch (_holdOpenError) { console.error("appendHoldMutationEvent_ HOLD gagal: " + _holdOpenError.message); }
 } else if (holdReference) {
   writeAuditLogSecure("HOLD_REALIZATION", "REALIZED", { holdTransactionId: holdReference, realizationTransactionId: transactionId, entitas: entitas, kode: kode, qty: finalQty }, "", transactionId);
   try {
     appendHoldMutationEvent_(getSS(), {
       eventId: transactionId + ":HOLD_REALIZED", refId: holdReference, holdId: holdReference,
       eventType: "HOLD", status: "COMPLETED",
       direction: String(entitas || "").toUpperCase() + " " + String(kode || "").toUpperCase(),
       qtyTarget: Math.max(0, Number(finalQty) || 0), qtyRealized: Math.max(0, Number(finalQty) || 0),
       sisaQty: 0, note: "Realisasi HOLD via " + transactionId
     });
   } catch (_holdRealizedError) { console.error("appendHoldMutationEvent_ REALIZED gagal: " + _holdRealizedError.message); }
 }
 if (!deferPostWriteSync) {
 updateLastUpdateTimestamp();
 clearMasterCache();
 try { syncDivisionStockLightweight_(); } catch (divErr) { console.error("syncDivisionStockLightweight_ gagal: " + divErr.message); }
 }
 const readBack = readBackTransactionByIdentity_({ transactionId: transactionId, nonce: nonce }, sheetName, ledgerRecord);
 const syncVersions = getCurrentSyncVersions_();
 const appliedResponse = { success: true, status: "APPLIED", code: "TRANSACTION_APPLIED", requestId: request.requestId, transactionId: transactionId, nonce: nonce, sheet: sheetName, row: targetRow, masterVersion: syncVersions.masterVersion, stockVersion: syncVersions.stockVersion, entitas: entitas, kode: kode, qty: finalQty, originalQty: numericQty, shortage: shortageMode, stockPolicy: shortageMode ? "STOCK_KURANG_HOLD_QTY_0" : (allowNegativeStock ? "ALLOW_NEGATIVE_ACTUAL" : "NORMAL"), normalization: normalizationStatus, holdTransactionId: holdReference || null, flags: flags, retries: attempts - 1, execMs: execMs, writeOccurred: true, readBack: readBack, message: shortageMode ? "HOLD: Qty ditulis 0; realisasi harus dibuat sebagai transaksi Barang keluar baru setelah stok tersedia." : "Transaksi berhasil di " + sheetName + " baris " + targetRow + "." };
 attachHoldRoutingFields_(appliedResponse, keterangan, { ss: ss, entitas: entitas, kode: kode, qty: numericQty, availableQty: availableQtyAtDecision });
 recordSyncMetric_(appliedResponse);
 return appliedResponse;
 }


 const possible = writeTouched ? "unknown" : false;
 const status = writeTouched ? "UNKNOWN" : "FAILED";
 const code = writeTouched ? "PARTIAL_WRITE_READBACK_REQUIRED" : "WRITE_FAILED";
 const errorText = lastError ? String(lastError.message || lastError) : "Kesalahan tidak diketahui";
 if (ledgerRecord) updateIdempotencyRecord_(ledgerRecord, { status: status, dataRow: targetRow > 0 ? targetRow : "", writeOccurred: possible, errorCode: code, details: errorText });
 if (writeTouched) {
 const rb = readBackTransactionByIdentity_({ transactionId: transactionId, nonce: nonce }, sheetName);
 if (rb.matched) {
 const finalRec = ledgerRecord ? updateIdempotencyRecord_(ledgerRecord, { status: "APPLIED", dataRow: rb.row, writeOccurred: true, errorCode: "" }) : null;
 return { success: true, status: "APPLIED", code: "READBACK_CONFIRMED_AFTER_ERROR", requestId: request.requestId, transactionId: transactionId, nonce: nonce, sheet: sheetName, row: rb.row, entitas: entitas, kode: kode, qty: rb.qty, writeOccurred: true, readBack: rb, ledger: finalRec };
 }
 }
 try { sendErrorEmailWithCooldown("addTransaction - " + sheetName, lastError, { requestId: request.requestId, transactionId: transactionId, nonce: nonce, sheet: sheetName, entitas: entitas, kodeBarang: kode, qty: numericQty, tanggal: formattedDate }); } catch (notifyErr) {}
 writeAuditLogSecure("WRITE_TRANSACTION", status, { requestId: request.requestId, transactionId: transactionId, nonce: nonce, sheet: sheetName, entitas: entitas, kode: kode, qty: numericQty, writeTouched: writeTouched }, errorText, transactionId);
 const failedResponse = { success: false, status: status, code: code, requestId: request.requestId, transactionId: transactionId, nonce: nonce, sheet: sheetName, entitas: entitas, kode: kode, qty: numericQty, writeOccurred: possible, retryable: !writeTouched, error: writeTouched ? "Status tidak pasti; lakukan getTransactionStatus sebelum retry." : errorText };
 recordSyncMetric_(failedResponse);
 return failedResponse;
}


function bulkTransaction(body) {
 if (body && (body._syncMode || body.offlineContext || body.operation === "syncTransaction") && body.queueApproved !== true) {
 return { success: false, status: "REJECTED", code: "QUEUE_APPROVAL_REQUIRED", batchId: body.batchId || null, error: "queueApproved=true wajib untuk bulk outbox." };
 }
 var list = (body && (body.transactions || body.items || body.rows)) || [];
 if (!list.length) return { success: false, error: "transactions array kosong" };
 if (list.length > BULK_MAX_ITEMS) {
 return { success: false, status: "REJECTED", code: "CHUNK_TOO_LARGE", maxChunk: BULK_MAX_ITEMS, received: list.length,
 error: "Maksimal " + BULK_MAX_ITEMS + " item per batch; kirim bertahap." };
 }


 var batchId = String(body.batchId || body.transactionId || body.nonce || ("BATCH-" + Utilities.getUuid())).trim();
 var batchCache = CacheService.getScriptCache();
 var cachedBatch = batchCache.get("batchResult_" + batchId);
 if (cachedBatch) {
 try {
 var previous = JSON.parse(cachedBatch);
 if (previous && previous.success === true) {
 previous.replayed = true;
 return previous;
 }
 // Cache kegagalan lama tidak boleh menghentikan retry.
 batchCache.remove("batchResult_" + batchId);
 } catch (e) { batchCache.remove("batchResult_" + batchId); }
 }


 var t0 = Date.now();
 var sheetName = String(body.sheet || (list[0] && list[0].sheet) || "").trim();
 var entitas = String(body.entitas || body.entity || (list[0] && (list[0].entitas || list[0].entity)) || "").trim().toUpperCase();
 if (!(sheetName in SHEET_CONFIG)) {
 return { success: false, status: "REJECTED", code: "SHEET_NOT_ALLOWED", batchId: batchId, error: "Sheet tidak diizinkan: " + sheetName };
 }
 if (["CV", "PT"].indexOf(entitas) < 0) {
 return { success: false, status: "REJECTED", code: "ENTITY_REQUIRED", batchId: batchId, error: "entitas wajib CV atau PT." };
 }


 var config = SHEET_CONFIG[sheetName];
 var ss = getSS();
 var sheet = ss.getSheetByName(sheetName);
 if (!sheet) {
 return { success: false, status: "REJECTED", code: "SHEET_NOT_FOUND", batchId: batchId, error: "Sheet fisik tidak ditemukan: " + sheetName };
 }


 // Preflight — validasi semua dulu tanpa write
 var prepared = [];
 var validationErrors = [];
 var seenKeys = Object.create(null);
 for (var i = 0; i < list.length; i++) {
 var original = list[i] || {};
 var tx = Object.assign({}, original);
 if (!tx.sheet) tx.sheet = sheetName;
 if (!tx.entitas) tx.entitas = entitas;
 if (tx.queueApproved !== true && body.queueApproved === true) tx.queueApproved = true;
 if (!tx.client && body.client) tx.client = body.client;
 tx.transactionId = String(tx.transactionId || (batchId + "-" + String(i + 1).padStart(3, "0")));
 if (!tx.nonce) tx.nonce = tx.transactionId;
 var check = validateTransactionRequest_(tx, { requireDate: !!tx._syncMode || !!body._syncMode, requireEntity: true });
 if (!check.valid) {
 validationErrors.push({ index: i + 1, error: check.error });
 continue;
 }
 var normalizedKode = String(check.kode || tx.kodeBarang || tx.kode || "").trim();
 var duplicateKey = String(tx.transactionId || "").trim();
 if (seenKeys[duplicateKey]) {
 validationErrors.push({ index: i + 1, error: "transactionId ganda dalam batch: " + duplicateKey });
 continue;
 }
 seenKeys[duplicateKey] = true;
 tx.kodeBarang = normalizedKode;
 prepared.push(tx);
 }
 if (validationErrors.length > 0) {
 var rejected = { success: false, status: "PRECHECK_REJECTED", batchId: batchId, total: list.length, validationErrors: validationErrors, results: [] };
 return rejected;
 }


 // Stok harus dibaca SETELAH ScriptLock didapat agar keputusan shortage
 // tidak memakai snapshot yang kedaluwarsa saat transaksi lain sedang menulis.
 var stockMap = {};
 var isKeluar = sheetName === "Barang keluar";
 var lock = LockService.getScriptLock();
 if (!lock.tryLock(30000)) {
 return { success: false, status: "UNKNOWN", code: "LOCK_TIMEOUT", batchId: batchId, writeOccurred: "unknown", error: "Lock backend tidak tersedia; lakukan read-back sebelum retry." };
 }

 // Load stok 1x di dalam critical section, sebelum memproses seluruh item batch.
 try {
 var allStock = getAllStock(entitas);
 if (allStock && allStock.success && allStock.items) {
 allStock.items.forEach(function(it) {
 stockMap[String(it.kode || "").trim()] = {
 stockAkhir: clampStockToZero_(it.stockAkhir),
 nama: it.nama || "",
 satuan: it.satuan || it.unit || "",
 entitas: it.entitas || entitas
 };
 });
 }
 } catch (eStock) {
 console.error("bulkTransaction stock load: " + eStock.message);
 }

 var results = [];
 var successCount = 0;
 var failCount = 0;
 var writeTouched = false;
 var rowsToWrite = [];
 var ledgerIdx = buildLedgerIndex_();
 var recs = Object.create(null);


 try {
 for (var p = 0; p < prepared.length; p++) {
 var item = prepared[p];
 var prior = ledgerIdx.byTx[String(item.transactionId || "").trim()] || ledgerIdx.byNonce[String(item.nonce || "").trim()] || null;
 // Reconcile every prior identity, including APPLIED. Never infer success or retry
 // from the ledger status alone: the exact reserved spreadsheet row is authoritative.
 if (prior) {
   var priorReadBack = null;
   var priorIdentityMatches = identityPayloadMatches_(prior, {
     sheet: sheetName,
     entitas: entitas,
     kodeBarang: item.kodeBarang,
     qty: Number(item.qty) || 0,
     tanggal: normalizeTransactionDateKey_(item.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT))
   });
   if (!priorIdentityMatches) {
     results.push({
       success: false, status: "CONFLICT", code: "IDENTITY_REUSE_CONFLICT",
       batchId: batchId, batchIndex: p + 1,
       transactionId: item.transactionId, nonce: item.nonce,
       requestId: item.requestId || "", clientItemId: item.clientItemId || item.requestId || "",
       retryable: false,
       error: "transactionId/nonce sudah terikat pada payload berbeda. Item ditahan agar tidak menulis transaksi lain."
     });
     failCount++;
     continue;
   }
   try {
     priorReadBack = readBackByRecord_(prior);
   } catch (reconcileErr) {
     console.error("bulkTransaction reconciliation gagal: " + reconcileErr.message);
   }
   if (priorReadBack && priorReadBack.matched) {
     recs[item.transactionId] = updateIdempotencyRecord_(prior, { status: "APPLIED", dataRow: priorReadBack.row, writeOccurred: true, errorCode: "" }) || prior;
     results.push({ success: true, status: "APPLIED", code: "READBACK_CONFIRMED", batchId: batchId, batchIndex: p + 1, transactionId: item.transactionId, nonce: item.nonce, requestId: item.requestId || "", clientItemId: item.clientItemId || item.requestId || "", sheet: sheetName, row: priorReadBack.row, kode: item.kodeBarang, qty: prior.qty != null ? prior.qty : item.qty, replayed: true, writeOccurred: true });
     successCount++;
     continue;
   }
   var safeEmptyReservation = priorReadBack && priorReadBack.rowEmpty === true
     && prior.status !== "APPLIED"
     && String(prior.writeOccurred || "").toLowerCase() !== "true";
   if (!safeEmptyReservation) {
     results.push({
       success: false, status: "UNKNOWN", code: "READBACK_AMBIGUOUS",
       batchId: batchId, batchIndex: p + 1,
       transactionId: item.transactionId, nonce: item.nonce,
       requestId: item.requestId || "", clientItemId: item.clientItemId || item.requestId || "",
       writeOccurred: prior.writeOccurred, retryable: false,
       error: "Baris reservasi tidak terbukti kosong atau payload tidak cocok. Item ditahan agar tidak membuat duplikasi."
     });
     failCount++;
     continue;
   }
 }


 var numericQty = Number(item.qty) || 0;
 var formattedDate = item.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT);
 var finalDateCheck = validateTransactionDate(formattedDate);
 if (!finalDateCheck.valid) {
 results.push({ success: false, status: "REJECTED", code: "INVALID_DATE", batchId: batchId, batchIndex: p + 1, error: finalDateCheck.error, kode: item.kodeBarang });
 failCount++;
 break;
 }


 var finalQty = numericQty;
 var keterangan = String(item.keterangan || "").trim();
 var shortageMode = false;
 var availableQty = null;


 if (isKeluar && numericQty > 0) {
 var st = stockMap[item.kodeBarang];
 var sisa = st ? Math.max(0, Number(st.stockAkhir) || 0) : 0;
 availableQty = sisa;
 var kekurangan = Math.max(0, numericQty - sisa);
 if (kekurangan > 0) {
 shortageMode = true;
 finalQty = 0;
 var satuan = (st && (st.satuan || st.unit)) ? String(st.satuan || st.unit).trim() : "pack";
 if (!satuan) satuan = "pack";
 var structured = numericQty + " " + satuan + " pending > sisa stock " + sisa + " " + satuan + " > kurang " + kekurangan + " " + satuan;
 keterangan = keterangan ? (keterangan + " | " + structured) : structured;
 }
 if (st) st.stockAkhir = Math.max(0, sisa - (shortageMode ? 0 : finalQty));
 }


 keterangan = appendIdentityMarker_(keterangan, item.transactionId, item.nonce);


 try {
 if (prior) {
 recs[item.transactionId] = updateIdempotencyRecord_(prior, { status: "IN_PROGRESS", requestId: item.requestId || batchId, writeOccurred: false });
 } else {
 recs[item.transactionId] = appendIdempotencyRecord_({
 transactionId: item.transactionId, nonce: item.nonce,
 requestId: item.requestId || batchId, deviceId: (item.client && item.client.deviceId) || "",
 operation: "bulkTransaction", sheet: sheetName, entitas: entitas,
 kodeBarang: item.kodeBarang, qty: numericQty, tanggal: normalizeTransactionDateKey_(formattedDate),
 status: "IN_PROGRESS", writeOccurred: false, details: "Batch claim " + batchId,
 nama: (stockMap[item.kodeBarang] && stockMap[item.kodeBarang].nama) || "",
 satuan: (stockMap[item.kodeBarang] && (stockMap[item.kodeBarang].satuan || stockMap[item.kodeBarang].unit)) || "",
 keterangan: keterangan
 });
 }
 } catch (ledErr) { console.error("ledger claim: " + ledErr.message); }


 rowsToWrite.push({
 index: p, date: formattedDate, kode: item.kodeBarang,
 qty: finalQty, originalQty: numericQty, ket: keterangan,
 txId: item.transactionId, nonce: item.nonce,
 requestId: item.requestId || item.clientItemId || "",
 clientItemId: item.clientItemId || item.requestId || "",
 shortage: shortageMode, availableQty: availableQty
 });
 }


 if (rowsToWrite.length === 0 && failCount === 0) {
 var replayResp = {
 success: true, status: "COMMITTED", batchId: batchId,
 total: prepared.length, successCount: successCount, failCount: 0,
 results: results, replayed: true, chunk: { size: prepared.length, max: BULK_MAX_ITEMS }, execMs: Date.now() - t0
 };
 batchCache.put("batchResult_" + batchId, JSON.stringify(replayResp), DUP_CACHE_TTL_SEC);
 return replayResp;
 }


 if (rowsToWrite.length > 0) {
 var startRow = -1;
 var rangeReady = false;
 var rangeAttempts = 0;
 while (rangeAttempts < 4 && !rangeReady) {
 rangeAttempts++;
 startRow = findSafeEmptyRowAdaptively(sheet, config);
 var needEnd = startRow + rowsToWrite.length - 1;
 if (sheet.getMaxRows() < needEnd) {
 try { sheet.insertRowsAfter(sheet.getMaxRows(), needEnd - sheet.getMaxRows() + 10); } catch (insErr) {}
 }
 var rangeCheck = verifyContiguousRangeEmpty_(sheet, startRow, rowsToWrite.length);
 if (rangeCheck.empty) {
 rangeReady = true;
 } else {
 var nextProbeStart = rangeCheck.occupiedRow + 1;
 if (sheet.getMaxRows() < nextProbeStart + rowsToWrite.length) {
 try { sheet.insertRowsAfter(sheet.getMaxRows(), rowsToWrite.length + 10); } catch (insErr2) {}
 }
 var shiftedCheck = verifyContiguousRangeEmpty_(sheet, nextProbeStart, rowsToWrite.length);
 if (shiftedCheck.empty) {
 startRow = nextProbeStart;
 rangeReady = true;
 }
 }
 }
 if (!rangeReady) {
 throw new Error("CONTIGUOUS_EMPTY_RANGE_NOT_FOUND: Gagal menemukan " + rowsToWrite.length + " baris kosong berurutan di " + sheetName);
 }


 // Reserve exact destination rows in the ledger BEFORE any transaction-sheet write.
 // A retry can then reconcile an uncertain write without searching user Keterangan.
 for (var reserveIndex = 0; reserveIndex < rowsToWrite.length; reserveIndex++) {
 var reserveItem = rowsToWrite[reserveIndex];
 var reserveRecord = recs[reserveItem.txId];
 if (!reserveRecord) {
 throw new Error("IDEMPOTENCY_CLAIM_MISSING: " + reserveItem.txId);
 }
 var reservedRecord = updateIdempotencyRecord_(reserveRecord, { dataRow: startRow + reserveIndex, status: "IN_PROGRESS", writeOccurred: false });
 recs[reserveItem.txId] = reservedRecord;
 if (!reservedRecord || Number(reservedRecord.dataRow) !== (startRow + reserveIndex)) {
 throw new Error("IDEMPOTENCY_ROW_RESERVATION_FAILED: " + reserveItem.txId);
 }
 }


 var bcValues = [];
 var fgValues = [];
 for (var r = 0; r < rowsToWrite.length; r++) {
 bcValues.push([rowsToWrite[r].date, rowsToWrite[r].kode]);
 fgValues.push([rowsToWrite[r].qty, rowsToWrite[r].ket]);
 }


 // Mark the write as ambiguous before the first remote setValues call.
 // The reserved row range lets getTransactionStatus distinguish empty from partial commits.
 writeTouched = true;
 sheet.getRange(startRow, 2, rowsToWrite.length, 2).setValues(bcValues);
 sheet.getRange(startRow, 6, rowsToWrite.length, 2).setValues(fgValues);
 SpreadsheetApp.flush();

 // Batch read-back: 2 RPC calls total (instead of 2*N)
 var vBCAll = sheet.getRange(startRow, 2, rowsToWrite.length, 2).getValues();
 var vFGAll = sheet.getRange(startRow, 6, rowsToWrite.length, 2).getValues();
 var bulkPairedData = null;
 if (isKeluar) {
 try { bulkPairedData = readPairedCodesFromCombinedSheet_(ss); } catch (pairErr) { bulkPairedData = null; }
 }

 for (var v = 0; v < rowsToWrite.length; v++) {
 var rowNum = startRow + v;
 var rw = rowsToWrite[v];
 var vBC = vBCAll[v] || [];
 var vFG = vFGAll[v] || [];
 var ok = (normalizeTransactionDateKey_(vBC[0]) === normalizeTransactionDateKey_(rw.date) || String(vBC[0]) === String(rw.date))
 && String(vBC[1] || "").trim() === rw.kode
 && Number(vFG[0]) === Number(rw.qty);


 if (ok) {
 successCount++;
 try {
 var rec = recs[rw.txId];
 if (rec) recs[rw.txId] = updateIdempotencyRecord_(rec, { status: "APPLIED", dataRow: rowNum, writeOccurred: true, errorCode: "" }) || rec;
 } catch (uErr) {}
 results.push(attachHoldRoutingFields_({
 success: true, status: "APPLIED", code: "TRANSACTION_APPLIED",
 batchId: batchId, batchIndex: rw.index + 1,
 transactionId: rw.txId, nonce: rw.nonce,
 requestId: rw.requestId || "",
 clientItemId: rw.clientItemId || rw.requestId || "",
 sheet: sheetName, row: rowNum, kode: rw.kode,
 qty: rw.qty, originalQty: rw.originalQty,
 shortage: rw.shortage, writeOccurred: true
 }, rw.ket, { ss: ss, entitas: entitas, kode: rw.kode, qty: rw.originalQty, availableQty: rw.availableQty, pairedData: bulkPairedData, stockByCode: stockMap }));
 if (rw.shortage) {
 try {
 writeAuditLogSecure("SHORTAGE_HOLD", "HOLD_CREATED", {
 batchId: batchId, transactionId: rw.txId, entitas: entitas, kode: rw.kode,
 orderQty: rw.originalQty, availableQty: rw.availableQty, holdQty: 0
 }, "", rw.txId);
 } catch (aErr) {}
 }
 } else {
 failCount++;
 try {
 var rec2 = recs[rw.txId];
 if (rec2) recs[rw.txId] = updateIdempotencyRecord_(rec2, { status: "UNKNOWN", dataRow: rowNum, writeOccurred: "unknown", errorCode: "VERIFY_FAILED" }) || rec2;
 } catch (u2) {}
 results.push({
 success: false, status: "UNKNOWN", code: "VERIFY_FAILED",
 batchId: batchId, batchIndex: rw.index + 1,
 transactionId: rw.txId, nonce: rw.nonce,
 requestId: rw.requestId || "",
 clientItemId: rw.clientItemId || rw.requestId || "",
 kode: rw.kode,
 writeOccurred: "unknown", error: "Verifikasi integritas gagal di baris " + rowNum
 });
 break;
 }
 }
 }


 } catch (outerErr) {
 failCount++;
 try { sendErrorEmailWithCooldown("bulkTransaction", outerErr, { batchId: batchId, sheet: sheetName, count: prepared.length }); } catch (n) {}
 results.push({ success: false, status: writeTouched ? "UNKNOWN" : "FAILED", code: writeTouched ? "PARTIAL_WRITE_READBACK_REQUIRED" : "WRITE_FAILED", batchId: batchId, error: String(outerErr.message || outerErr) });
 } finally {
 if (lock.hasLock()) lock.releaseLock();
 }

 // Jalankan post-write sync 1x per chunk SETELAH lock dilepas agar waktu tunggu lock minimal
 if (successCount > 0) {
 try { updateLastUpdateTimestamp(); } catch (tsErr) { console.error("updateLastUpdateTimestamp gagal: " + tsErr.message); }
 try { clearMasterCache(); } catch (mcErr) { console.error("clearMasterCache gagal: " + mcErr.message); }
 try { syncDivisionStockLightweight_(); } catch (divErr) { console.error("syncDivisionStockLightweight_ gagal: " + divErr.message); }
 }


 var response = {
 success: failCount === 0 && successCount === prepared.length,
 status: failCount === 0 ? "COMMITTED" : (writeTouched ? "PARTIAL_FAILURE_REVIEW_REQUIRED" : "FAILED"),
 batchId: batchId,
 total: prepared.length,
 chunk: { size: prepared.length, max: BULK_MAX_ITEMS },
 successCount: successCount,
 failCount: failCount,
 failedIndex: failCount ? (results.length ? results[results.length - 1].batchIndex : null) : null,
 resumable: failCount > 0,
 retryPolicy: failCount > 0 ? "READBACK_FIRST_FOR_UNKNOWN; RESUME_UNSENT_ITEMS_ONLY" : "NONE",
 results: results,
 execMs: Date.now() - t0,
 writeOccurred: writeTouched
 };
 if (response.success) { try { batchCache.put("batchResult_" + batchId, JSON.stringify(response), DUP_CACHE_TTL_SEC); } catch (cErr) {} }
 try {
 writeAuditLogSecure("BULK_TRANSACTION", response.success ? "SUCCESS" : "PARTIAL_FAILURE", {
 batchId: batchId, total: prepared.length, successCount: successCount, failCount: failCount, execMs: response.execMs
 }, response.success ? "" : "Jangan ulangi batch sebelum review.", batchId);
 } catch (logErr) {}
 return response;
}




function normalizeEntityGroup_(entitas, kode) {
 const rawEntity = String(entitas || "").trim().toUpperCase();
 const rawCode = String(kode || "").trim().toUpperCase();
 const codePrefix = rawCode.split("-")[0];
 const cvPrefixes = ["CV", "BBCV"];
 const ptPrefixes = ["PT", "WK", "MM", "BBPT"];
 const codeGroup = cvPrefixes.indexOf(codePrefix) >= 0 ? "CV" : ptPrefixes.indexOf(codePrefix) >= 0 ? "PT" : "";
 const entityGroup = cvPrefixes.indexOf(rawEntity) >= 0 ? "CV" : ptPrefixes.indexOf(rawEntity) >= 0 ? "PT" : rawEntity;
 if (codeGroup && entityGroup && codeGroup !== entityGroup) return { valid: false, error: "Entitas/kode bertentangan: " + rawEntity + " / " + rawCode };
 if (codeGroup) return { valid: true, entitas: codeGroup, source: "CODE_PREFIX" };
 if (entityGroup === "CV" || entityGroup === "PT") return { valid: true, entitas: entityGroup, source: "ENTITY" };
 return { valid: false, error: "Entitas wajib CV/PT atau kode prefix CV/BBCV/PT/WK/MM/BBPT." };
}


function validateTransactionRequest_(tx, options) {
 const opts = options || {};
 if (!tx || typeof tx !== "object") return { valid: false, status: "REJECTED", code: "INVALID_TRANSACTION", error: "Transaksi tidak valid" };
 const sheetName = String(tx.sheet || "");
 if (!(sheetName in SHEET_CONFIG)) return { valid: false, status: "REJECTED", code: "SHEET_NOT_ALLOWED", error: "Sheet tidak diizinkan: " + tx.sheet };
 if (Object.prototype.hasOwnProperty.call(tx, "namaBarang") || Object.prototype.hasOwnProperty.call(tx, "nama") || Object.prototype.hasOwnProperty.call(tx, "satuan")) {
 return { valid: false, status: "REJECTED", code: "PROTECTED_FIELD", error: "Kolom Nama Barang/Satuan diproteksi; kirim hanya tanggal, kodeBarang, qty, dan keterangan." };
 }
 const allowed = ["action", "operation", "schemaVersion", "sheet", "entitas", "kodeBarang", "qty", "tanggal", "keterangan", "transactionId", "nonce", "holdTransactionId", "realisasiHoldId", "holdId", "requestId", "queueApproved", "client", "offlineContext", "secret", "_syncMode", "batchId", "deviceId", "clientItemId"];
 const unknown = Object.keys(tx).filter(function(k) { return allowed.indexOf(k) < 0 && k !== "payload"; });
 if (unknown.length) return { valid: false, status: "REJECTED", code: "UNKNOWN_FIELD", error: "Field tidak diizinkan: " + unknown.join(", ") };
 const kode = String(tx.kodeBarang || "").trim();
 const entityGroup = normalizeEntityGroup_(tx.entitas, kode);
 if (opts.requireEntity !== false && !entityGroup.valid) return { valid: false, status: "REJECTED", code: "ENTITY_REQUIRED", error: entityGroup.error };
 const entitas = entityGroup.valid ? entityGroup.entitas : "";
 if (!kode) return { valid: false, status: "REJECTED", code: "CODE_REQUIRED", error: "kodeBarang wajib diisi" };
 const qty = Number(tx.qty);
 if (isNaN(qty) || qty < 0 || qty > MAX_QTY) return { valid: false, status: "REJECTED", code: "INVALID_QTY", error: "qty tidak valid" };
 if (opts.requireDate && !tx.tanggal) return { valid: false, status: "REJECTED", code: "DATE_REQUIRED", error: "tanggal wajib diisi untuk sinkronisasi outbox." };
 if (tx.tanggal) {
 const dateCheck = validateTransactionDate(tx.tanggal);
 if (!dateCheck.valid) return { valid: false, status: "REJECTED", code: "INVALID_DATE", error: dateCheck.error };
 }
 const stock = getStockByCode(kode, entitas);
 if (!stock || !stock.success) return { valid: false, status: "REJECTED", code: "CODE_ENTITY_MISMATCH", error: "Kode Barang Tidak Dikenal atau entitas tidak cocok: " + kode };
 if (String(stock.entitas || "").toUpperCase() !== entitas) return { valid: false, status: "REJECTED", code: "ENTITY_MISMATCH", error: "Entitas tidak cocok untuk " + kode };
 return { valid: true, status: "VALIDATED", kode: kode, nama: stock.nama || "", entitas: stock.entitas, stockAkhir: stock.stockAkhir };
}






// ============================================================
// 5. RESOLVE NAMA → KODE [V6.2]
// ============================================================
function resolveKodeFromNama(namaInput, entitas) {
 const namaLower = String(namaInput || "").toLowerCase().trim();
 const entity = String(entitas || "").trim().toUpperCase();
 if (!namaLower) return { success: false, error: "Nama kosong" };
 if (entity !== "CV" && entity !== "PT") {
 return { success: false, error: "Entitas CV/PT wajib ditentukan untuk pencocokan nama." };
 }


 // Special mappings remain entity-scoped. A CV code must never leak into PT.
 const specialCode = SPECIAL_NAME_MAP[namaLower];
 if (specialCode) {
 const specialStock = getStockByCode(specialCode, entity);
 if (specialStock && specialStock.success && String(specialStock.entitas || "").toUpperCase() === entity) {
 return { success: true, kode: specialStock.kode || specialCode, nama: specialStock.nama || namaInput, confidence: "100%", flags: ["SPECIAL_MAP"] };
 }
 }


 const all = getAllStock(entity);
 if (!all.success) return { success: false, error: "Gagal baca master" };


 const exact = all.items.filter(i => String(i.nama).toLowerCase().trim() === namaLower);
 if (exact.length === 1) return { success: true, kode: exact[0].kode, nama: exact[0].nama, confidence: "100%" };
 if (exact.length > 1) {
 return { success: false, error: "Nama ambigu: " + exact.map(i => i.kode).join(", "), flags: ["AMBIGUOUS_EXACT"], candidates: exact };
 }


 const fuzzy = all.items.filter(i => {
 const n = String(i.nama).toLowerCase();
 return n.includes(namaLower) || namaLower.includes(n);
 });
 if (fuzzy.length === 1) return { success: true, kode: fuzzy[0].kode, nama: fuzzy[0].nama, confidence: "85%", flags: ["FUZZY_MATCH"] };
 if (fuzzy.length > 1) {
 return { success: false, error: "Beberapa nama mirip. Konfirmasi kode.", flags: ["AMBIGUOUS_SIMILAR"], candidates: fuzzy.map(i => ({ kode: i.kode, nama: i.nama })) };
 }
 return { success: false, error: "Nama tidak ditemukan: \"" + namaInput + "\". STOP.", confidence: "0%" };
}




// ============================================================
// 6. ROW FINDING + VERIFY [V6.0 robust version]
// ============================================================
function getRealLastDataRow(sheet, config) {
 const startRow = config.headerRow + 1;
 const totalRows = sheet.getMaxRows();
 if (totalRows < startRow) return startRow - 1;
 const numRows = totalRows - startRow + 1;
 const kodeColValues = sheet.getRange(startRow, config.kodeColAbsolute, numRows, 1).getValues();
 for (let i = kodeColValues.length - 1; i >= 0; i--) {
 if (kodeColValues[i][0] !== "" && kodeColValues[i][0] !== null) {
 return startRow + i;
 }
 }
 return startRow - 1;
}


function findSafeEmptyRowAdaptively(sheet, config) {
 const realLastRow = getRealLastDataRow(sheet, config);
 const startRow = Math.max(config.headerRow + 1, realLastRow - SCAN_BUFFER_ROWS);
 const maxRows = sheet.getMaxRows();
 const scanEndRow = Math.min(maxRows, realLastRow + SCAN_BUFFER_ROWS);
 const numRowsToScan = Math.max(1, scanEndRow - startRow + 1);
 const bcValues = sheet.getRange(startRow, 2, numRowsToScan, 2).getValues();
 const fgValues = sheet.getRange(startRow, 6, numRowsToScan, 2).getValues();
 for (let i = 0; i < numRowsToScan; i++) {
 const leftEmpty = bcValues[i].every(function(cell) { return cell === "" || cell === null || cell === undefined; });
 const rightEmpty = fgValues[i].every(function(cell) { return cell === "" || cell === null || cell === undefined; });
 if (leftEmpty && rightEmpty) return startRow + i;
 }
 const appendRow = realLastRow + 1;
 if (appendRow > maxRows) {
 try {
 sheet.insertRowsAfter(maxRows, 100);
 } catch (insertErr) {
 try { sheet.insertRows(maxRows + 1, 100); }
 catch (insertErr2) {
 throw new Error("[V6.3] Gagal tambah baris di '" + sheet.getName() + "'. Proteksi sheet-level? Tambah baris manual atau buka proteksi. Error: " + insertErr.message);
 }
 }
 }
 return appendRow;
}


function shouldRetryWrite_(writeTouched) {
 return !writeTouched;
}


function verifyRowStillEmptyPath2(sheet, row) {
 const bc = sheet.getRange(row, 2, 1, 2).getValues()[0];
 const fg = sheet.getRange(row, 6, 1, 2).getValues()[0];
 return (bc[0] === "" || bc[0] === null) && (bc[1] === "" || bc[1] === null) &&
 (fg[0] === "" || fg[0] === null) && (fg[1] === "" || fg[1] === null);
}

function verifyContiguousRangeEmpty_(sheet, startRow, rowCount) {
 const count = Math.max(1, Number(rowCount) || 1);
 const bcAll = sheet.getRange(startRow, 2, count, 2).getValues();
 const fgAll = sheet.getRange(startRow, 6, count, 2).getValues();
 for (let i = 0; i < count; i++) {
 const rowVals = (bcAll[i] || []).concat(fgAll[i] || []);
 const empty = rowVals.every(v => v === "" || v === null || typeof v === "undefined");
 if (!empty) return { empty: false, occupiedRow: startRow + i };
 }
 return { empty: true, occupiedRow: -1 };
}




// ============================================================
// 7. DEDUP [V6.0]
// ============================================================
function isHoldReferenceAlreadyRealized_(holdId) {
 const target = String(holdId || "").trim();
 if (!target) return false;
 const log = getSS().getSheetByName("System Log");
 if (!log || log.getLastRow() < OPS_DATA_START_ROW) return false;
 const rows = log.getRange(OPS_DATA_START_ROW, 2, log.getLastRow() - OPS_HEADER_ROW, 4).getValues();
 return rows.some(function(row) {
 const action = String(row[1] || "");
 const details = String(row[3] || "");
 // Details ditulis sebagai JSON; cocokkan field, bukan substring.
 if (action !== "HOLD_REALIZATION") return false;
 try {
 const obj = JSON.parse(details);
 return String(obj.holdTransactionId || "") === target;
 } catch (e) {
 return details.indexOf('"holdTransactionId":"' + target + '"') >= 0;
 }
 });
}


function validateHoldReference_(holdId) {
 const target = String(holdId || "").trim();
 if (!target) return { valid: true, holdId: null };
 const log = getSS().getSheetByName("System Log");
 if (!log || log.getLastRow() < OPS_DATA_START_ROW) return { valid: false, error: "Referensi HOLD tidak ditemukan: " + target };
 const rows = log.getRange(OPS_DATA_START_ROW, 2, log.getLastRow() - OPS_HEADER_ROW, 5).getValues();
 let foundHold = false;
 rows.forEach(function(row) {
 const txId = String(row[0] || "");
 const action = String(row[1] || "");
 const status = String(row[2] || "");
 const details = String(row[3] || "");
 if (txId === target && action === "SHORTAGE_HOLD" && status === "HOLD_CREATED") foundHold = true;
 });
 if (!foundHold) return { valid: false, error: "Transaction HOLD tidak valid atau tidak ditemukan: " + target };
 if (isHoldReferenceAlreadyRealized_(target)) return { valid: false, error: "HOLD sudah direalisasikan sebelumnya: " + target };
 return { valid: true, holdId: target };
}


function isDuplicateTransaction(sheetName, kode, qty, nonce) {
 const nonceText = String(nonce || "").trim();
 if (!nonceText) return false;
 const rec = findIdempotencyRecord_(nonceText, nonceText);
 if (rec && rec.status === "APPLIED") return true;
 if (rec && rec.status === "UNKNOWN") return true;
 const cache = CacheService.getScriptCache();
 const cacheKey = "dedup_nonce_" + nonceText.replace(/[^A-Za-z0-9_.:-]/g, "_").substring(0, 180);
 if (cache.get(cacheKey)) return true;
 cache.put(cacheKey, "seen", DUP_CACHE_TTL_SEC);
 return false;
}






// ============================================================
// 8. MASTER DATA CACHE [V6.0]
// ============================================================
function getMasterMap() {
 const cache = CacheService.getScriptCache();
 const cached = cache.get("masterMap");
 if (cached) {
 try { return JSON.parse(cached); } catch (e) {}
 }
 return rebuildAndCacheMasterMap();
}


function rebuildAndCacheMasterMap() {
 const ss = getSS();
 const map = {};
 ["Stock CV", "Stock PT"].forEach(function(sheetName) {
 const sheet = ss.getSheetByName(sheetName);
 if (!sheet) return;
 const lastRow = sheet.getLastRow();
 const lastCol = sheet.getLastColumn();
 if (lastRow < 4 || lastCol < 1) return;


 // Jangan mengasumsikan Kode/Nama/Satuan selalu berada di B:D.
 // Master bisa berubah posisi kolom; gunakan header seperti getAllStock().
 const headers = sheet.getRange(3, 1, 1, lastCol).getValues()[0];
 const lower = headers.map(function(h) { return String(h || "").toLowerCase().trim(); });
 const cKode = lower.findIndex(function(h) { return h.includes("kode"); });
 const cNama = lower.findIndex(function(h) { return h.includes("nama"); });
 const cSatuan = lower.findIndex(function(h) { return h.includes("satuan"); });
 if (cKode < 0) return;


 const data = sheet.getRange(4, 1, lastRow - 3, lastCol).getValues();
 for (let i = 0; i < data.length; i++) {
 const kode = String(data[i][cKode] || "").trim();
 if (!kode || /^total\b/i.test(kode)) continue;


 // Key entity|kode mencegah collision bila suatu hari CV dan PT
 // memakai kode yang sama.
 const key = (sheetName === "Stock CV" ? "CV|" : "PT|") + kode;
 map[key] = {
 nama: cNama >= 0 ? data[i][cNama] : "",
 satuan: cSatuan >= 0 ? data[i][cSatuan] : "",
 rowIndex: i + 4,
 sheet: sheetName
 };


 // Backward-compatible alias hanya jika kode unik.
 if (!map[kode]) map[kode] = map[key];
 else if (map[kode] !== map[key]) delete map[kode];
 }
 });
 try { CacheService.getScriptCache().put("masterMap", JSON.stringify(map), MASTER_CACHE_TTL_SEC); } catch (e) {}
 return map;
}


function clearMasterCache() {
 try { CacheService.getScriptCache().removeAll(["masterMap"]); } catch (e) {}
 _cachedSS = null;
 _resolvedSpreadsheetId = null;
 return { success: true, message: "Cache master dibersihkan." };
}




// ============================================================
// 9. STOCK API [V6.0 + V6.2 merged]
// ============================================================
function clampStockToZero_(value) {
 const n = Number(value);
 return isNaN(n) || n < 0 ? 0 : n;
}


/**
 * Menormalkan Stock Akhir pada sumber Stock CV/PT.
 * Formula asli dipertahankan dengan pembungkus MAX(0, formula).
 * ArrayFormula/spill tidak disentuh; jalur read API tetap melakukan clamp.
 */
function diagnoseStockFormulaPatterns_() {
 const ss = getSS();
 const sheets = ["Stock CV", "Stock PT"];
 const result = { success: true, generatedAt: new Date().toISOString(), sheets: [] };
 sheets.forEach(function(name) {
 const sh = ss.getSheetByName(name);
 const entry = { sheet: name, exists: !!sh, rows: 0, stockAkhirColumn: null, patterns: { rowFormula: 0, arrayFormulaAnchor: 0, value: 0, protected: 0, negativeValues: 0 }, samples: [] };
 if (!sh || sh.getLastRow() < 4) { result.sheets.push(entry); return; }
 entry.rows = sh.getLastRow() - 3;
 const headers = sh.getRange(3, 1, 1, sh.getLastColumn()).getValues()[0];
 const cAkhir = headers.findIndex(function(h) { return String(h).toLowerCase().trim().includes("stock akhir"); }) + 1;
 entry.stockAkhirColumn = cAkhir || null;
 if (!cAkhir) { result.sheets.push(entry); return; }
 const values = sh.getRange(4, cAkhir, entry.rows, 1).getValues();
 const formulas = sh.getRange(4, cAkhir, entry.rows, 1).getFormulas();
 for (let i = 0; i < entry.rows; i++) {
 const formula = formulas[i][0];
 const value = Number(values[i][0]);
 if (formula && /ARRAYFORMULA/i.test(formula)) entry.patterns.arrayFormulaAnchor++;
 else if (formula) entry.patterns.rowFormula++;
 else entry.patterns.value++;
 if (!isNaN(value) && value < 0) entry.patterns.negativeValues++;
 if (entry.samples.length < 5 && (formula || (!isNaN(value) && value < 0))) {
 entry.samples.push({ row: i + 4, formula: formula || null, value: values[i][0], protected: isProtectedCell_(sh, i + 4, cAkhir) });
 }
 if (isProtectedCell_(sh, i + 4, cAkhir)) entry.patterns.protected++;
 }
 result.sheets.push(entry);
 });
 return result;
}


function isProtectedCell_(sheet, row, column) {
 try {
 const protections = sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE) || [];
 return protections.some(function(protection) {
 const range = protection.getRange();
 return row >= range.getRow() && row < range.getRow() + range.getNumRows() &&
 column >= range.getColumn() && column < range.getColumn() + range.getNumColumns();
 });
 } catch (e) {
 return false;
 }
}


function getStockByCode(kode, requestedEntitas) {
 const normalizedKode = String(kode || "").trim();
 const requestedEntityRaw = String(requestedEntitas || "").trim().toUpperCase();
 const requestedEntityInfo = normalizeEntityGroup_(requestedEntityRaw, normalizedKode);
 const requestedEntity = requestedEntityInfo.valid ? requestedEntityInfo.entitas : requestedEntityRaw;
 if (!normalizedKode) return { success: false, error: "Kode kosong" };
 if (requestedEntityInfo.valid === false && requestedEntityRaw) return { success: false, error: requestedEntityInfo.error };


 const map = getMasterMap();
 const cacheKey = requestedEntity ? (requestedEntity + "|" + normalizedKode) : normalizedKode;
 const masterData = map[cacheKey] || (requestedEntity ? null : map[normalizedKode]);


 if (!masterData) {
 // Fallback wajib: gunakan sumber header-based yang sama dengan getAllStock.
 const all = getAllStock("ALL");
 const matches = all.success ? all.items.filter(function(item) {
 return String(item.kode || "").trim() === normalizedKode &&
 (!requestedEntity || String(item.entitas || "").toUpperCase() === requestedEntity);
 }) : [];
 if (matches.length === 0) {
 return { success: false, error: requestedEntity ? "Kode/entitas tidak ditemukan: " + normalizedKode + "/" + requestedEntity : "Kode tidak ditemukan: " + normalizedKode };
 }
 if (matches.length > 1) return { success: false, error: "Kode ambigu antar entitas: " + normalizedKode };
 const found = matches[0];
 return {
 success: true, kode: found.kode, nama: found.nama, satuan: found.satuan,
 stockAkhir: clampStockToZero_(found.stockAkhir), stockAman: found.stockAman,
 stockValue: found.stockValue, divisi: found.divisi, entitas: found.entitas
 };
 }


 const ss = getSS();
 const sheet = ss.getSheetByName(masterData.sheet);
 if (!sheet) return { success: false, error: "Sheet master hilang: " + masterData.sheet };


 const headers = sheet.getRange(3, 1, 1, sheet.getLastColumn()).getValues()[0];
 let rowVals = sheet.getRange(masterData.rowIndex, 1, 1, sheet.getLastColumn()).getValues()[0];


 // Self-healing: cek apakah kode di rowIndex masih benar
 const kodeCol = headers.findIndex(h => String(h).toLowerCase().includes("kode"));
 if (kodeCol >= 0 && String(rowVals[kodeCol]).trim() !== normalizedKode) {
 clearMasterCache();
 const freshMap = rebuildAndCacheMasterMap();
 if (!freshMap[normalizedKode]) return { success: false, error: "Kode hilang dari master setelah refresh: " + normalizedKode };
 rowVals = sheet.getRange(freshMap[normalizedKode].rowIndex, 1, 1, sheet.getLastColumn()).getValues()[0];
 }


 const result = { success: true, kode: normalizedKode, entitas: masterData.sheet === "Stock CV" ? "CV" : "PT" };
 if (requestedEntity && result.entitas !== requestedEntity) return { success: false, error: "Entitas tidak cocok untuk " + normalizedKode };
 headers.forEach(function(h, idx) {
 const key = String(h).toLowerCase().trim();
 if (key.includes("nama")) result.nama = rowVals[idx];
 if (key.includes("satuan")) result.satuan = rowVals[idx];
 if (key.includes("stock akhir")) result.stockAkhir = clampStockToZero_(rowVals[idx]);
 if (key.includes("stock aman")) result.stockAman = rowVals[idx];
 if (key.includes("stock awal")) result.stockAwal = rowVals[idx];
 if (key.includes("stock value") || key.includes("nilai stok") || key.includes("nilai stock") || key.includes("value")) result.stockValue = rowVals[idx];
 if (key.includes("divisi")) result.divisi = rowVals[idx];
 });
 return result;
}


function getAllStock(entitas) {
 const ss = getSS(), requested = String(entitas || "ALL").trim().toUpperCase();
 const includeCV = requested !== "PT", includePT = requested !== "CV";
 const sheets = [];
 if (includeCV) sheets.push("Stock CV");
 if (includePT) sheets.push("Stock PT");
 const byIdentity = Object.create(null), order = [];


 sheets.forEach(function(name) {
 const sheet = ss.getSheetByName(name);
 if (!sheet) return;
 const headerRow = 3, last = sheet.getLastRow(), lastCol = sheet.getLastColumn();
 if (last <= headerRow || lastCol < 1) return;
 const headers = sheet.getRange(headerRow, 1, 1, lastCol).getValues()[0];
 const findCol = function(patterns) {
 return headers.findIndex(function(h) {
 const value = String(h || "").toLowerCase().trim();
 return patterns.some(function(p) { return value.indexOf(p) >= 0; });
 });
 };
 const cKode = findCol(["kode"]); if (cKode < 0) return;
 const cNama = findCol(["nama"]), cSatuan = findCol(["satuan"]);
 const cAkhir = findCol(["stock akhir", "sisa stok", "sisa stock"]);
 const cAman = findCol(["stock aman", "stok aman"]);
 const cValue = findCol(["stock value", "nilai stok", "nilai stock", "value"]);
 const cDivisi = findCol(["divisi"]);
 const data = sheet.getRange(headerRow + 1, 1, last - headerRow, lastCol).getValues();
 const label = name === "Stock CV" ? "CV" : "PT";
 data.forEach(function(row) {
 const kode = String(row[cKode] || "").trim();
 if (!kode || /^total\b/i.test(kode)) return;
 const item = { kode: kode, entitas: label };
 if (cNama >= 0) item.nama = row[cNama];
 if (cSatuan >= 0) item.satuan = row[cSatuan];
 if (cAkhir >= 0) item.stockAkhir = clampStockToZero_(row[cAkhir]);
 if (cAman >= 0) item.stockAman = toNumber_(row[cAman]);
 if (cValue >= 0) item.stockValue = toNumber_(row[cValue]);
 if (cDivisi >= 0) item.divisi = row[cDivisi];
 const key = label + "|" + kode;
 if (!byIdentity[key]) order.push(key);
 byIdentity[key] = item;
 });
 });


 const bb = getBahanBakuStockMap_();
 if (!bb || !bb.success) return {
 success: false, code: "BAHAN_BAKU_SOURCE_UNAVAILABLE",
 error: bb && bb.error ? bb.error : 'Gagal membaca sheet "Stock Bahan Baku"', count: 0, items: []
 };
 // Tampilan khusus BAHAN BAKU harus mengembalikan hanya sumber sheet ini.
 // Entitas asal (CV/PT) tetap dipertahankan pada item; pembeda halaman adalah divisi.
 if (requested === "BAHAN BAKU" || requested === "BAHAN_BAKU") {
 const bahanItems = bb.items.map(function(item) {
 return Object.assign({}, item, { divisi: "BAHAN BAKU" });
 });
 return {
 success: true, count: bahanItems.length, items: bahanItems,
 sources: { cv: false, pt: false, bahanBaku: bb.count }
 };
 }
 bb.items.forEach(function(item) {
 const entity = String(item.entitas || "").toUpperCase();
 if ((requested === "CV" && entity !== "CV") || (requested === "PT" && entity !== "PT")) return;
 const key = (entity || "UNKNOWN") + "|" + item.kode;
 if (!byIdentity[key]) order.push(key);
 const previous = byIdentity[key] || {};
 byIdentity[key] = Object.assign({}, previous, item, {
 stockAkhir: item.stockAkhir, divisi: "BAHAN BAKU", entitas: entity || previous.entitas || ""
 });
 });
 const items = order.map(function(key) { return byIdentity[key]; }).filter(Boolean);
 return { success: true, count: items.length, items: items, sources: { cv: includeCV, pt: includePT, bahanBaku: bb.count } };
}


function getLowStock() {
 const all = getAllStock("ALL");
 if (!all.success) return all;
 const low = all.items.filter(function(i) {
 const akhir = Number(i.stockAkhir) || 0;
 const aman = Number(i.stockAman) || 0;
 return aman > 0 && akhir < aman;
 });
 low.sort(function(a, b) { return (Number(a.stockAkhir) || 0) - (Number(b.stockAkhir) || 0); });
 return { success: true, count: low.length, items: low };
}


function getStockoutRisk(params) {
 params = params || {};
 const windowDays = Math.min(90, Math.max(7, Math.floor(Number(params.windowDays) || 30)));
 const thresholdDays = Math.min(14, Math.max(1, Math.floor(Number(params.thresholdDays) || 3)));
 const all = getAllStock("ALL");
 if (!all || all.success !== true) return Object.assign({ success: false, readOnly: true, code: "STOCK_SOURCE_UNAVAILABLE" }, all || {});


 const now = new Date();
 const todayKey = Utilities.formatDate(now, TIMEZONE, "yyyy-MM-dd");
 const todayParts = todayKey.split("-").map(Number);
 const startDate = new Date(Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2] - windowDays + 1));
 const periodStart = Utilities.formatDate(startDate, "UTC", "yyyy-MM-dd");
 const movementByKey = Object.create(null);
 const outgoing = getSS().getSheetByName("Barang keluar");
 if (!outgoing) return { success: false, readOnly: true, code: "OUTGOING_SHEET_NOT_FOUND", error: "Sheet Barang keluar tidak ditemukan." };


 const config = SHEET_CONFIG["Barang keluar"];
 const last = getRealLastDataRow(outgoing, config);
 let movementRows = 0;
 if (last >= config.headerRow + 1) {
 const rows = outgoing.getRange(config.headerRow + 1, 2, last - config.headerRow, WRITE_COLUMNS).getValues();
 rows.forEach(function(row) {
 const date = parseTransactionDate_(row[0]);
 if (!date) return;
 const dateKey = Utilities.formatDate(date, TIMEZONE, "yyyy-MM-dd");
 if (dateKey < periodStart || dateKey > todayKey) return;
 const kode = String(row[1] || "").trim();
 const qty = Number(row[4]);
 const identity = normalizeEntityGroup_("", kode);
 if (!kode || !identity.valid || !Number.isFinite(qty) || qty <= 0) return;
 const key = identity.entitas + "|" + kode.toUpperCase();
 movementByKey[key] = (movementByKey[key] || 0) + qty;
 movementRows += 1;
 });
 }


 const items = [];
 const reviewItems = [];
 (all.items || []).forEach(function(item) {
 const identity = normalizeEntityGroup_(item.entitas, item.kode);
 if (!identity.valid) return;
 const current = Math.max(0, Number(item.stockAkhir) || 0);
 const averageDailyOut = (movementByKey[identity.entitas + "|" + String(item.kode || "").trim().toUpperCase()] || 0) / windowDays;
 const daysOfCover = averageDailyOut > 0 ? current / averageDailyOut : null;
 const result = {
 kode: item.kode, nama: item.nama, entitas: identity.entitas, divisi: item.divisi || null,
 satuan: item.satuan || null, stockAkhir: current, stockAman: Number(item.stockAman) || 0,
 averageDailyOut: Math.round(averageDailyOut * 100) / 100,
 daysOfCover: daysOfCover == null ? null : Math.round(daysOfCover * 10) / 10,
 status: current <= 0 ? "STOK_KOSONG" : (daysOfCover != null && daysOfCover <= thresholdDays ? "PROSES_PO_SEGERA" : null)
 };
 if (result.status) items.push(result);
 else if (averageDailyOut === 0 && result.stockAman > current) reviewItems.push(Object.assign({}, result, { status: "PERLU_REVIEW_TANPA_RIWAYAT_KELUAR" }));
 });


 items.sort(function(a, b) {
 if (a.status !== b.status) return a.status === "STOK_KOSONG" ? -1 : 1;
 return (a.daysOfCover == null ? -1 : a.daysOfCover) - (b.daysOfCover == null ? -1 : b.daysOfCover);
 });
 reviewItems.sort(function(a, b) { return a.stockAkhir - b.stockAkhir; });
 return {
 success: true, readOnly: true, source: "Stock CV/PT/Bahan Baku + Barang keluar",
 generatedAt: now.toISOString(), periodStart: periodStart, periodEnd: todayKey,
 windowDays: windowDays, thresholdDays: thresholdDays,
 method: "Rata-rata QTY Barang keluar per hari kalender pada periode; estimasi, bukan kepastian. Item tanpa arus keluar tidak diproyeksikan.",
 movementRows: movementRows, candidateCount: items.length, reviewCount: reviewItems.length,
 items: items.slice(0, 60), reviewItems: reviewItems.slice(0, 30)
 };
}


function getTransactionHistory(params) {
 params = params || {};
 const sheetName = params.sheet || "Barang keluar";
 if (!Object.prototype.hasOwnProperty.call(SHEET_CONFIG, sheetName)) {
 return { success: false, code: "INVALID_TRANSACTION_SHEET", error: "Sheet transaksi tidak valid." };
 }


 const config = SHEET_CONFIG[sheetName];
 const ss = getSS();
 const sheet = ss.getSheetByName(sheetName);
 if (!sheet) {
 return { success: false, code: "TRANSACTION_SHEET_NOT_FOUND", error: "Sheet transaksi tidak ditemukan." };
 }


 const last = getRealLastDataRow(sheet, config);
 const requestedLimit = Number(params.limit);
 const pageLimit = Number.isFinite(requestedLimit) && requestedLimit > 0
 ? Math.min(500, Math.floor(requestedLimit))
 : 500;
 const requestedBeforeRow = Number(params.beforeRow);
 const beforeRow = Number.isFinite(requestedBeforeRow) && requestedBeforeRow > 0
 ? Math.floor(requestedBeforeRow)
 : last + 1;


 if (last < config.headerRow + 1) {
 return {
 success: true, sheet: sheetName, count: 0, totalCount: 0, data: [],
 hasMore: false, nextBeforeRow: null, sourceReadAt: new Date().toISOString()
 };
 }


 // Cursor adalah nomor baris absolut yang eksklusif. Baris baru yang masuk
 // setelah halaman pertama tidak menggeser batas halaman-halaman berikutnya.
 const endRow = Math.min(last, beforeRow - 1);
 if (endRow < config.headerRow + 1) {
 return {
 success: true, sheet: sheetName, count: 0, totalCount: 0, data: [],
 hasMore: false, nextBeforeRow: null, sourceReadAt: new Date().toISOString()
 };
 }


 // Join read-only ke Riwayat Transaksi + fallback ke Idempotency Ledger lama bila belum dimigrasi.
 // Metadata transactionId/requestId/entitas tidak boleh hilang akibat pagination atau transisi ledger.
 const ledgerByRow = Object.create(null);
 const ledgerSheets = [];
 const legacyLedger = ss.getSheetByName(LEGACY_LEDGER_SHEET_NAME);
 if (legacyLedger) ledgerSheets.push(legacyLedger);
 const primaryLedger = findRiwayatSheet_();
 if (primaryLedger && ledgerSheets.indexOf(primaryLedger) === -1) ledgerSheets.push(primaryLedger);
 ledgerSheets.forEach(function(lSheet) {
 if (!lSheet || lSheet.getLastRow() < OPS_DATA_START_ROW) return;
 const ledgerLast = lSheet.getLastRow();
 const ledgerCount = Math.min(IDEMPOTENCY_SCAN_LIMIT, ledgerLast - OPS_HEADER_ROW);
 const ledgerStart = Math.max(OPS_DATA_START_ROW, ledgerLast - ledgerCount + 1);
 const ledgerRows = lSheet.getRange(
 ledgerStart, 1, ledgerLast - ledgerStart + 1, IDEMPOTENCY_HEADERS.length
 ).getValues();
 ledgerRows.forEach(function(ledgerRow, index) {
 const record = mapIdempotencyRow_(ledgerRow, ledgerStart + index);
 if (record.sheet === sheetName && Number(record.dataRow) > 0 &&
 record.status === "APPLIED" && String(record.writeOccurred).toLowerCase() === "true") {
 ledgerByRow[String(record.dataRow)] = record;
 }
 });
 });


 const numRows = endRow - config.headerRow;
 const data = sheet.getRange(
 config.headerRow + 1, 1, numRows, sheet.getLastColumn()
 ).getValues();


 // Pertahankan perilaku filter periode baseline 6.6.6 (maksimal 31 hari).
 const requestedDays = Number(params.days);
 const days = Number.isFinite(requestedDays) && requestedDays > 0
 ? Math.min(31, Math.floor(requestedDays))
 : 0;
 const cutoff = new Date();
 if (days) cutoff.setDate(cutoff.getDate() - days);
 const cutoffKey = days ? Utilities.formatDate(cutoff, TIMEZONE, "yyyy-MM-dd") : "";


 const eligible = data.map(function(row, index) {
 return { values: row, rowNumber: config.headerRow + 1 + index };
 }).filter(function(entry) {
 if (!days) return true;
 const row = entry.values;
 const parsedDate = parseTransactionDate_(row[1]);
 const dateKey = parsedDate ? Utilities.formatDate(parsedDate, TIMEZONE, "yyyy-MM-dd") : String(row[1] == null ? "" : row[1]).trim();
 // Baris legacy tanpa tanggal tetap dipertahankan, seperti baseline.
 return !dateKey || dateKey >= cutoffKey;
 });


 const page = eligible.slice(-pageLimit).reverse();
 const result = page.map(function(entry) {
 const row = entry.values;
 const ledgerRecord = ledgerByRow[String(entry.rowNumber)] || null;
 return {
 row: entry.rowNumber,
 tanggal: row[1],
 kode: row[2],
 nama: row[3],
 satuan: row[4],
 qty: row[5],
 keterangan: row[6],
 transactionId: ledgerRecord ? ledgerRecord.transactionId : null,
 requestId: ledgerRecord ? ledgerRecord.requestId : null,
 entitas: ledgerRecord ? ledgerRecord.entitas : null,
 // Timestamp dibuat saat transaksi pertama kali diterima backend dan
 // dipertahankan saat ledger diperbarui; jangan turunkan jam dari kolom tanggal.
 createdAt: ledgerRecord ? ledgerRecord.createdAt : null,
 sumber: ledgerRecord ? (isManualRiwayatRecord_(ledgerRecord) ? "MANUAL" : "PWA") : "SHEET"
 };
 });


 const hasMore = eligible.length > result.length;
 const nextBeforeRow = hasMore && result.length
 ? result[result.length - 1].row
 : null;


 return {
 success: true,
 sheet:sheetName,
 count: result.length, totalCount: eligible.length, data: result,
 hasMore: hasMore, nextBeforeRow: nextBeforeRow,
 sourceReadAt:new Date().toISOString()
 };
}


/**
 * Tes read-only pagination untuk tiga sheet transaksi.
 * Memeriksa bentuk respons, urutan row, cursor mundur, dan duplikasi antarhalaman.
 * Jika suatu sheet berisi <= 500 baris yang memenuhi filter, hasilnya PASS_SINGLE_PAGE.
 */
function testTransactionHistoryPagination_() {
 const sheets = ["Barang masuk", "Barang keluar", "Barang Rusak"];
 const report = [];


 sheets.forEach(function(sheetName) {
 const first = getTransactionHistory({ sheet: sheetName, limit: 500 });
 if (!first || first.success !== true || !Array.isArray(first.data)) {
 throw new Error("Halaman pertama gagal atau format tidak valid: " + sheetName);
 }
 if (first.count !== first.data.length) {
 throw new Error("Count halaman pertama tidak cocok: " + sheetName);
 }


 for (let i = 1; i < first.data.length; i++) {
 if (Number(first.data[i - 1].row) <= Number(first.data[i].row)) {
 throw new Error("Urutan baris halaman pertama tidak menurun: " + sheetName);
 }
 }


 let secondCount = 0;
 let result = "PASS_SINGLE_PAGE";
 if (first.hasMore === true) {
 if (!Number.isFinite(Number(first.nextBeforeRow)) || Number(first.nextBeforeRow) <= 0) {
 throw new Error("Cursor halaman kedua tidak valid: " + sheetName);
 }
 const second = getTransactionHistory({
 sheet: sheetName,
 limit: 500,
 beforeRow: first.nextBeforeRow
 });
 if (!second || second.success !== true || !Array.isArray(second.data)) {
 throw new Error("Halaman kedua gagal atau format tidak valid: " + sheetName);
 }
 secondCount = second.data.length;
 if (secondCount && Number(second.data[0].row) >= Number(first.data[first.data.length - 1].row)) {
 throw new Error("Cursor tidak bergerak mundur / halaman berpotensi duplikat: " + sheetName);
 }
 const firstRows = Object.create(null);
 first.data.forEach(function(item) { firstRows[String(item.row)] = true; });
 second.data.forEach(function(item) {
 if (firstRows[String(item.row)]) {
 throw new Error("Duplikasi row antarhalaman: " + sheetName + " row " + item.row);
 }
 });
 result = "PASS_MULTI_PAGE";
 }


 report.push({
 sheet: sheetName,
 firstPageCount: first.count,
 hasMore: first.hasMore,
 nextBeforeRow: first.nextBeforeRow,
 secondPageCount: secondCount,
 sourceReadAt: first.sourceReadAt,
 result: result
 });
 });


 Logger.log(JSON.stringify(report, null, 2));
 return { success: true, readOnly: true, report: report };
}


function searchByName(q) {
 if (!q) return { success: false, error: "Query kosong" };
 const all = getAllStock("ALL");
 if (!all.success) return all;
 const qLow = q.toLowerCase();
 const found = all.items.filter(function(i) {
 return String(i.nama || "").toLowerCase().includes(qLow) || String(i.kode || "").toLowerCase().includes(qLow);
 });
 return { success: true, count: found.length, items: found };
}




// ============================================================
// 10. AUDIT LOG [V6.0] + FORMAT TABEL PERSISTEN
// ============================================================
function ensureOperationalHeaderLayout_(sheet, expectedHeaders) {
 if (!sheet || !expectedHeaders || !expectedHeaders.length) return;
 const cols = expectedHeaders.length;
 if (sheet.getMaxColumns() < cols) sheet.insertColumnsAfter(sheet.getMaxColumns(), cols - sheet.getMaxColumns());
 if (sheet.getLastRow() < 1) return;


 const row1 = sheet.getRange(1, 1, 1, cols).getDisplayValues()[0].map(function(v) { return String(v || "").trim().toUpperCase(); });
 const row3 = sheet.getMaxRows() >= 3 ? sheet.getRange(3, 1, 1, cols).getDisplayValues()[0].map(function(v) { return String(v || "").trim().toUpperCase(); }) : [];
 const expected = expectedHeaders.map(function(v) { return String(v || "").trim().toUpperCase(); });
 const row1IsHeader = row1.join("|") === expected.join("|");
 const row3IsHeader = row3.join("|") === expected.join("|");


 // Migrasi aman: layout lama header row 1/data row 2+ -> title row 1, subtitle row 2, header row 3/data row 4+.
 if (row1IsHeader && !row3IsHeader) {
 sheet.insertRowsBefore(1, 2);
 }
}


function styleOperationalHeader_(sheet, lastCol, title, subtitle, headerValues) {
 if (!sheet) return;
 const cols = Math.max(lastCol || 1, headerValues ? headerValues.length : 1);
 if (sheet.getMaxColumns() < cols) sheet.insertColumnsAfter(sheet.getMaxColumns(), cols - sheet.getMaxColumns());


 sheet.getRange(1, 1, 2, cols).breakApart();
 sheet.getRange(1, 1, 1, cols).merge().setValue(title)
 .setFontWeight("bold").setFontSize(14).setFontColor("#FFFFFF")
 .setBackground(UI_PRIMARY).setHorizontalAlignment("left").setVerticalAlignment("middle");
 sheet.getRange(2, 1, 1, cols).merge().setValue(subtitle)
 .setFontWeight("bold").setFontSize(10).setFontColor(UI_TEXT)
 .setBackground(UI_PRIMARY_LIGHT).setHorizontalAlignment("left").setVerticalAlignment("middle")
 .setWrap(true);
 if (headerValues) {
 sheet.getRange(OPS_HEADER_ROW, 1, 1, headerValues.length).setValues([headerValues])
 .setFontWeight("bold").setFontSize(10).setFontColor("#FFFFFF")
 .setBackground(UI_PRIMARY).setHorizontalAlignment("center").setVerticalAlignment("middle")
 .setWrap(true).setBorder(true, true, true, true, true, true, UI_BORDER, SpreadsheetApp.BorderStyle.SOLID);
 }
 sheet.setRowHeight(1, 28);
 sheet.setRowHeight(2, 24);
 sheet.setRowHeight(OPS_HEADER_ROW, 28);
 sheet.setFrozenRows(OPS_HEADER_ROW);
}


function applyTableBodyStyle_(sheet, startRow, rowCount, colCount, numberFormatColumns) {
 if (!sheet || rowCount <= 0) return;
 const range = sheet.getRange(startRow, 1, rowCount, colCount);
 range.setFontColor(UI_TEXT).setVerticalAlignment("middle")
 .setBorder(true, true, true, true, true, true, UI_BORDER, SpreadsheetApp.BorderStyle.SOLID);
 for (let i = 0; i < rowCount; i++) {
 sheet.getRange(startRow + i, 1, 1, colCount).setBackground(i % 2 === 0 ? UI_ROW_ALT : "#FFFFFF");
 }
 if (numberFormatColumns) numberFormatColumns();
}


function formatConfigSheet_(sheet) {
 if (!sheet) return;
 styleOperationalHeader_(sheet, 2, APP_TITLE, "Konfigurasi sistem • periode aktif • parameter sinkronisasi • update terakhir", ["KEY", "VALUE"]);
 const rows = Math.max(0, sheet.getLastRow() - OPS_HEADER_ROW);
 if (rows) {
 applyTableBodyStyle_(sheet, OPS_DATA_START_ROW, rows, 2);
 sheet.getRange(OPS_DATA_START_ROW, 1, rows, 1).setFontWeight("bold").setHorizontalAlignment("left");
 sheet.getRange(OPS_DATA_START_ROW, 2, rows, 1).setHorizontalAlignment("center");
 }
 sheet.setColumnWidth(1, 210);
 sheet.setColumnWidth(2, 360);
 try { if (sheet.getFilter()) sheet.getFilter().remove(); } catch (e) {}
 if (sheet.getLastRow() >= OPS_HEADER_ROW) sheet.getRange(OPS_HEADER_ROW, 1, Math.max(1, sheet.getLastRow() - OPS_HEADER_ROW + 1), 2).createFilter();
}


function formatSystemLogSheet_(sheet) {
 if (!sheet) return;
 const headers = ["Timestamp", "TransactionID", "Aksi/Action", "Status", "Rincian/Details", "Pesan Error"];
 ensureOperationalHeaderLayout_(sheet, headers);
 styleOperationalHeader_(sheet, 6, "SYSTEM LOG — GUDANGAI 69", "Audit transaksi • status write • detail teknis • arsip otomatis", headers);
 const rows = Math.max(0, sheet.getLastRow() - OPS_HEADER_ROW);
 if (rows) {
 applyTableBodyStyle_(sheet, OPS_DATA_START_ROW, rows, 6);
 sheet.getRange(OPS_DATA_START_ROW, 1, rows, 4).setHorizontalAlignment("center");
 sheet.getRange(OPS_DATA_START_ROW, 5, rows, 2).setHorizontalAlignment("left").setWrap(true);
 }
 sheet.setColumnWidth(1, 145); sheet.setColumnWidth(2, 105); sheet.setColumnWidth(3, 145);
 sheet.setColumnWidth(4, 90); sheet.setColumnWidth(5, 300); sheet.setColumnWidth(6, 220);
 try { if (sheet.getFilter()) sheet.getFilter().remove(); } catch (e) {}
 if (sheet.getLastRow() >= OPS_HEADER_ROW) sheet.getRange(OPS_HEADER_ROW, 1, Math.max(1, sheet.getLastRow() - OPS_HEADER_ROW + 1), 6).createFilter();
}


function formatDailySnapshotsSheet_(sheet) {
 if (!sheet) return;
 const headers = ["Tanggal", "Total Item", "Stabil", "Kritis", "Waspada", "Total Stok", "Catatan"];
 ensureOperationalHeaderLayout_(sheet, headers);
 styleOperationalHeader_(sheet, 7, "DAILY SNAPSHOTS — GUDANGAI 69", "Ringkasan stok harian • snapshot otomatis • histori tidak dihapus", headers);
 const rows = Math.max(0, sheet.getLastRow() - OPS_HEADER_ROW);
 if (rows) {
 applyTableBodyStyle_(sheet, OPS_DATA_START_ROW, rows, 7);
 sheet.getRange(OPS_DATA_START_ROW, 1, rows, 1).setNumberFormat("yyyy-mm-dd").setHorizontalAlignment("center");
 sheet.getRange(OPS_DATA_START_ROW, 2, rows, 5).setNumberFormat("#,##0").setHorizontalAlignment("center");
 sheet.getRange(OPS_DATA_START_ROW, 7, rows, 1).setHorizontalAlignment("left").setWrap(true);
 }
 sheet.setColumnWidth(1, 110); sheet.setColumnWidth(2, 105); sheet.setColumnWidth(3, 90);
 sheet.setColumnWidth(4, 90); sheet.setColumnWidth(5, 90); sheet.setColumnWidth(6, 110); sheet.setColumnWidth(7, 200);
 try { if (sheet.getFilter()) sheet.getFilter().remove(); } catch (e) {}
 if (sheet.getLastRow() >= OPS_HEADER_ROW) sheet.getRange(OPS_HEADER_ROW, 1, Math.max(1, sheet.getLastRow() - OPS_HEADER_ROW + 1), 7).createFilter();
}


function formatIdempotencyLedgerSheet_(sheet) {
 if (!sheet) return;
 ensureOperationalHeaderLayout_(sheet, IDEMPOTENCY_HEADERS);
 styleOperationalHeader_(sheet, IDEMPOTENCY_HEADERS.length, "RIWAYAT TRANSAKSI — GUDANGAI 69", "Semua transaksi Masuk • Keluar • Rusak • PO • waktu server • status tulis • anti-double-write", IDEMPOTENCY_HEADERS);
 const rows = Math.max(0, sheet.getLastRow() - OPS_HEADER_ROW);
 if (rows) {
 applyTableBodyStyle_(sheet, OPS_DATA_START_ROW, rows, IDEMPOTENCY_HEADERS.length);
 sheet.getRange(OPS_DATA_START_ROW, 1, rows, 2).setHorizontalAlignment("center");
 sheet.getRange(OPS_DATA_START_ROW, 3, rows, 13).setHorizontalAlignment("center").setWrap(false);
 sheet.getRange(OPS_DATA_START_ROW, 17, rows, 1).setHorizontalAlignment("left").setWrap(true);
 sheet.getRange(OPS_DATA_START_ROW, 18, rows, 1).setHorizontalAlignment("center");
 sheet.getRange(OPS_DATA_START_ROW, 19, rows, 1).setHorizontalAlignment("left");
 sheet.getRange(OPS_DATA_START_ROW, 20, rows, 1).setHorizontalAlignment("center");
 sheet.getRange(OPS_DATA_START_ROW, 21, rows, 1).setHorizontalAlignment("left").setWrap(true);
 }
 const widths = [130,130,125,110,125,110,115,110,75,105,75,100,100,60,85,95,260,80,220,70,240];
 widths.forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
 try { if (sheet.getFilter()) sheet.getFilter().remove(); } catch (e) {}
 if (sheet.getLastRow() >= OPS_HEADER_ROW) sheet.getRange(OPS_HEADER_ROW, 1, Math.max(1, sheet.getLastRow() - OPS_HEADER_ROW + 1), IDEMPOTENCY_HEADERS.length).createFilter();
}


function formatOperationalSheets_() {
 const ss = getSS();
 formatConfigSheet_(ss.getSheetByName(CONFIG_SHEET_NAME));
 formatSystemLogSheet_(ss.getSheetByName("System Log"));
 formatDailySnapshotsSheet_(ss.getSheetByName("Daily Snapshots"));
 formatIdempotencyLedgerSheet_(findRiwayatSheet_());
 const logSheets = ss.getSheets().filter(function(sheet) { return sheet.getName().indexOf("System Log Archive ") === 0; });
 logSheets.forEach(formatSystemLogSheet_);
}


function shortId_(value) {
 const s = String(value || "").trim();
 if (!s) return "";
 if (s.length <= 10) return s;
 return s.slice(0, 4) + "…" + s.slice(-5);
}


function writeAuditLogSecure(action, status, details, errorMsg, txId) {
 try {
 const ss = getSS();
 let logSheet = ss.getSheetByName("System Log");
 if (!logSheet) {
 logSheet = ss.insertSheet("System Log");
 styleOperationalHeader_(logSheet, 6, "SYSTEM LOG — GUDANGAI 69", "Audit transaksi • status write • detail teknis • arsip otomatis", ["Timestamp", "TransactionID", "Aksi/Action", "Status", "Rincian/Details", "Pesan Error"]);
 }
 const detailStr = redactSensitiveString_((typeof details === "object") ? JSON.stringify(details) : String(details || ""));
 logSheet.getRange(Math.max(OPS_DATA_START_ROW, logSheet.getLastRow() + 1), 1, 1, 6).setValues([[
 Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd HH:mm:ss"),
 shortId_(txId), action, status, detailStr.substring(0, 900), String(errorMsg || "").substring(0, 700)
 ]]);
 // Formatting hanya dilakukan saat setup/maintenance, bukan setiap transaksi.
 maybeArchiveAuditLog();
 } catch (logErr) {
 console.error("writeAuditLogSecure gagal: " + logErr.message);
 }
}


function maybeArchiveAuditLog() {
 try {
 const ss = getSS();
 const logSheet = ss.getSheetByName("System Log");
 if (!logSheet) return;
 const rowCount = logSheet.getLastRow();
 if (rowCount < AUDIT_LOG_ARCHIVE_THRESHOLD) return;
 const archiveName = "System Log Archive " + Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM");
 let archiveSheet = ss.getSheetByName(archiveName);
 if (!archiveSheet) archiveSheet = ss.insertSheet(archiveName);
 const dataRange = logSheet.getRange(1, 1, rowCount, 6).getValues();
 archiveSheet.getRange(archiveSheet.getLastRow() + 1, 1, dataRange.length, 6).setValues(dataRange);
 formatSystemLogSheet_(archiveSheet);
 logSheet.clear();
 formatSystemLogSheet_(logSheet);
 } catch (e) { console.error("maybeArchiveAuditLog error: " + e.message); }
}




function redactSensitiveString_(value) {
 return String(value || "").replace(/("?(?:secret|apiSecret|api_secret|token|authorization)"?\s*:\s*")[^"]*(")/gi, "$1[REDACTED]$2");
}


// ============================================================
// 11. ERROR EMAIL WITH COOLDOWN [V6.0]
// ============================================================
function sendErrorEmailWithCooldown(location, error, body) {
 try {
 const cache = CacheService.getScriptCache();
 const bodyObj = (body && typeof body === "object") ? body : {};
 const identity = [bodyObj.transactionId || bodyObj.nonce || "", bodyObj.sheet || location, bodyObj.kodeBarang || "", bodyObj.qty == null ? "" : bodyObj.qty, bodyObj.tanggal || ""].join("|");
 const cooldownKey = ("errorEmail_" + location + "_" + identity).replace(/[^A-Za-z0-9_:-]/g, "_").substring(0, 240);
 const durableKey = ("emailSent_" + location + "_" + identity).replace(/[^A-Za-z0-9_:-]/g, "_").substring(0, 240);
 const props = PropertiesService.getScriptProperties();
 const sentAt = Number(props.getProperty(durableKey) || 0);
 if ((sentAt && Date.now() - sentAt < 24 * 60 * 60 * 1000) || cache.get(cooldownKey)) return;


 const bodyStr = redactSensitiveString_((typeof body === "object") ? JSON.stringify(body, null, 2) : String(body || ""));
 const errStack = (error && error.stack) ? error.stack : (error ? error.message : "Unknown error");


 MailApp.sendEmail({
 to: ADMIN_EMAIL,
 subject: "[GudangAI ERROR] " + location,
 body: "Lokasi: " + location + "\n\nError:\n" + errStack + "\n\nBody:\n" + bodyStr.substring(0, 3000)
 });
 props.setProperty(durableKey, String(Date.now()));
 cache.put(cooldownKey, "sent", Math.floor(COOLDOWN_EMAIL_MS / 1000));
 } catch (mailErr) {
 console.error("sendErrorEmailWithCooldown gagal: " + mailErr.message);
 }
}


// Compatibility alias retained from V6.4.4 SHORTAGE HOLD QTY 0.
// It delegates to the cooldown-safe implementation so errors cannot spam email.
// Header lookup helper retained for legacy agents and sheet utilities.
// ============================================================
// 12. SYNC DIVISION STOCK [V6.2]
// ============================================================
/**
 * Sinkronisasi ringan Data Stok Per Divisi — hanya memperbarui kolom Sisa Stok
 * dari Stock CV/PT tanpa rebuild struktur tabel. Dipanggil setelah transaksi sukses
 * agar sheet selalu real-time.
 */


/**
 * Membaca sumber stok khusus DIVISI BAHAN BAKU.
 *
 * HARD RULE:
 * - Bahan Baku TIDAK lagi mengambil Sisa Stok dari Stock CV / Stock PT.
 * - Sumber tunggal Sisa Stok Bahan Baku = sheet "Stock Bahan Baku".
 * - Pembacaan header dibuat dinamis agar tidak mengunci posisi kolom.
 * - Fungsi ini READ-ONLY terhadap sheet sumber.
 */
function getBahanBakuStockMap_() {
 const ss = getSS();
 const sh = ss.getSheetByName("Stock Bahan Baku");
 if (!sh) return { success: false, error: 'Sheet "Stock Bahan Baku" tidak ditemukan', map: {}, count: 0, codes: [], items: [] };
 const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
 if (lastRow < 2 || lastCol < 1) return { success: false, error: 'Sheet "Stock Bahan Baku" kosong', map: {}, count: 0, codes: [], items: [] };


 const top = sh.getRange(1, 1, Math.min(8, lastRow), lastCol).getValues();
 let headerRow = -1, headers = [], idxKode = -1, idxStock = -1;
 for (let r = 0; r < top.length; r++) {
 const h = top[r].map(function(v) { return String(v || "").toLowerCase().trim(); });
 const k = h.findIndex(function(v) { return v.indexOf("kode") >= 0; });
 const st = h.findIndex(function(v) {
 return v.indexOf("stock akhir") >= 0 || v.indexOf("stok akhir") >= 0 || v.indexOf("sisa stock") >= 0 || v.indexOf("sisa stok") >= 0 || v === "sisa";
 });
 if (k >= 0 && st >= 0) { headerRow = r + 1; headers = h; idxKode = k; idxStock = st; break; }
 }
 if (headerRow < 0) return { success: false, error: 'Header "Kode" dan "Stock Akhir/Sisa Stock" tidak ditemukan di "Stock Bahan Baku"', map: {}, count: 0, codes: [], items: [] };


 const findCol = function(patterns) { return headers.findIndex(function(h) { return patterns.some(function(p) { return h.indexOf(p) >= 0; }); }); };
 const idxNama = findCol(["nama barang", "nama"]), idxSatuan = findCol(["satuan"]);
 const idxAman = findCol(["stock aman", "stok aman", "minimum"]);
 const idxValue = findCol(["stock value", "nilai stok", "nilai stock", "value"]);
 const idxSize = findCol(["size", "ukuran"]), idxEntitas = findCol(["entitas", "entity"]);
 const rows = sh.getRange(headerRow + 1, 1, Math.max(0, lastRow - headerRow), lastCol).getValues();
 const map = Object.create(null), byCode = Object.create(null);
 rows.forEach(function(row) {
 const kode = String(row[idxKode] || "").trim();
 if (!kode || /^total\b/i.test(kode) || /^kode\b/i.test(kode)) return;
 const raw = row[idxStock], rawText = String(raw == null ? "" : raw).trim();
 if (rawText && !/[0-9]/.test(rawText)) return;
 const stock = rawText ? toNumber_(raw) : 0;
 const upper = kode.toUpperCase();
 let entitas = "";
 if (/^BBCV[-_]/.test(upper) || /^CV[-_]/.test(upper)) entitas = "CV";
 else if (/^BBPT[-_]/.test(upper) || /^(PT|WK|MM)[-_]/.test(upper)) entitas = "PT";
 else if (idxEntitas >= 0) {
 const e = String(row[idxEntitas] || "").trim().toUpperCase();
 if (e === "CV" || e === "PT") entitas = e;
 }
 const item = {
 kode: kode, nama: idxNama >= 0 ? String(row[idxNama] || "").trim() : "",
 satuan: idxSatuan >= 0 ? String(row[idxSatuan] || "").trim() : "",
 stockAkhir: clampStockToZero_(stock), stockAman: idxAman >= 0 ? toNumber_(row[idxAman]) : 0,
 divisi: "BAHAN BAKU", entitas: entitas
 };
 if (idxValue >= 0) item.stockValue = toNumber_(row[idxValue]);
 if (idxSize >= 0) item.size = String(row[idxSize] || "").trim();
 map[kode] = item.stockAkhir; byCode[kode] = item;
 });
 const items = Object.keys(byCode).map(function(k) { return byCode[k]; });
 const codes = Object.keys(byCode);
 return { success: true, sheet: "Stock Bahan Baku", headerRow: headerRow, count: items.length, codes: codes, map: map, items: items };
}


/**
 * Menggabungkan source stok:
 * - CV/PT tetap dari Stock CV + Stock PT.
 * - Kode BAHAN BAKU selalu dioverride dari Stock Bahan Baku.
 */
function applyBahanBakuStockSource_(stockMap) {
 const bb = getBahanBakuStockMap_();
 if (!bb.success) return bb;


 Object.keys(bb.map).forEach(function(kode) {
 stockMap[kode] = bb.map[kode];
 });


 return bb;
}


function syncDivisionStockLightweight_() {
 const ss = getSS();
 const dest = ss.getSheetByName("Data Stok Per Divisi");
 if (!dest || dest.getLastRow() < 5) {
 // Belum pernah di-build; bangun penuh sekali.
 return syncDivisionStock({ force: true });
 }


 // Sumber default tetap Stock CV/PT untuk seluruh divisi selain BAHAN BAKU.
 const stockMap = {};
 ["Stock CV", "Stock PT"].forEach(function(name) {
 const sh = ss.getSheetByName(name);
 if (!sh || sh.getLastRow() < 4) return;
 const lastCol = sh.getLastColumn();
 const hdr = sh.getRange(3, 1, 1, lastCol).getValues()[0].map(function(h) { return String(h).toLowerCase().trim(); });
 const cK = hdr.findIndex(function(h) { return h.indexOf("kode") >= 0; });
 const cA = hdr.findIndex(function(h) { return h.indexOf("stock akhir") >= 0; });
 if (cK < 0 || cA < 0) return;
 const rows = sh.getRange(4, 1, sh.getLastRow() - 3, lastCol).getValues();
 rows.forEach(function(row) {
 const k = String(row[cK] || "").trim();
 if (k && !/^Total/i.test(k)) stockMap[k] = clampStockToZero_(row[cA]);
 });
 });


 // HARD RULE: BAHAN BAKU mengambil stok hanya dari Stock Bahan Baku.
 // Bila source baru tidak valid, jangan menimpa Data Stok Per Divisi dengan data CV/PT.
 const bbSource = applyBahanBakuStockSource_(stockMap);
 if (!bbSource.success) {
 console.error("Sumber Stock Bahan Baku tidak valid: " + bbSource.error);
 return { success: false, error: bbSource.error, mode: "BAHAN_BAKU_SOURCE_REQUIRED" };
 }


 // Scan area Data Stok Per Divisi: kolom B = Kode, kolom F = Sisa Stok (layout 7 kolom).
 const last = Math.min(dest.getLastRow(), 5000);
 if (last < 5) return { success: false, error: "Layout divisi kosong" };
 const data = dest.getRange(1, 1, last, 7).getValues();
 const updates = [];
 for (let i = 0; i < data.length; i++) {
 const kode = String(data[i][1] || "").trim();
 if (!kode || kode === "Kode Barang" || /^DIVISI/i.test(String(data[i][0] || "")) || /^TOTAL/i.test(String(data[i][0] || "")) || /^No$/i.test(String(data[i][0] || ""))) continue;
 if (Object.prototype.hasOwnProperty.call(stockMap, kode)) {
 const current = Number(data[i][5]);
 const next = stockMap[kode];
 if (current !== next) updates.push({ row: i + 1, value: next });
 }
 }


 updates.forEach(function(u) {
 dest.getRange(u.row, 6).setValue(u.value);
 });


 // Satu sumber timestamp: Data Stok Per Divisi!A2 dengan format Update terakhir.
 // Stempel dilakukan SETELAH perubahan Sisa Stok agar tidak tertimpa format lama.
 updateLastUpdateTimestamp();
 clearDataDirty_();
 return {
 success: true,
 updatedCells: updates.length,
 bahanBakuCount: bbSource.count,
 bahanBakuSource: "Stock Bahan Baku",
 mode: "lightweight",
 message: updates.length + " sel Sisa Stok diperbarui real-time."
 };
}


/**
 * Hapus chart Dashboard berdasarkan judul agar tidak menumpuk.
 */
function removeChartByTitle_(sheet, chartTitle) {
 if (!sheet) return;
 try {
 const charts = sheet.getCharts() || [];
 const target = String(chartTitle || "").trim().toLowerCase();
 charts.forEach(function(chart) {
 try {
 const opts = chart.getOptions();
 const title = String((opts && (opts.get("title") || opts.title)) || "").trim().toLowerCase();
 if (title === target || (target && title.indexOf(target) >= 0)) {
 sheet.removeChart(chart);
 }
 } catch (e) {
 // Fallback: hapus semua chart di area yang sama jika opsi tidak terbaca.
 }
 });
 } catch (err) {
 console.error("removeChartByTitle_ gagal: " + err.message);
 }
}


function syncDivisionStock(options) {
 options = options || {};
 const ss = getSS();
 const src = ss.getSheetByName("Stock awal");
 const dest = ss.getSheetByName("Data Stok Per Divisi");
 if (!src || !dest) return { success: false, error: "Sheet Stock awal / Data Stok Per Divisi tidak ditemukan" };


 const data = src.getDataRange().getValues();
 if (data.length < 2) return { success: false, error: "Stock awal kosong" };
 const header = data[0].map(h => String(h).toLowerCase().trim());
 const idxKode = header.findIndex(h => h.includes("kode"));
 const idxNama = header.findIndex(h => h.includes("nama"));
 const idxSatuan = header.findIndex(h => h.includes("satuan"));
 const idxDivisi = header.findIndex(h => h.includes("divisi"));
 if (idxKode === -1 || idxDivisi === -1) return { success: false, error: "Header Stock awal tidak lengkap" };


 // Default source: Stock CV/PT. Hanya BAHAN BAKU dioverride oleh source baru.
 const stockMap = {};
 ["Stock CV", "Stock PT"].forEach(name => {
 const sh = ss.getSheetByName(name);
 if (!sh || sh.getLastRow() < 4) return;
 const lastCol = sh.getLastColumn();
 const hdr = sh.getRange(3, 1, 1, lastCol).getValues()[0].map(h => String(h).toLowerCase().trim());
 const cK = hdr.findIndex(h => h.includes("kode"));
 const cA = hdr.findIndex(h => h.includes("stock akhir"));
 if (cK < 0 || cA < 0) return;
 const rows = sh.getRange(4, 1, sh.getLastRow() - 3, lastCol).getValues();
 rows.forEach(row => {
 const k = String(row[cK] || "").trim();
 if (k && !/^Total/i.test(k)) stockMap[k] = clampStockToZero_(row[cA]);
 });
 });


 const bbSource = applyBahanBakuStockSource_(stockMap);
 if (!bbSource.success) {
 return { success: false, error: bbSource.error, mode: "BAHAN_BAKU_SOURCE_REQUIRED" };
 }


 const groups = { "DAPUR 1":[], "DAPUR 2":[], "MIE":[], "PACKING":[], "CS":[], "BAHAN BAKU":[], "REKANAN":[] };
 for (let i = 1; i < data.length; i++) {
 const row = data[i];
 const kode = String(row[idxKode] || "").trim();
 if (!kode) continue;
 let div = String(row[idxDivisi] || "").trim().toUpperCase();
 if (kode.startsWith("BBCV-") || kode.startsWith("BBPT-")) div = "BAHAN BAKU";
 if (!groups[div]) continue;
 groups[div].push([
 kode,
 idxNama !== -1 ? row[idxNama] : "",
 idxSatuan !== -1 ? row[idxSatuan] : "",
 div,
 stockMap[kode] !== undefined ? stockMap[kode] : 0,
 div === "CS" ? (SIZE_MAP_CS[kode] || "") : ""
 ]);
 }


 const order = ["DAPUR 1","DAPUR 2","MIE","PACKING","CS","BAHAN BAKU","REKANAN"];
 const out = [
 ["TABEL DATA STOK PER DIVISI — V6.5 OPTIMIZED", "", "", "", "", "", ""],
 ["Sisa Stok = Stock Akhir CV/PT; BAHAN BAKU = Stock Bahan Baku | Update terakhir: " + Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd HH:mm:ss"), "", "", "", "", "", ""]
 ];
 order.forEach(div => {
 const items = groups[div] || [];
 out.push(["DIVISI : " + div, "", "", "", "", "", ""]);
 out.push(["TOTAL PRODUK : " + items.length + " ITEM", "", "", "", "", "", ""]);
 out.push(div === "CS" ? ["No","Kode Barang","Nama Barang","Satuan","Divisi","Sisa Stok","Size"] : ["No","Kode Barang","Nama Barang","Satuan","Divisi","Sisa Stok","Keterangan"]);
 items.forEach((item, idx) => out.push([idx + 1].concat(item)));
 out.push(["","","","","","",""]);
 });


 const neededRows = Math.max(out.length, 4);
 if (dest.getMaxRows() < neededRows) dest.insertRowsAfter(dest.getMaxRows(), neededRows - dest.getMaxRows());
 if (dest.getMaxColumns() < 7) dest.insertColumnsAfter(dest.getMaxColumns(), 7 - dest.getMaxColumns());


 const oldRows = Math.max(neededRows, Math.min(dest.getLastRow(), 5000));
 try { dest.getRange(1, 1, oldRows, 7).breakApart(); } catch (e) {}
 dest.getRange(1, 1, oldRows, 7).clearContent();
 dest.getRange(1, 1, out.length, 7).setValues(out);
 dest.getRange(1, 1, 1, 7).merge().setFontWeight("bold").setFontSize(14);
 dest.getRange(2, 1, 1, 7).merge().setFontStyle("italic").setFontSize(9);


 let r = 3;
 order.forEach(div => {
 const count = (groups[div] || []).length;
 dest.getRange(r, 1, 1, 7).merge().setFontWeight("bold"); r += 2;
 dest.getRange(r, 1, 1, 7).setFontWeight("bold"); r += 1 + count + 1;
 });
 dest.setFrozenRows(3);
 updateLastUpdateTimestamp();


 const total = order.reduce((sum,d) => sum + (groups[d]||[]).length, 0);
 clearDataDirty_();
 return {
 success: true,
 total: total,
 bahanBakuCount: bbSource.count,
 bahanBakuSource: "Stock Bahan Baku",
 message: total + " item disinkronisasi tanpa rebuild struktur global."
 };
}




// ============================================================
// 13. DAILY SNAPSHOT + DASHBOARD [V6.2]
// ============================================================
function logDailySnapshot() {
 const ss = getSS();
 let snapSheet = ss.getSheetByName("Daily Snapshots");
 if (!snapSheet) snapSheet = ss.insertSheet("Daily Snapshots");
 if (snapSheet.getLastRow() < OPS_HEADER_ROW) formatDailySnapshotsSheet_(snapSheet);


 const all = getAllStock("ALL");
 if (!all.success) return;
 let stabil = 0, kritis = 0, waspada = 0, totalStok = 0;
 all.items.forEach(function(i) {
 const akhir = Number(i.stockAkhir) || 0;
 const aman = Number(i.stockAman) || 0;
 totalStok += akhir;
 if (aman <= 0) { stabil++; return; }
 const pct = (akhir / aman) * 100;
 if (pct <= 30) kritis++; else if (pct <= 60) waspada++; else stabil++;
 });


 const row = Math.max(OPS_DATA_START_ROW, snapSheet.getLastRow() + 1);
 snapSheet.getRange(row, 1, 1, 7).setValues([[
 Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd"),
 all.count, stabil, kritis, waspada, totalStok, "Auto V6.3"
 ]]);
 snapSheet.getRange(row, 1, 1, 7).setFontColor(UI_TEXT).setVerticalAlignment("middle")
 .setBorder(true, true, true, true, true, true, UI_BORDER, SpreadsheetApp.BorderStyle.SOLID)
 .setBackground((row - OPS_DATA_START_ROW) % 2 === 0 ? UI_ROW_ALT : "#FFFFFF");
 snapSheet.getRange(row, 1).setNumberFormat("yyyy-mm-dd").setHorizontalAlignment("center");
 snapSheet.getRange(row, 2, 1, 5).setNumberFormat("#,##0").setHorizontalAlignment("center");
 snapSheet.getRange(row, 7).setHorizontalAlignment("left").setWrap(true);
}


function updateLastUpdateTimestamp() {
 try {
 const now = new Date();
 const props = PropertiesService.getScriptProperties();
 const formatted = Utilities.formatDate(now, TIMEZONE, "yyyy-MM-dd HH:mm:ss");
 props.setProperty("LAST_UPDATE", formatted);
 props.setProperty(LAST_UPDATE_ISO_KEY, now.toISOString());
 // Stempel waktu tampil di bagian atas sheet operasional (real-time).
 try { stampVisibleUpdateTimestamp_(formatted); } catch (stampErr) {
 console.error("stampVisibleUpdateTimestamp_ gagal: " + stampErr.message);
 }
 } catch(e) {}
}


/**
 * Menulis "Update terakhir: ..." di baris 2 (atau area subtitle) pada sheet kunci.
 * Dipanggil setiap ada perubahan data agar waktu di bagian atas selalu mutakhir.
 */
function stampVisibleUpdateTimestamp_(formatted) {
 const ss = getSS();
 const stamp = "Update terakhir: " + (formatted || Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd HH:mm:ss"));
 const targets = [
 { name: "Dashboard", range: "A2" },
 { name: "Data Stok Per Divisi", range: "A2" },
 { name: "Config", range: null },
 { name: "purchase order", range: null },
 { name: "Stock CV", range: null },
 { name: "Stock PT", range: null },
 { name: "Barang masuk", range: null },
 { name: "Barang keluar", range: null },
 { name: "Barang Rusak", range: null }
 ];
 targets.forEach(function(t) {
 try {
 const sh = ss.getSheetByName(t.name);
 if (!sh) return;
 if (t.name === "Dashboard") {
 // Dashboard A2 sudah digabung; isi ulang dengan prefix pantauan + waktu.
 const current = String(sh.getRange("A2").getDisplayValue() || "");
 if (current.indexOf("Update:") >= 0 || current.indexOf("Update terakhir") >= 0) {
 sh.getRange("A2").setValue("Pantauan Stok & Aktivitas — Real Time | " + stamp);
 } else {
 sh.getRange("A2").setValue("Pantauan Stok & Aktivitas — Real Time | " + stamp);
 }
 return;
 }
 if (t.name === "Data Stok Per Divisi") {
 // Baris 2 sudah berisi subtitle; ganti dengan stamp real-time.
 const row2 = sh.getRange(2, 1);
 row2.setValue("Sisa Stok = Stock Akhir CV/PT | " + stamp);
 return;
 }
 if (t.name === "Config") {
 // Config row 2 subtitle
 try {
 const r2 = sh.getRange(2, 1);
 const base = "Konfigurasi sistem • periode aktif • parameter sinkronisasi • " + stamp;
 r2.setValue(base);
 } catch (e) {}
 return;
 }
 // Sheet transaksi / master: tulis di pojok kanan atas jika kolom tersedia, atau baris 1 kolom terakhir.
 // Hindari menimpa header data. Gunakan catatan di Script Properties saja untuk sheet yang dilindungi.
 // Untuk sheet operasional dengan layout title row 1-2, update subtitle bila ada.
 } catch (e) {}
 });
}


function readDivisionSheetUpdateTimestamp_() {
 try {
 const sh = getSS().getSheetByName("Data Stok Per Divisi");
 if (!sh || sh.getLastRow() < 2) return "";
 const label = String(sh.getRange("A2").getDisplayValue() || "").trim();
 const match = label.match(/Update terakhir:\s*(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})/i);
 return match ? match[1] : "";
 } catch (e) {
 console.error("Gagal membaca timestamp Data Stok Per Divisi: " + e.message);
 return "";
 }
}


function getLastUpdateTimestamp() {
 return readDivisionSheetUpdateTimestamp_() || "N/A";
}


function classifyDashboardStock_(stockAkhir, stockAman) {
 // Dashboard/UI contract: absolute stock bands. PO recommendation tetap memakai Stock Aman dinamis.
 const s = Number(stockAkhir) || 0;
 if (s < 10) return "kritis";
 if (s < 20) return "waspada";
 return "aman";
}


function nowWIB_() {
 return Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd'T'HH:mm:ssXXX");
}


function readDashboardLiveSummary_() {
 const ss = getSS(), sh = ss && ss.getSheetByName("Dashboard Live");
 if (!sh) return null;
 const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
 if (lastRow < 2 || lastCol < 2) return null;
 const v = sh.getRange(1, 1, lastRow, lastCol).getDisplayValues();
 let top = null, divFound = false;
 const div = [];
 for (let i = 0; i < v.length; i++) {
 const row = v[i].map(function(c) { return String(c || "").trim().toUpperCase().replace(/\s+/g, " "); });
 if (row[0] === "TOTAL ITEM" && v[i + 1]) {
 const n = v[i + 1].map(toNumber_);
 top = { totalItem: n[0], aman: n[1], waspada: n[2], kritis: n[3], totalSisaStok: n[4], poBelumSelesai: n[5] };
 }
 if (!divFound && row[0] === "DIVISI" && row[1] === "TOTAL ITEM") {
 divFound = true;
 for (let j = i + 1; j < v.length; j++) {
 const nama = String(v[j][0] || "").trim();
 if (!nama || /^TOTAL\b/i.test(nama)) break;
 div.push({ divisi: nama, total: toNumber_(v[j][1]), aman: toNumber_(v[j][2]), waspada: toNumber_(v[j][3]), kritis: toNumber_(v[j][4]) });
 }
 }
 }
 if (!top || !div.length) return null;
 const statusTotal = top.aman + top.waspada + top.kritis;
 const divisionTotals = div.reduce(function(sum, item) {
 sum.total += item.total;
 sum.aman += item.aman;
 sum.waspada += item.waspada;
 sum.kritis += item.kritis;
 if (item.total !== item.aman + item.waspada + item.kritis) sum.invalidRows++;
 return sum;
 }, { total: 0, aman: 0, waspada: 0, kritis: 0, invalidRows: 0 });
 if (!Number.isFinite(top.totalItem) || top.totalItem <= 0 ||
 statusTotal !== top.totalItem || divisionTotals.total !== top.totalItem ||
 divisionTotals.aman !== top.aman || divisionTotals.waspada !== top.waspada ||
 divisionTotals.kritis !== top.kritis || divisionTotals.invalidRows > 0) {
 console.error("Dashboard Live tidak konsisten: total=" + top.totalItem +
 ", status=" + statusTotal + ", divisi=" + divisionTotals.total +
 ", statusDivisi=" + [divisionTotals.aman, divisionTotals.waspada, divisionTotals.kritis].join("/"));
 return null;
 }
 return { success: true, sumber: "Dashboard Live", diambilPada: nowWIB_(), summary: top, statusPerDivisi: div };
}
function attachHoldRoutingFields_(res, keterangan, options) {
 if (!res || typeof res !== "object") return res;
 options = options || {};
 const ketUpper = String(keterangan || res.keterangan || "").toUpperCase();
 const isHold = res.shortage === true ||
 ketUpper.indexOf("HOLD") >= 0 ||
 String(res.stockPolicy || "").toUpperCase().indexOf("HOLD") >= 0;
 if (!isHold) return res;
 res.shortage = true;
 res.stockPolicy = "STOCK_KURANG_HOLD_QTY_0";
 res.syncState = "HOLD_MOVED_TO_MUTATION";
 res.routeTo = "MUTATION_RECOMMENDATION";
 res.isError = false;
 res.failed = false;
 if (!res.status || res.status === "FAILED" || res.status === "ERROR") {
 res.status = "APPLIED";
 }

 // Deterministic HOLD -> mutation pairing lookup (tanpa Agent AI)
 const targetCode = String(options.kode || res.kode || "").trim().toUpperCase();
 if (targetCode) {
 try {
 const pairedData = options.pairedData || (typeof readPairedCodesFromCombinedSheet_ === "function" ? readPairedCodesFromCombinedSheet_(options.ss) : null);
 const partnerByCode = (pairedData && pairedData.success && pairedData.partnerByCode) ? pairedData.partnerByCode : null;
 const donorCode = partnerByCode ? (partnerByCode[targetCode] || "") : "";
 const targetEntity = String(options.entitas || res.entitas || resolveMutationEntityFromCode_(targetCode) || "").trim().toUpperCase();
 const donorEntity = donorCode ? resolveMutationEntityFromCode_(donorCode) : "";
 const reqQty = Number(options.qty != null ? options.qty : (res.originalQty != null ? res.originalQty : 0)) || 0;
 const availQty = Math.max(0, Number(options.availableQty != null ? options.availableQty : 0) || 0);
 const kekuranganQty = reqQty > availQty ? (reqQty - availQty) : 0;

 if (!donorCode) {
 res.mutationRecommendation = {
 available: false,
 status: "NO_OFFICIAL_PAIR",
 kodePenerima: targetCode,
 keEntitas: targetEntity,
 kodePengirim: null,
 dariEntitas: null,
 kekuranganQty: kekuranganQty,
 requiresOperatorQty: true,
 recommendedBy: "RULE_STOK_GABUNGAN_H_I"
 };
 } else {
 const blockReason = getPairedBlockReason_(targetCode, donorCode);
 if (blockReason) {
 res.mutationRecommendation = {
 available: false,
 status: "BLOCKED_IDENTITY_REVIEW",
 reason: blockReason,
 kodePenerima: targetCode,
 keEntitas: targetEntity,
 kodePengirim: donorCode,
 dariEntitas: donorEntity,
 kekuranganQty: kekuranganQty,
 requiresOperatorQty: true,
 recommendedBy: "RULE_STOK_GABUNGAN_H_I"
 };
 } else {
 let donorStok = null;
 if (options.stockByCode && options.stockByCode[donorCode]) {
 donorStok = Number(options.stockByCode[donorCode].stockAkhir);
 }
 res.mutationRecommendation = {
 available: true,
 status: "PARTNER_AVAILABLE",
 kodePenerima: targetCode,
 keEntitas: targetEntity,
 kodePengirim: donorCode,
 dariEntitas: donorEntity,
 stokPengirim: (donorStok != null && isFinite(donorStok)) ? donorStok : null,
 kekuranganQty: kekuranganQty,
 defaultKeteranganKeluar: "Mutasi ke " + targetEntity,
 defaultKeteranganMasuk: "Mutasi dari " + donorEntity,
 requiresOperatorQty: true,
 recommendedBy: "RULE_STOK_GABUNGAN_H_I"
 };
 }
 }
 } catch (recErr) {
 console.error("attachHoldRoutingFields_ pairing lookup gagal: " + recErr.message);
 }
 }
 return res;
}

// ---------------------------------------------------------------------
// 2. PERGERAKAN 7 HARI DINAMIS (MASUK / KELUAR / RUSAK — RENTANG PENUH)
// ---------------------------------------------------------------------
function getMovement7Days_(ss) {
 const targetSS = ss || getSS();
 const now = new Date();
 const todayKey = Utilities.formatDate(now, TIMEZONE, "yyyy-MM-dd");
 const parts = todayKey.split("-").map(Number);
 const dayNames = ["MIN", "SEN", "SEL", "RAB", "KAM", "JUM", "SAB"];

 const dayKeys = [];
 const movement = Object.create(null);
 for (let d = 6; d >= 0; d--) {
 const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] - d, 12, 0, 0));
 const key = Utilities.formatDate(dt, "UTC", "yyyy-MM-dd");
 const dayLabel = dayNames[dt.getUTCDay()];
 dayKeys.push(key);
 movement[key] = {
 tanggal: key,
 label: dayLabel,
 shortDate: Utilities.formatDate(dt, "UTC", "dd/MM"),
 masuk: 0,
 keluar: 0,
 rusak: 0,
 rowsMasuk: 0,
 rowsKeluar: 0,
 rowsRusak: 0
 };
 }
 const minKey = dayKeys[0];
 const maxKey = dayKeys[dayKeys.length - 1];

 const sources = [
 ["Barang masuk", "masuk", "rowsMasuk"],
 ["Barang keluar", "keluar", "rowsKeluar"],
 ["Barang Rusak", "rusak", "rowsRusak"]
 ];
 sources.forEach(function(spec) {
 const sh = targetSS.getSheetByName(spec[0]);
 if (!sh) return;
 const lastRow = sh.getLastRow();
 if (lastRow < 4) return;
 // Baca seluruh baris transaksi kolom B..F (tanpa cap 90 atau 500 baris)
 const vals = sh.getRange(4, 2, lastRow - 3, 5).getValues();
 for (let i = 0; i < vals.length; i++) {
 const r = vals[i];
 const dateKey = normalizeTransactionDateKey_(r[0]);
 if (!dateKey || dateKey < minKey || dateKey > maxKey) continue;
 const bucket = movement[dateKey];
 if (!bucket) continue;
 const qty = Math.max(0, toNumber_(r[4]));
 bucket[spec[1]] += qty;
 bucket[spec[2]] += 1;
 }
 });

 return dayKeys.map(function(k) { return movement[k]; });
}

function getDashboardData() {
 const live = readDashboardLiveSummary_();
 if (!live || live.success !== true) return {
 success: false, code: "DASHBOARD_LIVE_SUMMARY_INVALID",
 error: "Ringkasan Dashboard Live tidak ditemukan atau tidak konsisten. Dashboard tidak memakai hitung ulang sebagai pengganti."
 };
 const all = getAllStock("ALL");
 if (!all || all.success !== true) return {
 success: false, code: all && all.code || "STOCK_SOURCE_UNAVAILABLE",
 error: all && all.error || "Gagal membaca sumber stok CV/PT/Bahan Baku."
 };
 if (Number(all.count) !== Number(live.summary.totalItem)) return {
 success: false, code: "DASHBOARD_STOCK_COUNT_MISMATCH",
 error: "Jumlah item sumber stok tidak sama dengan Dashboard Live. Data dashboard ditahan agar tidak menampilkan angka yang berbeda.",
 dashboardLiveTotal: live.summary.totalItem, stockSourceTotal: all.count, sources: all.sources || null
 };


 const kritisItems = [], totalStock = live.summary.totalSisaStok;
 let totalValueCV = 0, totalValuePT = 0;
 all.items.forEach(function(item) {
 const akhir = Number(item.stockAkhir) || 0, aman = Number(item.stockAman) || 0;
 const statusClass = classifyDashboardStock_(akhir, aman);
 if (item.entitas === "CV") totalValueCV += toNumber_(item.stockValue || item.nilaiStok || 0);
 else if (item.entitas === "PT") totalValuePT += toNumber_(item.stockValue || item.nilaiStok || 0);
 if (statusClass === "kritis") kritisItems.push({
 kode: item.kode, nama: item.nama, divisi: normalizeDivision_(item.divisi || "LAINNYA"),
 sisa: akhir, aman: aman, kurang: Math.max(0, aman - akhir), status: "KRITIS", entitas: item.entitas
 });
 });
 kritisItems.sort(function(a, b) { return b.kurang - a.kurang; });
 const activity = getTodayActivity_(), trend = getSevenDayTrend_(), movement7Days = getMovement7Days_(getSS()), po = getPOStatus_();
 const top = live.summary, total = top.totalItem;
 const status = { aman: top.aman, waspada: top.waspada, kritis: top.kritis };
 const sheetUpdatedAt = readDivisionSheetUpdateTimestamp_();
 return {
 success: true, generatedAt: new Date().toISOString(),
 sheetUpdatedAt: sheetUpdatedAt, lastUpdate: sheetUpdatedAt,
 dashboardReadAt: live.diambilPada,
 activeMonth: getActiveMonth(), sumberRingkasan: live.sumber,
 totalItem: total, totalItemAktif: total, jumlahItemSumber: all.count, totalStok: totalStock,
 aman: status.aman, stabil: status.aman, waspada: status.waspada, kritis: status.kritis,
 status: { aman: status.aman, waspada: status.waspada, kritis: status.kritis,
 percentages: { aman: percent_(status.aman, total), waspada: percent_(status.waspada, total), kritis: percent_(status.kritis, total) } },
 statusPerDivisi: live.statusPerDivisi, top10Kritis: kritisItems.slice(0, 10),
 aktivitasHariIni: activity, trend7Hari: trend, movement7Days: movement7Days, movement7DaysSource: "Barang masuk / Barang keluar / Barang Rusak (full range)", distribusiStatus: status,
 nilaiStok: { cv: totalValueCV, pt: totalValuePT, selisih: totalValueCV - totalValuePT },
 poBelumSelesaiDashboardLive: top.poBelumSelesai, statusPO: po
 };
}
function getDashboard() { return getDashboardData(); }


function toNumber_(v) {
 if (typeof v === "number") return isFinite(v) ? v : 0;
 let s = String(v == null ? "" : v).trim().replace(/[^0-9.,-]/g, "");
 if (!s || s === "-") return 0;


 const hasDot = s.indexOf(".") >= 0;
 const hasComma = s.indexOf(",") >= 0;


 if (hasDot && hasComma) {
 // Pemisah terakhir dianggap desimal: 1.234,5 atau 1,234.5.
 if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
 s = s.replace(/\./g, "").replace(",", ".");
 } else {
 s = s.replace(/,/g, "");
 }
 } else if (hasDot) {
 // Format Indonesia: 1.000 = 1000; 12.500.000 = 12500000.
 if (/^-?\d{1,3}(\.\d{3})+$/.test(s) && !/^-?0\./.test(s)) {
 s = s.replace(/\./g, "");
 }
 } else if (hasComma) {
 if (/^-?\d{1,3}(,\d{3})+$/.test(s)) {
 s = s.replace(/,/g, "");
 } else {
 s = s.replace(",", ".");
 }
 }


 const n = Number(s);
 return isFinite(n) ? n : 0;
}
function percent_(n, d) { return d ? Math.round((n / d) * 1000) / 10 : 0; }
function normalizeDivision_(v) { return String(v || "LAINNYA").trim().toUpperCase().replace(/DAPUR1/g, "DAPUR 1").replace(/DAPUR2/g, "DAPUR 2") || "LAINNYA"; }


function getVolumeSummaryThisWeek_() {
 const now = new Date();
 const day = now.getDay() || 7;
 const start = new Date(now.getTime()); start.setHours(0,0,0,0); start.setDate(start.getDate() - day + 1);
 const end = new Date(start.getTime()); end.setDate(end.getDate() + 7);
 const result = { minggu: getWeekKey_(start), masuk: 0, keluar: 0, rusak: 0, total: 0 };
 ['Barang masuk','Barang keluar','Barang Rusak'].forEach(function(name) {
 const sh = getSS().getSheetByName(name); if (!sh || sh.getLastRow() < 4) return;
 const rows = sh.getRange(4, 2, sh.getLastRow() - 3, 5).getValues();
 rows.forEach(function(r) {
 const d = parseTransactionDate_(r[0]); if (!d || d < start || d >= end) return;
 const q = Math.abs(toNumber_(r[4]));
 if (name === 'Barang masuk') result.masuk += q;
 else if (name === 'Barang keluar') result.keluar += q;
 else result.rusak += q;
 });
 });
 result.total = result.masuk + result.keluar + result.rusak;
 return result;
}


function getTodayActivity_() {
 const result = { masuk: 0, keluar: 0, rusak: 0, total: 0 };
 const today = Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd");
 Object.keys(SHEET_CONFIG).forEach(function(name) {
 const sh = getSS().getSheetByName(name), cfg = SHEET_CONFIG[name];
 if (!sh) return;
 const last = getRealLastDataRow(sh, cfg); if (last <= cfg.headerRow) return;
 const rows = sh.getRange(cfg.headerRow + 1, 2, last - cfg.headerRow, 5).getValues();
 rows.forEach(function(r) {
 const d = normalizeDateKey_(r[0]);
 if (d !== today) return;
 const qty = Math.abs(toNumber_(r[4]));
 if (name === "Barang masuk") result.masuk += qty;
 else if (name === "Barang keluar") result.keluar += qty;
 else result.rusak += qty;
 });
 });
 result.total = result.masuk + result.keluar + result.rusak;
 return result;
}


function normalizeDateKey_(value) {
 if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value, TIMEZONE, "yyyy-MM-dd");
 const raw = String(value || "").trim();
 if (!raw) return "";
 const parsed = new Date(raw);
 return isNaN(parsed.getTime()) ? raw : Utilities.formatDate(parsed, TIMEZONE, "yyyy-MM-dd");
}


function getSevenDayTrend_() {
 const labels = [], values = [], now = new Date();
 const snap = getSS().getSheetByName("Daily Snapshots");
 const map = {};
 if (snap && snap.getLastRow() >= OPS_DATA_START_ROW) snap.getRange(OPS_DATA_START_ROW, 1, snap.getLastRow() - OPS_HEADER_ROW, 3).getValues().forEach(function(r) { map[normalizeDateKey_(r[0])] = toNumber_(r[1]); });
 for (let i = 6; i >= 0; i--) {
 const d = new Date(now); d.setDate(now.getDate() - i);
 const key = Utilities.formatDate(d, TIMEZONE, "yyyy-MM-dd");
 labels.push(Utilities.formatDate(d, TIMEZONE, "dd/MM")); values.push(map[key] || (i === 0 ? getAllStock("ALL").count : null));
 }
 return { labels: labels, values: values };
}


function getPOStatus_() {
 const result = {
 aktif: { cv: 0, pt: 0, purchaseOrder: 0, total: 0, itemCount: 0 },
 konfirmasi: { cv: 0, pt: 0, purchaseOrder: 0, total: 0, itemCount: 0 }
 };
 // Sumber status tunggal: getStatusPO(), termasuk validasi periode Senin–Minggu.
 let status = null;
 try { status = getStatusPO(); } catch (e) { status = null; }
 if (!status || status.success !== true || status.periodStatus !== "AKTIF") return result;


 (status.items || []).forEach(function(item) {
 const confirmed = String(item.status || "").toUpperCase() === "SELESAI";
 const bucket = confirmed ? result.konfirmasi : result.aktif;
 const cv = Math.max(0, toNumber_(item.poCV));
 const pt = Math.max(0, toNumber_(item.poPT));
 const total = Math.max(0, toNumber_(item.totalPO) || cv + pt);
 bucket.cv += cv;
 bucket.pt += pt;
 bucket.purchaseOrder += total;
 bucket.total += total;
 if (total > 0) bucket.itemCount++;
 });
 return result;
}




// ============================================================
// 14. DASHBOARD GOOGLE SHEETS — REAL-TIME RENDERER
// ============================================================
function diagnoseDashboard() {
 const ss = getSS();
 let sh = ss.getSheetByName("Dashboard");
 if (!sh) sh = ss.insertSheet("Dashboard", 0);
 try {
 sh.getRange("A1:B12").breakApart().clearContent();
 sh.getRange("A1").setValue("DIAGNOSTIK DASHBOARD — MULAI");
 SpreadsheetApp.flush();
 const data = getDashboardData();
 sh.getRange("A2:B8").setValues([
 ["getDashboardData", data.success ? "OK" : "GAGAL"],
 ["Total item", data.totalItemAktif || 0],
 ["Aman", data.aman || 0],
 ["Waspada", data.waspada || 0],
 ["Kritis", data.kritis || 0],
 ["Status per divisi", (data.statusPerDivisi || []).length],
 ["Tahap data", "BERHASIL"]
 ]);
 SpreadsheetApp.flush();
 const result = refreshDashboard();
 sh.getRange("A10:B12").setValues([["refreshDashboard", result.success ? "OK" : "GAGAL"], ["Pesan", result.message || result.error || "Selesai"], ["Waktu", new Date()]]);
 SpreadsheetApp.flush();
 return result;
 } catch (err) {
 sh.getRange("A10:B12").setValues([["refreshDashboard", "ERROR"], ["Pesan", String(err && err.message || err)], ["Stack", String(err && err.stack || "") .substring(0, 500)]]);
 SpreadsheetApp.flush();
 return { success: false, error: String(err && err.message || err) };
 }
}


function refreshAllData(options) {
 options = options || {};
 const maintenance = maintenanceCleanup(false);
 // Trigger 15-menit dipertahankan, tetapi tidak lagi rebuild dashboard/divisi.
 // PWA membaca data stok langsung melalui API sehingga refresh sheet penuh tidak diperlukan.
 let riwayat = null;
 try { riwayat = rekonsiliasiRiwayatTransaksi({ hari: 2 }); }
 catch (riwErr) { console.error("Rekonsiliasi riwayat gagal: " + riwErr.message); }
 return { success: true, maintenance: maintenance, skippedHeavyRebuild: true, dirty: isDataDirty_(), riwayat: riwayat };
}


function clearDashboardCharts_(sheet) {
 try {
 const charts = sheet.getCharts();
 charts.forEach(function(chart) { sheet.removeChart(chart); });
 } catch (err) {
 console.error("Chart lama tidak dapat dihapus: " + err.message);
 }
}


/**
 * Grafik batang mendatar (horizontal bar) status stok per divisi.
 * Data sumber: statusPerDivisi dari getDashboardData().
 */
function renderDivisionBarChart_(sheet, dataStartRow, data) {
 const col = 16;
 if (sheet.getMaxColumns() < col + 5) sheet.insertColumnsAfter(sheet.getMaxColumns(), col + 5 - sheet.getMaxColumns());
 const header = [["DIVISI", "AMAN", "WASPADA", "KRITIS"]];
 const rows = (data.statusPerDivisi || []).map(function(d) {
 return [d.divisi, Number(d.aman) || 0, Number(d.waspada) || 0, Number(d.kritis) || 0];
 });
 if (!rows.length) rows.push(["-", 0, 0, 0]);
 const block = header.concat(rows);
 sheet.getRange(dataStartRow, col, block.length, 4).setValues(block);
 try { sheet.hideColumns(col, 4); } catch (e) {}
 removeChartByTitle_(sheet, "Status Stok per Divisi");
 const chart = sheet.newChart()
 .setChartType(Charts.ChartType.BAR)
 .addRange(sheet.getRange(dataStartRow, col, block.length, 4))
 .setOption("title", "Status Stok per Divisi")
 .setOption("legend", { position: "bottom" })
 .setOption("isStacked", true)
 .setOption("colors", ["#2E7D32", "#F9A825", "#C62828"])
 .setOption("width", 520)
 .setOption("height", 280)
 .setOption("hAxis", { title: "Jumlah Item", minValue: 0 })
 .setOption("vAxis", { title: "Divisi" })
 .setPosition(11, 8, 0, 0)
 .build();
 sheet.insertChart(chart);
 return { rows: rows.length, chartTitle: "Status Stok per Divisi" };
}


function refreshDashboard(force) {
 // Dashboard sheet adalah tampilan sekunder. Jangan rebuild setiap transaksi/onEdit.
 // force=true hanya untuk admin/manual refresh.
 if (force !== true) {
 return { success: true, skippedHeavyRebuild: true, reason: "Dashboard rebuild dinonaktifkan pada jalur otomatis.", lastUpdate: getLastUpdateTimestamp(), dirty: isDataDirty_() };
 }
 const lock = LockService.getDocumentLock();
 if (!lock.tryLock(15000)) return { success: false, error: "Dashboard sedang diperbarui proses lain." };
 try {
 const ss = getSS();
 let sh = ss.getSheetByName("Dashboard");
 if (!sh) sh = ss.insertSheet("Dashboard", 0);
 const data = getDashboardData();
 if (!data.success) return data;
 if (sh.getMaxRows() < 55) sh.insertRowsAfter(sh.getMaxRows(), 55 - sh.getMaxRows());
 if (sh.getMaxColumns() < 14) sh.insertColumnsAfter(sh.getMaxColumns(), 14 - sh.getMaxColumns());
 // Force rebuild hanya atas permintaan admin. Ini bukan jalur transaksi/onEdit.
 try { clearDashboardCharts_(sh); } catch (e) {}
 sh.getRange(1, 1, Math.min(sh.getMaxRows(), 30), 14).breakApart();
 sh.getRange(1, 1, Math.min(sh.getMaxRows(), 30), 14).clearContent();
 sh.setFrozenRows(3);
 sh.getRange("A1:N1").merge().setValue("DASHBOARD GUDANG NASGOR 69").setFontSize(20).setFontWeight("bold");
 sh.getRange("A2:N2").merge().setValue("Pantauan Stok & Aktivitas — Real Time | Update: " + (data.lastUpdate || data.generatedAt));
 sh.getRange("A4:N4").merge().setValue("RINGKASAN EKSEKUTIF").setFontWeight("bold");
 const cards = [["TOTAL ITEM AKTIF", data.totalItemAktif, "item"], ["KRITIS", data.kritis, percent_(data.kritis, data.totalItemAktif) + "%"], ["WASPADA", data.waspada, percent_(data.waspada, data.totalItemAktif) + "%"], ["AMAN", data.aman, percent_(data.aman, data.totalItemAktif) + "%"]];
 [["A6:C9"],["D6:F9"],["G6:I9"],["J6:L9"]].forEach(function(x, i) { const r = sh.getRange(x[0]); r.merge(); r.setValue(cards[i][0] + "\n\n" + cards[i][1] + " " + cards[i][2]).setFontSize(16).setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle"); });
 sh.getRange("A11:F11").merge().setValue("1 GRAFIK STATUS PER DIVISI").setFontWeight("bold");
 sh.getRange("A12:F12").setValues([["DIVISI", "TOTAL ITEM", "AMAN", "WASPADA", "KRITIS", "% KRITIS"]]).setFontWeight("bold");
 const divRows = data.statusPerDivisi.map(function(d) { return [d.divisi, d.total, d.aman, d.waspada, d.kritis, percent_(d.kritis, d.total) / 100]; });
 if (divRows.length) {
 sh.getRange(13, 1, divRows.length, 6).setValues(divRows);
 sh.getRange(13, 2, divRows.length, 4).setNumberFormat("#,##0").setHorizontalAlignment("center");
 sh.getRange(13, 6, divRows.length, 1).setNumberFormat("0.0%").setHorizontalAlignment("center");
 }
 // Grafik batang mendatar (horizontal) status stok per divisi — AMAN / WASPADA / KRITIS.
 let divisionChart = null;
 try { divisionChart = renderDivisionBarChart_(sh, 13, data); } catch (chartDivErr) {
 console.error("renderDivisionBarChart_ gagal: " + chartDivErr.message);
 divisionChart = { error: String(chartDivErr.message || chartDivErr) };
 }
 // Section 2: grafik donat status PO minggu ini. Tidak memakai data dummy.
 const poNow = getStatusPO();
 sh.getRange("H11:N11").merge().setValue("2 GRAFIK DONAT STATUS PO MINGGU INI").setFontWeight("bold");
 if (poNow && poNow.success) {
 try {
 renderPODonutChart_(sh, 12, "Status PO — Minggu Ini", poNow.summary || {}, "Status PO — Minggu Ini");
 } catch (donutErr) {
 console.error("renderPODonutChart_ gagal: " + donutErr.message);
 }
 }
 // Section 3: volume transaksi minggu berjalan.
 const vol = getVolumeSummaryThisWeek_();
 sh.getRange("A22:N22").merge().setValue("3 VOLUME MINGGU INI — " + (vol.minggu || "-")).setFontWeight("bold");
 sh.getRange("A23:H23").setValues([["BARANG MASUK", "BARANG KELUAR", "BARANG RUSAK", "TOTAL VOLUME", "", "", "", ""]]).setFontWeight("bold");
 sh.getRange("A24:D24").setValues([[vol.masuk || 0, vol.keluar || 0, vol.rusak || 0, vol.total || 0]]).setNumberFormat("#,##0").setHorizontalAlignment("center");
 let poSection = null;
 try { poSection = refreshDashboardPOSection_({ renderCharts: false, force: true }); }
 catch (poErr) { poSection = { success: false, error: String(poErr && poErr.message || poErr) }; }
 updateLastUpdateTimestamp();
 clearDataDirty_();
 return {
 success: true, sheet: "Dashboard", updatedAt: getLastUpdateTimestamp(),
 poSection: poSection, divisionChart: divisionChart,
 summary: { total: data.totalItemAktif, aman: data.aman, waspada: data.waspada, kritis: data.kritis }
 };
 } finally { if (lock.hasLock()) lock.releaseLock(); }
}




// ============================================================
// 15. PO RECOMMENDATIONS [V6.2 formal format]
// ============================================================
function generatePORecommendations() {
 const all = getAllStock("ALL");
 if (!all.success) return [];
 const csItems = all.items.filter(function(i) { return String(i.divisi || "").trim().toUpperCase() === "CS"; });
 if (!csItems.length) {
 throw new Error("MASTER CS TIDAK VALID: tidak ada item CS yang terbaca dari Stock CV/PT. PO dibatalkan untuk mencegah daftar kosong.");
 }
 return csItems.filter(function(i) {
 const akhir = Number(i.stockAkhir) || 0;
 const aman = Number(i.stockAman) || 0;
 return aman > 0 && akhir < aman;
 }).map(function(i) {
 const akhir = Number(i.stockAkhir) || 0;
 const aman = Number(i.stockAman) || 0;
 const kurang = aman - akhir;
 const kodeUpper = String(i.kode || "").trim().toUpperCase();
 const isCV = kodeUpper.indexOf("CV-") === 0 || kodeUpper.indexOf("BBCV-") === 0;
 const isPT = kodeUpper.indexOf("PT-") === 0 || kodeUpper.indexOf("WK-") === 0 || kodeUpper.indexOf("BBPT-") === 0;
 if (!isCV && !isPT) throw new Error("PREFIX ENTITAS PO TIDAK DIKENAL: " + i.kode + ". PO dibatalkan untuk mencegah salah kolom CV/PT.");
 return { kode: i.kode, nama: i.nama, satuan: i.satuan, sisa: akhir, aman: aman, kurang: kurang,
 poCV: isCV ? kurang : 0, poPT: isPT ? kurang : 0 };
 }).sort(function(a, b) { return b.kurang - a.kurang; });
}


function getPOOverwriteGuard_() {
 const sheet = getSS().getSheetByName("purchase order");
 if (!sheet || findPODataEndRow(sheet, PO_DATA_START_ROW) < PO_DATA_START_ROW) {
 return { safe: true, pendingCount: 0, reason: "PO kosong" };
 }


 const status = getStatusPO();
 if (!status || status.success !== true) {
 return {
 safe: false,
 code: "PO_STATUS_UNAVAILABLE",
 error: "PO tidak ditimpa karena status PO aktif gagal dibaca.",
 reviewRequired: true
 };
 }


 // PO periode sebelumnya boleh diganti hanya jika snapshot rollover sudah tersimpan.
 // Snapshot menjadi sumber status tertunda minggu lalu; jangan hilangkan data jika arsip gagal.
 const archived = getPreviousPOStatus_();
 const activeWeekKey = getWeekKey_(new Date());
 if (archived && archived.weekKey && status.weekKey &&
 archived.weekKey === status.weekKey && status.weekKey !== activeWeekKey) {
 return {
 safe: true,
 pendingCount: (status.items || []).filter(function(item) {
 return String(item.status || "").toUpperCase() !== "SELESAI" && Number(item.qtyBelumDatang || 0) > 0;
 }).length,
 reason: "PO periode " + (status.periodStart || status.weekKey) + "–" + (status.periodEnd || "") + " sudah diarsipkan sebagai PO minggu lalu.",
 archivedWeekKey: archived.weekKey
 };
 }


 // Tanpa NO PO, kedatangan tidak bisa dipasangkan secara andal ke PO aktif.
 // Jangan izinkan generator menghapus daftar lama berdasarkan fallback nama barang.
 if (!String(status.noPO || "").trim()) {
 return {
 safe: false,
 code: "PO_NUMBER_REQUIRED_PREVENT_OVERWRITE",
 error: "PO tidak ditimpa: nomor NO PO pada baris 4/5 belum terbaca. Lengkapi NO PO agar kedatangan dapat dicocokkan dengan benar.",
 reviewRequired: true,
 tanggalPO: status.tanggalPO || null
 };
 }


 const pending = (status.items || []).filter(function(item) {
 return String(item.status || "").toUpperCase() !== "SELESAI" &&
 Number(item.qtyBelumDatang || 0) > 0;
 });


 if (pending.length) {
 return {
 safe: false,
 code: "PO_PENDING_PREVENT_OVERWRITE",
 error: "PO tidak ditimpa: masih ada " + pending.length +
 " item MENUNGGU/SEBAGIAN dengan total sisa " +
 Number(status.summary && status.summary.totalSisaQty || 0) + ".",
 pendingCount: pending.length,
 pendingItems: pending.map(function(item) {
 return {
 no: item.no,
 nama: item.nama,
 status: item.status,
 qtyBelumDatang: item.qtyBelumDatang
 };
 }),
 noPO: status.noPO || null,
 tanggalPO: status.tanggalPO || null,
 reviewRequired: true
 };
 }


 return { safe: true, pendingCount: 0, reason: "Tidak ada item PO tertunda" };
}


function writePORecommendations() {
 const overwriteGuard = getPOOverwriteGuard_();
 if (!overwriteGuard.safe) {
 return Object.assign({
 success: false,
 status: "BLOCKED",
 message: "Penulisan rekomendasi PO dibatalkan agar PO aktif tidak hilang."
 }, overwriteGuard);
 }


 const ss = getSS();
 const sheet = ss.getSheetByName("purchase order");
 if (!sheet) return { success: false, error: "Sheet 'purchase order' tidak ditemukan" };


 const recommendations = generatePORecommendations();
 const existingEnd = findPODataEndRow(sheet, PO_DATA_START_ROW);
 const neededEnd = Math.max(existingEnd, PO_DATA_START_ROW + Math.max(0, recommendations.length) - 1);
 const protection = inspectPORangeProtection_(sheet, PO_HEADER_ROW, PO_DATA_START_COL, Math.max(2, neededEnd - PO_HEADER_ROW + 1), PO_DATA_NUM_COLS);
 if (!protection.safe) return { success: false, error: "PO DIBATALKAN: range tabel Purchase Order terlindungi", reviewRequired: true, protection: protection };


 ensurePOHeader(sheet, PO_HEADER_ROW);
 updatePODateRow4(sheet);
 ensurePORowsCapacity_(sheet, Math.max(PO_DATA_START_ROW, neededEnd));
 clearPOTableData(sheet);


 if (!recommendations.length) {
 return { success: true, message: "Tidak ada item perlu di-PO", count: 0, dataStartRow: PO_DATA_START_ROW };
 }


 const sizeMap = getSizeMapFromDivisiCS();
 const rows = recommendations.map(function(r, i) {
 const size = sizeMap[r.kode] || sizeMap[r.nama] || "";
 const total = (Number(r.poCV) || 0) + (Number(r.poPT) || 0);
 return [i + 1, r.nama || "", size, r.satuan || "", Number(r.poCV) || 0, Number(r.poPT) || 0, total, ""];
 });
 sheet.getRange(PO_DATA_START_ROW, PO_DATA_START_COL, rows.length, PO_DATA_NUM_COLS).setValues(rows);
 const formatting = formatPOTable_(sheet, PO_DATA_START_ROW, rows.length, PO_HEADER_ROW);
 updateLastUpdateTimestamp();
 SpreadsheetApp.flush();
 try { refreshDashboardPOSection_({ renderCharts: false, lightweight: true }); } catch (e) {}


 return { success: true, message: "PO divisi CS ditulis ke format tabel B6:I.", count: recommendations.length,
 division: "CS", eligibleMasterCount: recommendations.length, formatting: formatting,
 dataStartRow: PO_DATA_START_ROW, headerRow: PO_HEADER_ROW,
 generatedAt: Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd HH:mm") };
}


function normalizePOItem_(item, index) {
 const source = (item && typeof item === "object") ? item : {};
 const poCV = Math.max(0, Math.floor(toNumber_(source.poCV != null ? source.poCV : source.cv)));
 const poPT = Math.max(0, Math.floor(toNumber_(source.poPT != null ? source.poPT : source.pt)));
 const totalCandidate = toNumber_(source.totalQty != null ? source.totalQty : source.total);
 const total = Math.max(0, Math.floor(totalCandidate || (poCV + poPT)));
 const finalTotal = Math.max(total, poCV + poPT);
 return {
 no: Number(source.no) || index + 1,
 kode: String(source.kode || source.kodeBarang || "").trim(),
 nama: String(source.nama || source.name || "").trim(),
 size: String(source.size || "").trim(),
 satuan: String(source.satuan || source.unit || "").trim(),
 poCV: poCV,
 poPT: poPT,
 total: finalTotal,
 tanggalKedatangan: source.tanggalKedatangan || source.arrivalDate || source.tglKedatangan || ""
 };
}


function normalizePOItems_(body) {
 const candidates = body && (body.items || body.rows || body.poItems || body.recommendations);
 if (!Array.isArray(candidates)) return [];
 return candidates.map(normalizePOItem_).filter(function(x) { return x.nama && x.total > 0; })
 .map(function(x, i) { x.no = i + 1; return x; });
}


function poPayloadDigest_(body, items) {
 const canonical = { noPO: String((body && (body.noPO || body.nomorPO || body.poNumber)) || "").trim(),
 tanggal: String((body && (body.tanggal || body.poDate)) || "").trim(), items: items.map(function(x) {
 return [x.no, x.kode, x.nama, x.size, x.satuan, x.poCV, x.poPT, x.total, String(x.tanggalKedatangan || "")];
 }) };
 return sha256Short_(JSON.stringify(canonical));
}


function poSheetMatchesItems_(sheet, items) {
 try {
 const expected = (items || []).map(function(x) {
 return [x.no, x.nama, x.size, x.satuan, x.poCV, x.poPT, x.total, x.tanggalKedatangan || ""];
 });
 if (!expected.length) return false;
 const endRow = findPODataEndRow(sheet, PO_DATA_START_ROW);
 const count = Math.max(0, endRow - PO_DATA_START_ROW + 1);
 if (count !== expected.length) return false;
 const actual = sheet.getRange(PO_DATA_START_ROW, PO_DATA_START_COL, count, PO_DATA_NUM_COLS).getDisplayValues();
 for (let i = 0; i < expected.length; i++) {
 for (let j = 0; j < PO_DATA_NUM_COLS; j++) {
 const a = String(actual[i][j] == null ? "" : actual[i][j]).trim();
 const e = String(expected[i][j] == null ? "" : expected[i][j]).trim();
 if (j >= 4 && j <= 6) {
 if (toNumber_(a) !== toNumber_(e)) return false;
 } else if (a !== e) {
 return false;
 }
 }
 }
 return true;
 } catch (e) {
 return false;
 }
}


function writePONumberRow5_(sheet, noPO) {
 const value = String(noPO || "").trim();
 if (!value) return;
 const row = sheet.getRange(5, 1, 1, Math.max(9, sheet.getLastColumn())).getValues()[0];
 for (let i = 0; i < row.length; i++) {
 if (/no\s*(po|:)/i.test(String(row[i] || ""))) {
 sheet.getRange(5, i + 1).setValue("NO PO : " + value);
 return;
 }
 }
 sheet.getRange(5, 2).setValue("NO PO : " + value);
}


function writePurchaseOrder_(body) {
 body = body || {};
 const requestId = String(body.requestId || ("PO-REQ-" + Utilities.getUuid())).trim();
 const deviceId = String(body.deviceId || "").trim();
 const items = normalizePOItems_(body);
 if (!items.length) return { success: false, status: "REJECTED", code: "PO_ITEMS_REQUIRED", requestId: requestId, writeOccurred: false, error: "Final PO tidak berisi item yang valid." };


 const digest = poPayloadDigest_(body, items);
 const prior = findIdempotencyRecord_(requestId, requestId);
 if (prior && prior.operation === "writePurchaseOrder") {
 if (String(prior.details || "").indexOf(digest) < 0 && prior.status === "APPLIED") {
 return { success: false, status: "CONFLICT", code: "PO_IDENTITY_REUSE_CONFLICT", requestId: requestId, writeOccurred: false, error: "RequestID PO sudah pernah digunakan untuk payload berbeda." };
 }
 if (prior.status === "APPLIED" || prior.status === "COMPLETED") {
 try { return Object.assign(JSON.parse(prior.details), { replayed: true, code: "IDEMPOTENT_REPLAY" }); } catch (e) {
 return { success: true, status: "APPLIED", code: "IDEMPOTENT_REPLAY", requestId: requestId, replayed: true, writeOccurred: true };
 }
 }
 if (prior.status === "IN_PROGRESS" || prior.status === "UNKNOWN") {
 // Reconcile terhadap sheet sebelum menolak retry. Jika timeout terjadi setelah
 // setValues(), konten PO yang sama berarti write sudah committed.
 try {
 const sheet = getSS().getSheetByName("purchase order");
 if (sheet && poSheetMatchesItems_(sheet, items)) {
 const reconciledResult = { success: true, status: "APPLIED", code: "READBACK_CONFIRMED", requestId: requestId, transactionId: requestId, operation: "writePurchaseOrder", sheet: "purchase order", dataStartRow: PO_DATA_START_ROW, headerRow: PO_HEADER_ROW, count: items.length, noPO: String(body.noPO || body.nomorPO || body.poNumber || "").trim() || null, totalQty: items.reduce(function(a, x) { return a + Number(x.total || 0); }, 0), writeOccurred: true, replayed: true, message: "PO sebelumnya sudah tersimpan; retry tidak menulis ulang." };
 updateIdempotencyRecord_(prior, { status: "APPLIED", writeOccurred: true, dataRow: PO_DATA_START_ROW, errorCode: "", details: JSON.stringify(Object.assign({}, reconciledResult, { digest: digest })) });
 return reconciledResult;
 }
 } catch (reconcileErr) {}
 return { success: false, status: "UNKNOWN", code: "PO_WRITE_IN_PROGRESS", requestId: requestId, writeOccurred: "unknown", retryable: false, error: "Request PO masih tercatat dalam proses dan isi sheet belum dapat dikonfirmasi. Jangan membuat RequestID baru." };
 }
 }


 const lock = LockService.getScriptLock();
 if (!lock.tryLock(PO_LOCK_TIMEOUT_MS)) {
 return { success: false, status: "UNKNOWN", code: "PO_LOCK_TIMEOUT", requestId: requestId, writeOccurred: "unknown", retryable: true, error: "Server sedang menulis PO lain; gunakan RequestID yang sama saat retry." };
 }


 let ledger = null;
 let writeTouched = false;
 const started = Date.now();
 try {
 const sheet = getSS().getSheetByName("purchase order");
 if (!sheet) return { success: false, status: "REJECTED", code: "PO_SHEET_NOT_FOUND", requestId: requestId, writeOccurred: false, error: "Sheet 'purchase order' tidak ditemukan." };


 // Re-check idempotency after lock to close the race between two simultaneous requests.
 const lockedPrior = findIdempotencyRecord_(requestId, requestId);
 if (lockedPrior && lockedPrior.operation === "writePurchaseOrder" && (lockedPrior.status === "APPLIED" || lockedPrior.status === "COMPLETED")) {
 try { return Object.assign(JSON.parse(lockedPrior.details), { replayed: true, code: "IDEMPOTENT_REPLAY" }); } catch (e) { return { success: true, status: "APPLIED", code: "IDEMPOTENT_REPLAY", requestId: requestId, replayed: true, writeOccurred: true }; }
 }


 const existingEnd = findPODataEndRow(sheet, PO_DATA_START_ROW);
 const neededEnd = PO_DATA_START_ROW + items.length - 1;
 const protection = inspectPORangeProtection_(sheet, PO_HEADER_ROW, PO_DATA_START_COL, Math.max(2, Math.max(existingEnd, neededEnd) - PO_HEADER_ROW + 1), PO_DATA_NUM_COLS);
 if (!protection.safe) return { success: false, status: "REJECTED", code: "PO_RANGE_PROTECTED", requestId: requestId, writeOccurred: false, error: "Range Purchase Order terlindungi.", protection: protection };


 ensurePORowsCapacity_(sheet, Math.max(existingEnd, neededEnd));
 ledger = appendIdempotencyRecord_({ transactionId: requestId, nonce: requestId, requestId: requestId, deviceId: deviceId,
 operation: "writePurchaseOrder", sheet: "purchase order", entitas: "ALL", kodeBarang: "PO",
 qty: items.reduce(function(a, x) { return a + x.total; }, 0), tanggal: body.tanggal || "", status: "IN_PROGRESS", writeOccurred: false,
 details: JSON.stringify({ digest: digest, itemCount: items.length }) });


 ensurePOHeader(sheet, PO_HEADER_ROW);
 updatePODateRow4(sheet);
 if (body.noPO || body.nomorPO || body.poNumber) writePONumberRow5_(sheet, body.noPO || body.nomorPO || body.poNumber);
 clearPOTableData(sheet);


 const rows = items.map(function(x) {
 return [x.no, x.nama, x.size, x.satuan, x.poCV, x.poPT, x.total, x.tanggalKedatangan || ""];
 });
 sheet.getRange(PO_DATA_START_ROW, PO_DATA_START_COL, rows.length, PO_DATA_NUM_COLS).setValues(rows);
 writeTouched = true;
 const formatting = formatPOTable_(sheet, PO_DATA_START_ROW, rows.length, PO_HEADER_ROW);
 SpreadsheetApp.flush();


 const result = { success: true, status: "APPLIED", code: "PO_WRITE_APPLIED", requestId: requestId,
 transactionId: requestId, operation: "writePurchaseOrder", sheet: "purchase order", dataStartRow: PO_DATA_START_ROW,
 headerRow: PO_HEADER_ROW, count: rows.length, noPO: String(body.noPO || body.nomorPO || body.poNumber || "").trim() || null,
 totalQty: rows.reduce(function(a, x) { return a + Number(x[6] || 0); }, 0),
 formatting: formatting, writeOccurred: true, retries: 0, execMs: Date.now() - started,
 message: "Final PO berhasil ditulis ke purchase order B6:I." };


 if (ledger) updateIdempotencyRecord_(ledger, { status: "APPLIED", writeOccurred: true, dataRow: PO_DATA_START_ROW,
 details: JSON.stringify(Object.assign({}, result, { digest: digest })) });
 writeAuditLogSecure("WRITE_PURCHASE_ORDER", "SUCCESS", result, "", requestId);
 updateLastUpdateTimestamp();
 try { refreshDashboardPOSection_({ renderCharts: false, lightweight: true }); } catch (e) {}
 return result;
 } catch (err) {
 let status = writeTouched ? "UNKNOWN" : "FAILED";
 const result = { success: false, status: status, code: writeTouched ? "PO_WRITE_UNKNOWN" : "PO_WRITE_FAILED", requestId: requestId,
 writeOccurred: writeTouched ? "unknown" : false, retryable: !writeTouched, execMs: Date.now() - started,
 error: writeTouched ? "PO sudah menyentuh sheet tetapi hasil respons tidak pasti; baca ulang status PO sebelum retry." : err.message };
 if (ledger) updateIdempotencyRecord_(ledger, { status: status, writeOccurred: writeTouched ? "unknown" : false, errorCode: result.code, details: JSON.stringify({ digest: digest, result: result }) });
 writeAuditLogSecure("WRITE_PURCHASE_ORDER", status, result, err.message, requestId);
 try { sendErrorEmailWithCooldown("writePurchaseOrder", err, { requestId: requestId, action: "writePurchaseOrder" }); } catch (e) {}
 return result;
 } finally {
 if (lock.hasLock()) lock.releaseLock();
 }
}


function updatePODateRow4(sheet) {
 const todayStr = Utilities.formatDate(new Date(), TIMEZONE, "d MMMM yyyy").toUpperCase();
 const row4 = sheet.getRange(4, 1, 1, Math.max(10, sheet.getLastColumn())).getValues()[0];
 for (let c = 0; c < row4.length; c++) {
 if (String(row4[c]).toUpperCase().indexOf("TANGGAL") >= 0) {
 sheet.getRange(4, c + 1).setValue("TANGGAL : " + todayStr);
 return;
 }
 }
 sheet.getRange(4, 2).setValue("TANGGAL : " + todayStr);
}


function clearPOTableData(sheet) {
 const endRow = findPODataEndRow(sheet, PO_DATA_START_ROW);
 if (endRow >= PO_DATA_START_ROW) sheet.getRange(PO_DATA_START_ROW, PO_DATA_START_COL, endRow - PO_DATA_START_ROW + 1, PO_DATA_NUM_COLS).clearContent();
}


function ensurePORowsCapacity_(sheet, endRow) {
 const target = Math.max(PO_DATA_START_ROW, endRow);
 if (sheet.getMaxRows() < target) sheet.insertRowsAfter(sheet.getMaxRows(), target - sheet.getMaxRows());
}


function findPODataEndRow(sheet, startRow) {
 const start = startRow || PO_DATA_START_ROW;
 const last = Math.min(sheet.getLastRow(), start + 500);
 for (let r = start; r <= last; r++) {
 const v = (String(sheet.getRange(r, PO_DATA_START_COL).getValue()) + " " + String(sheet.getRange(r, PO_DATA_START_COL + 1).getValue())).toLowerCase();
 if (v.indexOf("dibuat oleh") >= 0 || v.indexOf("mengetahui") >= 0) return r - 1;
 }
 for (let r = start; r <= last; r++) if (!sheet.getRange(r, PO_DATA_START_COL + 1).getValue()) return r - 1;
 return last;
}


function ensurePOHeader(sheet, headerRow) {
 const expected = ["NO", "NAMA BARANG", "SIZE", "SATUAN", "PO CV", "PO PT", "TOTAL", "TGL KEDATANGAN"];
 const header = sheet.getRange(headerRow || PO_HEADER_ROW, PO_DATA_START_COL, 1, PO_DATA_NUM_COLS);
 const cur = header.getValues()[0];
 if (expected.some(function(h, i) { return String(cur[i] || "").toUpperCase() !== h; })) header.setValues([expected]);
 header.setFontWeight("bold").setFontSize(10).setBackground(UI_PRIMARY).setFontColor("#FFFFFF")
 .setHorizontalAlignment("center").setVerticalAlignment("middle").setWrap(true)
 .setBorder(true, true, true, true, true, true, UI_BORDER, SpreadsheetApp.BorderStyle.SOLID);
}


function inspectPORangeProtection_(sheet, row, column, numRows, numColumns) {
 const result = { safe: true, protected: false, ranges: [] };
 try {
 const target = sheet.getRange(row, column, numRows, numColumns);
 const protections = [];
 try { protections.push.apply(protections, sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE) || []); } catch (e) {}
 try { protections.push.apply(protections, sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET) || []); } catch (e) {}
 protections.forEach(function(p) {
 try {
 const pr = p.getRange ? p.getRange() : null;
 if (!pr || rangesIntersect_(target, pr)) { result.safe = false; result.protected = true; result.ranges.push(pr ? pr.getA1Notation() : "SHEET"); }
 } catch (e) { result.safe = false; result.protected = true; result.ranges.push("UNKNOWN_PROTECTION"); }
 });
 } catch (e) { result.safe = false; result.protected = true; result.error = e.message; }
 return result;
}


function rangesIntersect_(a, b) {
 const aR = a.getRow(), aC = a.getColumn(), aR2 = aR + a.getNumRows() - 1, aC2 = aC + a.getNumColumns() - 1;
 const bR = b.getRow(), bC = b.getColumn(), bR2 = bR + b.getNumRows() - 1, bC2 = bC + b.getNumColumns() - 1;
 return aR <= bR2 && aR2 >= bR && aC <= bC2 && aC2 >= bC;
}


function analyzePORecommendations_() {
 try {
 const all = getAllStock("ALL");
 if (!all.success) return { success: false, readOnly: true, error: "Master stok tidak terbaca" };
 const csItems = all.items.filter(function(i) { return String(i.divisi || "").trim().toUpperCase() === "CS"; });
 if (!csItems.length) return { success: false, readOnly: true, reviewRequired: true, error: "MASTER CS TIDAK VALID: tidak ada item CS yang terbaca", division: "CS", eligibleMasterCount: 0 };
 const recommendations = generatePORecommendations();
 return { success: true, readOnly: true, division: "CS", eligibleMasterCount: csItems.length, recommendationCount: recommendations.length, recommendations: recommendations };
 } catch (e) { return { success: false, readOnly: true, reviewRequired: true, error: e.message }; }
}


function formatPOTable_(sheet, dataStart, rowCount, headerRow) {
 const width = PO_DATA_NUM_COLS;
 const protection = inspectPORangeProtection_(sheet, headerRow || PO_HEADER_ROW, PO_DATA_START_COL, rowCount + 1, width);
 if (!protection.safe) return protection;
 ensurePOHeader(sheet, headerRow || PO_HEADER_ROW);
 sheet.getRange(4, 2, 1, width).setHorizontalAlignment("center").setVerticalAlignment("middle").setWrap(true);
 if (!rowCount) return { safe: true, protected: false, formattedRows: 0, range: sheet.getRange(headerRow || PO_HEADER_ROW, PO_DATA_START_COL, 1, width).getA1Notation() };
 const dataRange = sheet.getRange(dataStart, PO_DATA_START_COL, rowCount, width);
 dataRange.setFontSize(10).setHorizontalAlignment("center").setVerticalAlignment("middle").setWrap(true)
 .setFontColor(UI_TEXT)
 .setBorder(true, true, true, true, true, true, UI_BORDER, SpreadsheetApp.BorderStyle.SOLID);
 for (let i = 0; i < rowCount; i++) {
 sheet.getRange(dataStart + i, PO_DATA_START_COL, 1, width).setBackground(i % 2 === 0 ? UI_ROW_ALT : "#FFFFFF");
 }
 sheet.getRange(dataStart, PO_DATA_START_COL + 4, rowCount, 3).setNumberFormat("#,##0");
 sheet.getRange(dataStart, PO_DATA_START_COL + 7, rowCount, 1).setNumberFormat("d-MMM-yyyy");
 sheet.setRowHeight(headerRow || PO_HEADER_ROW, 30);
 for (let r = dataStart; r < dataStart + rowCount; r++) sheet.setRowHeight(r, 24);
 return { safe: true, protected: false, formattedRows: rowCount, range: sheet.getRange(headerRow || PO_HEADER_ROW, PO_DATA_START_COL, rowCount + 1, width).getA1Notation() };
}


function getSizeMapFromDivisiCS() {
 const map = Object.assign({}, SIZE_MAP_CS);
 try {
 const ss = getSS();
 const sheet = ss.getSheetByName("Data Stok Per Divisi");
 if (!sheet) return map;
 const data = sheet.getDataRange().getValues();
 let inCS = false, colKode=-1, colNama=-1, colSize=-1;
 for (let i=0; i<data.length; i++) {
 const first = String(data[i][0]||"").toUpperCase();
 if (first.indexOf("DIVISI : CS")>=0 || first.indexOf("DIVISI: CS")>=0) { inCS=true; continue; }
 if (inCS && (first.indexOf("DIVISI :")>=0 || first.indexOf("TOTAL ITEM")>=0)) { inCS=false; continue; }
 if (!inCS) continue;
 const rs = data[i].map(c=>String(c).toLowerCase());
 if (rs.includes("kode barang") || rs[0]==="no") {
 colKode=rs.findIndex(c=>c.includes("kode")); colNama=rs.findIndex(c=>c.includes("nama")); colSize=rs.findIndex(c=>c.includes("size")); continue;
 }
 if (colKode>=0 && colSize>=0) {
 const k=String(data[i][colKode]||"").trim(), n=colNama>=0?String(data[i][colNama]||"").trim():"", s=String(data[i][colSize]||"").trim();
 if (k && s) { map[k]=s; if(n) map[n]=s; }
 }
 }
 } catch(e) {}
 return map;
}




// ============================================================
// 15. LAPORAN EMAIL HARIAN [V6.2]
// ============================================================
function sendDailyStockReport() {
 const ss = getSS();
 const todayStr = Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd");
 const subject = "[GudangAI] Laporan Stok Harian - " + todayStr;


 let kritis = [], waspada = [], stabil = 0;
 ["Stock CV","Stock PT"].forEach(name => {
 const sheet = ss.getSheetByName(name);
 if (!sheet) return;
 const last = sheet.getLastRow();
 if (last < 4) return;
 const hdr = sheet.getRange(3,1,1,sheet.getLastColumn()).getValues()[0].map(h=>String(h).toLowerCase().trim());
 const cK = hdr.findIndex(h=>h.includes("kode"))+1;
 const cN = hdr.findIndex(h=>h.includes("nama"))+1;
 const cS = hdr.findIndex(h=>h.includes("satuan"))+1;
 const cA = hdr.findIndex(h=>h.includes("stock akhir"))+1;
 const cM = hdr.findIndex(h=>h.includes("stock aman"))+1;
 if (cK===0||cA===0) return;
 const label = name==="Stock CV" ? "CV" : "PT";
 sheet.getRange(4,1,last-3,sheet.getLastColumn()).getValues().forEach(row=>{
 const kode = String(row[cK-1]||"").trim();
 if (!kode || kode.indexOf("Total")===0) return;
 const akhir = clampStockToZero_(row[cA-1]);
 const aman = cM>0 ? Number(row[cM-1])||0 : 0;
 if (aman<=0 && akhir===0) kritis.push({kode,nama:row[cN-1],satuan:row[cS-1],entitas:label,akhir,aman});
 else if (aman>0) {
 const pct = (akhir/aman)*100;
 if (pct<=30) kritis.push({kode,nama:row[cN-1],satuan:row[cS-1],entitas:label,akhir,aman});
 else if (pct<=60) waspada.push({kode,nama:row[cN-1],satuan:row[cS-1],entitas:label,akhir,aman});
 else stabil++;
 } else stabil++;
 });
 });


 let html = "<h2>Laporan Stok Harian GudangAI V6.3 - " + todayStr + "</h2>";
 html += "<p><strong>Stabil:</strong> " + stabil + " | <strong>Kritis:</strong> " + kritis.length + " | <strong>Waspada:</strong> " + waspada.length + "</p>";
 html += "<h3 style='color:red'>KRITIS (" + kritis.length + ")</h3>";
 if (kritis.length) {
 html += "<table border=1 cellpadding=4><tr><th>Entitas</th><th>Kode</th><th>Nama</th><th>Sisa</th><th>Aman</th></tr>";
 kritis.forEach(i => html += "<tr><td>"+i.entitas+"</td><td>"+i.kode+"</td><td>"+i.nama+"</td><td>"+i.akhir+"</td><td>"+i.aman+"</td></tr>");
 html += "</table>";
 }
 if (waspada.length) {
 html += "<h3 style='color:orange'>WASPADA (" + waspada.length + ")</h3>";
 html += "<table border=1 cellpadding=4><tr><th>Entitas</th><th>Kode</th><th>Nama</th><th>Sisa</th><th>Aman</th></tr>";
 waspada.forEach(i => html += "<tr><td>"+i.entitas+"</td><td>"+i.kode+"</td><td>"+i.nama+"</td><td>"+i.akhir+"</td><td>"+i.aman+"</td></tr>");
 html += "</table>";
 }
 html += "<p><em>GudangAI V6.3 — " + getSS().getName() + "</em></p>";
 try { MailApp.sendEmail({ to: ADMIN_EMAIL, subject: subject, htmlBody: html }); } catch(e) {}
 return { success: true, kritis: kritis.length, waspada: waspada.length, stabil };
}




// ============================================================
// 16. WEEKLY PO AUTOMATION
// ============================================================
function getWeekKey_(date) {
 const d = date instanceof Date ? new Date(date.getTime()) : new Date(date || new Date());
 const target = new Date(Date.UTC(Number(Utilities.formatDate(d, TIMEZONE, "yyyy")), Number(Utilities.formatDate(d, TIMEZONE, "MM")) - 1, Number(Utilities.formatDate(d, TIMEZONE, "dd"))));
 const day = target.getUTCDay() || 7;
 target.setUTCDate(target.getUTCDate() + 4 - day);
 const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
 const weekNo = Math.ceil((((target - yearStart) / 86400000) + 1) / 7);
 return target.getUTCFullYear() + "-W" + String(weekNo).padStart(2, "0");
}


function rolloverPOWeekIfNeeded_() {
 const props = PropertiesService.getScriptProperties();
 const currentKey = getWeekKey_(new Date());
 const storedKey = props.getProperty("GUDANGAI_PO_WEEK_KEY") || "";
 let status = null;
 try { status = getStatusPO(); } catch (e) { status = null; }
 if (!status || status.success !== true) {
 return { changed: false, success: false, code: "PO_ROLLOVER_STATUS_UNAVAILABLE",
 error: "Rollover dibatalkan: status PO aktif tidak berhasil dibaca; PO lama tidak boleh ditimpa." };
 }
 const poWeekKey = status.weekKey || storedKey || currentKey;
 const previousKey = storedKey || poWeekKey;
 if (poWeekKey === currentKey) {
 props.setProperty("GUDANGAI_PO_WEEK_KEY", currentKey);
 return { changed: false, success: true, currentKey: currentKey, previousKey: previousKey };
 }
 const snapshot = {
 weekKey: poWeekKey, capturedAt: new Date().toISOString(), noPO: status.noPO || null,
 tanggalPO: status.tanggalPO || null, periodStart: status.periodStart || null,
 periodEnd: status.periodEnd || null, periodStatus: status.periodStatus || "TERTUNDA",
 summary: status.summary || null, items: status.items || []
 };
 const serialized = JSON.stringify(snapshot);
 props.setProperty("GUDANGAI_PO_LAST_WEEK_STATUS", serialized);
 if (props.getProperty("GUDANGAI_PO_LAST_WEEK_STATUS") !== serialized) {
 return { changed: false, success: false, code: "PO_ROLLOVER_ARCHIVE_UNCONFIRMED",
 error: "Arsip PO minggu lalu tidak terkonfirmasi; PO lama dipertahankan dan PO baru tidak ditulis." };
 }
 props.setProperty("GUDANGAI_PO_WEEK_KEY", currentKey);
 return { changed: true, success: true, currentKey: currentKey, previousKey: poWeekKey,
 count: (status.items || []).length, archivedPending: (status.items || []).filter(function(item) {
 return String(item.status || "").toUpperCase() !== "SELESAI" && Number(item.qtyBelumDatang || 0) > 0;
 }).length };
}


function getPreviousPOStatus_() {
 const props = PropertiesService.getScriptProperties();
 const raw = props.getProperty("GUDANGAI_PO_LAST_WEEK_STATUS");
 if (!raw) return { weekKey: null, noPO: null, items: [], summary: null };
 try { return JSON.parse(raw); } catch (e) { return { weekKey: null, noPO: null, items: [], summary: null }; }
}


function weeklyPOAutomation() {
 const lock = LockService.getScriptLock();
 if (!lock.tryLock(PO_LOCK_TIMEOUT_MS)) return { success: false, status: "UNKNOWN", code: "PO_WEEKLY_LOCK_TIMEOUT", error: "Proses PO mingguan sedang dikerjakan proses lain." };
 try {
 const rollover = rolloverPOWeekIfNeeded_();
 if (!rollover || rollover.success === false) {
 return { success: false, status: "BLOCKED", code: rollover && rollover.code || "PO_ROLLOVER_FAILED",
 error: rollover && rollover.error || "PO baru dibatalkan karena arsip periode lama belum aman.", rollover: rollover };
 }
 const result = writePORecommendations();
 if (result.success) {
 try { refreshDashboardPOSection_({ renderCharts: true, force: true }); } catch (e) { console.error("Dashboard PO mingguan gagal: " + e.message); }
 }
 if (result.success && result.count > 0) {
 try { MailApp.sendEmail(ADMIN_EMAIL,
 "[GudangAI] Rekomendasi PO Mingguan — " + result.count + " item",
 "Sheet 'purchase order' sudah diperbarui ke B6:I.\nTotal item: " + result.count +
 "\nWaktu: " + (result.generatedAt || new Date()) +
 "\nWeek: " + (getWeekKey_(new Date())) +
 "\n\nSilakan cek sheet 'purchase order'.\nTautan: https://docs.google.com/spreadsheets/d/" + getSpreadsheetId()
 ); } catch (e) {}
 }
 return Object.assign({}, result, { rollover: rollover, currentWeek: getWeekKey_(new Date()) });
 } finally { if (lock.hasLock()) lock.releaseLock(); }
}


function emailQueueClaimKey_(payload) {
 const identity = payload.transactionId || payload.nonce || payload.batchId || JSON.stringify({
 action: payload.action, sheet: payload.sheet, kodeBarang: payload.kodeBarang,
 qty: payload.qty, tanggal: payload.tanggal, keterangan: payload.keterangan,
 transactions: payload.transactions
 });
 const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(identity));
 return "emailQueueClaim_" + Utilities.base64EncodeWebSafe(digest).substring(0, 180);
}


// ============================================================
// 17. EMAIL QUEUE — AKSES CLAUDE [V6.0]
// ============================================================
function processEmailQueue() {
 // HARD FAIL-CLOSED: email draft tidak pernah boleh menulis transaksi.
 writeAuditLogSecure("EMAIL_QUEUE", "BLOCKED", { reason: "EMAIL_QUEUE_DISABLED" }, "Email queue execution disabled.", null);
 return { success: false, status: "BLOCKED", code: "EMAIL_QUEUE_DISABLED", writeBlocked: true };
 try {
 const drafts = GmailApp.getDrafts();
 for (let i = 0; i < drafts.length; i++) {
 const draft = drafts[i];
 let msg;
 try { msg = draft.getMessage(); } catch (e) { continue; }


 const subject = msg.getSubject() || "";
 if (subject.indexOf(QUEUE_SUBJECT_TAG) !== 0) continue;


 const bodyText = msg.getPlainBody() || "";
 let payload;
 try {
 const jsonMatch = bodyText.match(/\{[\s\S]*\}/);
 if (!jsonMatch) throw new Error("Tidak ditemukan JSON valid di body draft.");
 payload = JSON.parse(jsonMatch[0]);
 } catch (parseErr) {
 writeAuditLogSecure("EMAIL_QUEUE", "PARSE_FAILED", { subject: subject, bodyPreview: bodyText.substring(0, 300) }, parseErr.message, null);
 try { draft.deleteDraft(); } catch (e2) {}
 continue;
 }


 let result;
 // Gmail queue sepenuhnya non-eksekusi. Draft lama maupun approved hanya
 // dicatat sebagai blocked lalu dihapus; tidak boleh ada side effect ke spreadsheet.
 result = { success: false, reviewRequired: true, writeBlocked: true, error: "EMAIL_QUEUE_DISABLED: queue Gmail tidak memiliki hak eksekusi; gunakan Web App/API terautentikasi." };


 writeAuditLogSecure("EMAIL_QUEUE", result.success ? "SUCCESS" : "FAILED",
 { payload: payload, result: result }, result.error || "", result.transactionId || null);
 try { draft.deleteDraft(); } catch (e3) {}
 }
 } catch (err) {
 sendErrorEmailWithCooldown("processEmailQueue", err, {});
 }
}


function installQueueTrigger() {
 let removed = 0;
 ScriptApp.getProjectTriggers().forEach(t => {
 if (t.getHandlerFunction() === "processEmailQueue") {
 ScriptApp.deleteTrigger(t);
 removed++;
 }
 });
 Logger.log("Queue write DINONAKTIFKAN; trigger lama dihapus: " + removed);
 return { success: true, disabled: true, removed: removed };
}




// ============================================================
// 18. onEdit TRIGGER [V6.0 + V6.2]
// ============================================================
function onEdit(e) {
 try {
 if (!e || !e.range) return;
 const sheetName = e.range.getSheet().getName();
 const stockSourceSheets = ["Stock CV", "Stock PT", "Stock awal", "Stock Bahan Baku"];
 const affected = stockSourceSheets.indexOf(sheetName) >= 0 || sheetName === "purchase order" || Object.keys(SHEET_CONFIG).indexOf(sheetName) >= 0;
 if (!affected) return;
 // Edit manual ikut memperbarui sumber timestamp. Untuk sumber stok, stempel dilakukan
 // setelah sinkronisasi Data Stok Per Divisi selesai, bukan sebelum sinkronisasi.
 clearMasterCache();
 markDataDirty_(sheetName);
 if (SHEET_CONFIG[sheetName]) {
 try { catatTransaksiManual_(e); }
 catch (riwErr) { console.error("Riwayat manual gagal: " + riwErr.message); }
 }
 if (stockSourceSheets.indexOf(sheetName) >= 0) {
 let syncResult = null;
 try { syncResult = syncDivisionStockLightweight_(); }
 catch (divErr) { console.error("onEdit sync divisi: " + divErr.message); }
 if (!syncResult || syncResult.success !== true) updateLastUpdateTimestamp();
 } else {
 updateLastUpdateTimestamp();
 }
 if (sheetName === "Barang masuk" || sheetName === "purchase order") {
 try { refreshDashboardPOSection_({ renderCharts: false, lightweight: true }); } catch (poErr) { console.error("Dashboard PO ringan gagal: " + poErr.message); }
 }
 } catch (err) { console.error("onEdit ringan gagal: " + err.message); }
}




// ============================================================
// 18.1 RIWAYAT TRANSAKSI — INPUT MANUAL & REKONSILIASI [V6.7.1]
// Edit manual di Barang masuk/keluar/rusak dicatat ke Riwayat Transaksi lewat
// trigger onEdit (hanya aktif untuk ketikan manusia; penulisan oleh script/PWA
// tidak memicu onEdit sehingga tidak ada pencatatan ganda). Rekonsiliasi berkala
// menjadi jaring pengaman untuk baris yang terlewat (paste besar, lock penuh).
// PWA membaca riwayat langsung dari sheet transaksi, jadi baris manual tetap
// terbaca; pencatatan ini menambah transactionId/createdAt/sumber pada baris itu.
// ============================================================
const RIWAYAT_MANUAL_MAX_ROWS = 200;
const RIWAYAT_RECONCILE_MAX_ROWS = 300;
const RIWAYAT_RECONCILE_SCAN_LIMIT = 6000;


function isManualRiwayatRecord_(rec) {
 return String((rec && rec.operation) || "").indexOf("manual") === 0;
}


function readRecentRiwayatRecords_(limit) {
 const sheet = findRiwayatSheet_();
 if (!sheet || sheet.getLastRow() < OPS_DATA_START_ROW) return [];
 const lastRow = sheet.getLastRow();
 const rowCount = Math.min(limit || IDEMPOTENCY_SCAN_LIMIT, lastRow - OPS_HEADER_ROW);
 const startRow = Math.max(OPS_DATA_START_ROW, lastRow - rowCount + 1);
 const rows = sheet.getRange(startRow, 1, lastRow - startRow + 1, IDEMPOTENCY_HEADERS.length).getValues();
 return rows.map(function(r, i) { return mapIdempotencyRow_(r, startRow + i); });
}


function syncRiwayatRows_(sheetName, rowNumbers, mode) {
 const cfg = SHEET_CONFIG[sheetName];
 const result = { success: true, created: 0, updated: 0, cancelled: 0 };
 if (!cfg || !rowNumbers || !rowNumbers.length) return result;
 const reconcile = mode === "manualReconcile";
 const lock = LockService.getScriptLock();
 if (!lock.tryLock(reconcile ? 3000 : 15000)) {
 console.error("Riwayat manual: lock tidak didapat (" + sheetName + ")");
 return { success: false, code: "LOCK_TIMEOUT", created: 0, updated: 0, cancelled: 0 };
 }
 try {
 const sheet = getSS().getSheetByName(sheetName);
 if (!sheet) return { success: false, code: "SHEET_NOT_FOUND", created: 0, updated: 0, cancelled: 0 };
 getIdempotencyLedgerSheet_();
 const byRow = Object.create(null);
 readRecentRiwayatRecords_(reconcile ? RIWAYAT_RECONCILE_SCAN_LIMIT : IDEMPOTENCY_SCAN_LIMIT).forEach(function(rec) {
 if (rec.sheet === sheetName && Number(rec.dataRow) > 0 && rec.status === "APPLIED") byRow[String(rec.dataRow)] = rec;
 });


 const rows = rowNumbers.slice().sort(function(a, b) { return a - b; });
 const minRow = rows[0];
 const block = sheet.getRange(minRow, 1, rows[rows.length - 1] - minRow + 1, 7).getValues();
 const iso = new Date().toISOString();
 const jenis = RIWAYAT_JENIS_MAP[sheetName] || "";


 rows.forEach(function(rowNumber) {
 const v = block[rowNumber - minRow];
 if (!v) return;
 const kode = String(v[2] == null ? "" : v[2]).trim();
 const qtyRaw = v[5];
 const qtyEmpty = qtyRaw === "" || qtyRaw == null;
 const existing = byRow[String(rowNumber)] || null;


 if (!kode && qtyEmpty) {
 if (!reconcile && existing && isManualRiwayatRecord_(existing)) {
 updateIdempotencyRecord_(existing, { status: "DIBATALKAN", writeOccurred: false, details: "Baris dikosongkan manual " + iso });
 result.cancelled++;
 }
 return;
 }
 if (!kode || qtyEmpty) return; // baris belum lengkap: tunggu sampai kode & qty terisi


 const qtyVal = typeof qtyRaw === "number" ? qtyRaw : String(qtyRaw).trim();
 const tgl = normalizeTransactionDateKey_(v[1]);
 const nama = String(v[3] == null ? "" : v[3]);
 const satuan = String(v[4] == null ? "" : v[4]);
 const ket = String(v[6] == null ? "" : v[6]).substring(0, 1000);
 const sameItem = existing && String(existing.kodeBarang).trim().toUpperCase() === kode.toUpperCase();


 if (sameItem) {
 if (reconcile) return;
 if (isManualRiwayatRecord_(existing)) {
 const changed = Number(existing.qty) !== Number(qtyVal) || existing.keterangan !== ket ||
 existing.tanggal !== tgl || existing.nama !== nama || existing.satuan !== satuan;
 if (changed) {
 updateIdempotencyRecord_(existing, { qty: qtyVal, tanggal: tgl, nama: nama, satuan: satuan, keterangan: ket,
 status: "APPLIED", writeOccurred: true, details: "Diedit manual " + iso });
 result.updated++;
 }
 } else if (Number(existing.qty) !== Number(qtyVal) && String(existing.details).indexOf("Diedit manual") < 0) {
 updateIdempotencyRecord_(existing, { details: (existing.details ? existing.details + " | " : "") + "Diedit manual " + iso });
 result.updated++;
 }
 return;
 }


 const stampId = Utilities.formatDate(new Date(), TIMEZONE, "yyyyMMdd-HHmmss");
 const txId = "MANUAL-" + stampId + "-" + jenis + "-" + rowNumber;
 appendIdempotencyRecord_({
 createdAt: iso, transactionId: txId, nonce: txId + "-" + Date.now(), requestId: txId, deviceId: "SPREADSHEET",
 operation: mode, sheet: sheetName, entitas: "", kodeBarang: kode, qty: qtyVal, tanggal: tgl,
 status: "APPLIED", dataRow: rowNumber, writeOccurred: true, jenis: jenis, nama: nama, satuan: satuan, keterangan: ket,
 details: reconcile ? "Rekonsiliasi otomatis (waktu = saat terdeteksi)" : "Input manual di spreadsheet"
 });
 result.created++;
 });
 return result;
 } finally {
 lock.releaseLock();
 }
}


function catatTransaksiManual_(e) {
 const range = e.range;
 const sheetName = range.getSheet().getName();
 const cfg = SHEET_CONFIG[sheetName];
 if (!cfg || range.getColumn() > 7) return;
 const first = Math.max(range.getRow(), cfg.headerRow + 1);
 const last = Math.min(range.getLastRow(), first + RIWAYAT_MANUAL_MAX_ROWS - 1);
 if (last < first) return;
 const rows = [];
 for (let r = first; r <= last; r++) rows.push(r);
 syncRiwayatRows_(sheetName, rows, "manualEdit");
}


// Jaring pengaman: catat baris transaksi terbaru yang belum punya riwayat.
// Bisa dijalankan manual dari editor: rekonsiliasiRiwayatTransaksi({ hari: 7 })
function rekonsiliasiRiwayatTransaksi(options) {
 options = options || {};
 const requested = Number(options.hari);
 const hari = Number.isFinite(requested) && requested > 0 ? Math.min(31, Math.floor(requested)) : 2;
 const cutoff = new Date();
 cutoff.setDate(cutoff.getDate() - hari);
 const cutoffKey = Utilities.formatDate(cutoff, TIMEZONE, "yyyy-MM-dd");
 const out = { success: true, hari: hari, sheets: {} };
 Object.keys(SHEET_CONFIG).forEach(function(name) {
 const cfg = SHEET_CONFIG[name];
 const sheet = getSS().getSheetByName(name);
 if (!sheet) return;
 const last = getRealLastDataRow(sheet, cfg);
 if (last <= cfg.headerRow) return;
 const start = Math.max(cfg.headerRow + 1, last - RIWAYAT_RECONCILE_MAX_ROWS + 1);
 const dates = sheet.getRange(start, 2, last - start + 1, 1).getValues();
 const rows = [];
 dates.forEach(function(d, i) {
 const key = normalizeTransactionDateKey_(d[0]);
 if (key && key >= cutoffKey) rows.push(start + i);
 });
 out.sheets[name] = syncRiwayatRows_(name, rows, "manualReconcile");
 });
 return out;
}




// ============================================================
// 18.5 LIGHTWEIGHT CACHE / MAINTENANCE
// ============================================================
function markDataDirty_(source) {
 try {
 PropertiesService.getScriptProperties().setProperty(DIRTY_FLAG_KEY, JSON.stringify({ dirtyAt: new Date().toISOString(), source: source || "unknown" }));
 } catch (e) {}
}


function clearDataDirty_() {
 try { PropertiesService.getScriptProperties().deleteProperty(DIRTY_FLAG_KEY); } catch (e) {}
}


function isDataDirty_() {
 try { return !!PropertiesService.getScriptProperties().getProperty(DIRTY_FLAG_KEY); } catch (e) { return false; }
}


function maintenanceCleanup(force) {
 const props = PropertiesService.getScriptProperties();
 const now = Date.now();
 let last = 0;
 try { last = Number(props.getProperty(CACHE_MAINTENANCE_KEY) || 0); } catch (e) {}
 if (!force && last && now - last < 6 * 60 * 60 * 1000) {
 return { success: true, skipped: true, reason: "maintenance interval belum jatuh tempo" };
 }
 const removed = [];
 try {
 CacheService.getScriptCache().removeAll(["masterMap", "batchResult_maintenance", "dashboardData", "stockSnapshot"]);
 } catch (e) {}
 // CacheService tidak menyediakan enumerasi semua key; key dinamis akan expire sendiri.
 // Yang bisa dibersihkan dengan aman adalah metadata durable yang memang bersifat sementara.
 try {
 const all = props.getProperties();
 Object.keys(all).forEach(function(key) {
 if (key.indexOf("emailSent_") !== 0 && key.indexOf("emailQueueClaim_") !== 0) return;
 const raw = all[key];
 let ts = Number(raw);
 if (!ts) { try { ts = new Date(JSON.parse(raw).claimedAt).getTime(); } catch (e) {} }
 if (ts && now - ts > 7 * 24 * 60 * 60 * 1000) { props.deleteProperty(key); removed.push(key); }
 });
 } catch (e) {}
 try { props.setProperty(CACHE_MAINTENANCE_KEY, String(now)); } catch (e) {}
 return { success: true, removedProperties: removed.length, cacheService: "TTL-based; static keys invalidated", dirty: isDataDirty_(), ranAt: new Date(now).toISOString() };
}


// ============================================================
// 19. SETUP ENVIRONMENT [V6.3 UNIFIED]
// ============================================================
function setupEnvironment() {
 const ss = SpreadsheetApp.getActiveSpreadsheet();
 if (!ss) throw new Error("Jalankan dari dalam spreadsheet.");


 const props = PropertiesService.getScriptProperties();
 props.setProperty("SPREADSHEET_ID", ss.getId());
 console.log("SPREADSHEET_ID = " + ss.getId() + " (" + ss.getName() + ")");
 try { setupConfigSheet(); } catch (configErr) { console.error("Config sheet gagal dibuat: " + configErr.message); }
 try { getIdempotencyLedgerSheet_(); } catch (ledgerErr) { console.error("Riwayat Transaksi gagal dibuat: " + ledgerErr.message); }
 try { formatOperationalSheets_(); } catch (visualErr) { console.error("Format sheet operasional gagal: " + visualErr.message); }


 if (!props.getProperty("API_SECRET")) {
 const secret = Utilities.getUuid().replace(/-/g,"") + Utilities.getUuid().replace(/-/g,"").substring(0,16);
 props.setProperty("API_SECRET", secret);
 console.log("API_SECRET baru dibuat dan disimpan; nilai secret tidak dicetak ke log.");
 } else {
 console.log("API_SECRET sudah ada.");
 }


 // Hapus trigger lama
 ScriptApp.getProjectTriggers().forEach(t => {
 const fn = t.getHandlerFunction();
 if (["sendDailyStockReport","weeklyPOAutomation","logDailySnapshot","processEmailQueue","sendWeeklyPOReport","refreshDashboard","refreshAllData","onEdit"].indexOf(fn) >= 0) {
 ScriptApp.deleteTrigger(t);
 }
 });


 // Setup trigger baru
 ScriptApp.newTrigger("sendDailyStockReport").timeBased().everyDays(1).atHour(7).create();
 ScriptApp.newTrigger("weeklyPOAutomation").timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).create();
 ScriptApp.newTrigger("logDailySnapshot").timeBased().everyDays(1).atHour(23).create();
 // processEmailQueue sengaja tidak dijadwalkan; seluruh queue write fail-closed.
 ScriptApp.newTrigger("refreshAllData").timeBased().everyMinutes(15).create();
 // Installable onEdit trigger agar perubahan manual pada semua sumber stok
 // dapat menjalankan sinkronisasi yang membutuhkan otorisasi SpreadsheetApp.
 ScriptApp.newTrigger("onEdit").forSpreadsheet(ss).onEdit().create();


 _cachedSS = null;
 _resolvedSpreadsheetId = null;
 updateLastUpdateTimestamp();
 // Setup tidak lagi memaksa rebuild Dashboard/Data Stok Per Divisi.
 // Format awal tetap tersedia melalui maintenance/refresh manual.
 try { maintenanceCleanup(true); } catch (maintenanceErr) { console.error("Maintenance awal gagal: " + maintenanceErr.message); }


 const activeMonth = getActiveMonth();
 console.log("=== setupEnvironment BACKEND GudangAI-69 " + BACKEND_VERSION + " SELESAI ===");
 console.log("Spreadsheet: " + ss.getName());
 console.log("Bulan aktif: " + activeMonth.nama + " " + activeMonth.tahun);
 console.log("Trigger: sendDailyStockReport(07:00), weeklyPOAutomation(Senin 08:00), logDailySnapshot(23:00), queue write disabled, refreshAllData(15min)");
 try {
 const masterNow = getAllStock("ALL");
 console.log("Total master data aktual: " + (masterNow && masterNow.count != null ? masterNow.count : 0));
 } catch (countErr) { console.log("Total master data aktual: gagal dibaca — " + countErr.message); }


 return { success: true, spreadsheetId: ss.getId(), spreadsheetName: ss.getName(), activeMonth: activeMonth,
 title: APP_TITLE, configSheet: CONFIG_SHEET_NAME,
 message: "Backend V6.5 optimized siap. Trigger dipertahankan; jalur transaksi/onEdit tidak lagi rebuild struktur Dashboard/Data Stok Per Divisi." };
}


function generateRandomSecret() {
 return Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "").substring(0, 16);
}


function resetApiSecret() {
 const newSecret = generateRandomSecret();
 PropertiesService.getScriptProperties().setProperty("API_SECRET", newSecret);
 Logger.log("API_SECRET direset; nilai secret tidak dicetak ke log.");
 return newSecret;
}




// ============================================================
// 20. TEST FUNCTIONS [V6.0]
// ============================================================
function testAddTransaction(executeApproved) {
 const request = { sheet: "Barang masuk", entitas: "CV", kodeBarang: "CV-0001", qty: 1,
 tanggal: Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT), keterangan: "TEST DRY-RUN V6.4.4+OUTBOX" };
 if (executeApproved === true) {
 request.transactionId = "TEST-" + Utilities.getUuid();
 request.nonce = request.transactionId;
 request.queueApproved = true;
 request._syncMode = true;
 return syncTransaction(request);
 }
 const result = validateTransactionRequest_(request, { requireDate: true, requireEntity: true });
 Logger.log(JSON.stringify(result, null, 2));
 return result;
}


function testConnection() {
 const ss = getSS();
 const month = getActiveMonth();
 Logger.log("Koneksi OK: " + ss.getName() + " | Bulan: " + month.nama + " " + month.tahun);
 return { success: true, name: ss.getName(), month: month, version: BACKEND_VERSION, build: BACKEND_BUILD };
}




// ============================================================
// END OF FILE — BACKEND GudangAI-69 V6.4 — UNIFIED
// ============================================================




// ============================================================
// 24. V6.5.3 SYNC HARDENING — CONNECTION / DELTA / STATUS PO
// ============================================================
function sha256Short_(text) {
 try {
 return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text))).substring(0, 32);
 } catch (e) { return ""; }
}


function setSyncVersions_(masterVersion, stockVersion, isoTime) {
 try {
 const props = PropertiesService.getScriptProperties();
 if (masterVersion) props.setProperty(MASTER_VERSION_KEY, masterVersion);
 if (stockVersion) props.setProperty(STOCK_VERSION_KEY, stockVersion);
 if (isoTime) props.setProperty(LAST_UPDATE_ISO_KEY, isoTime);
 } catch (e) {}
}


function getCachedSyncVersions_() {
 const props = PropertiesService.getScriptProperties();
 return { masterVersion: props.getProperty(MASTER_VERSION_KEY) || null, stockVersion: props.getProperty(STOCK_VERSION_KEY) || null, lastUpdateISO: props.getProperty(LAST_UPDATE_ISO_KEY) || null };
}


function getHealthStatus_(body) {
 const now = new Date();
 const versions = getCachedSyncVersions_();
 let ledger = { status: "UNKNOWN", rows: 0 };
 try {
 const sh = findRiwayatSheet_();
 ledger = { status: sh ? "OK" : "MISSING", rows: sh ? Math.max(0, sh.getLastRow() - OPS_HEADER_ROW) : 0 };
 } catch (e) { ledger = { status: "ERROR", rows: 0, error: e.message }; }
 return { success: true, status: "OK", code: "HEALTHY", version: BACKEND_VERSION, build: BACKEND_BUILD, title: APP_TITLE,
 requestId: body && body.requestId || null, spreadsheet: getSS().getName(), activePeriod: getActiveMonth(),
 serverTime: now.toISOString(), lastUpdate: getLastUpdateTimestamp(), lastUpdateISO: versions.lastUpdateISO || now.toISOString(),
 masterVersion: versions.masterVersion, stockVersion: versions.stockVersion, ledger: ledger,
 sync: { heartbeatSeconds: SYNC_HEARTBEAT_INTERVAL_SEC, circuitFailureThreshold: CIRCUIT_FAILURE_THRESHOLD, circuitWindowMs: CIRCUIT_FAILURE_WINDOW_MS } };
}


function computeDeterministicVersions_(items) {
 const rows = (items || []).map(function(i) {
 return { kode: String(i.kode || "").trim(), nama: String(i.nama || "").trim(), satuan: String(i.satuan || "").trim(), divisi: String(i.divisi || "").trim(), entitas: String(i.entitas || "").trim().toUpperCase(), stockAman: Number(i.stockAman) || 0, stockAkhir: Number(i.stockAkhir) || 0, stockValue: Number(i.stockValue || i.nilaiStok || 0) || 0 };
 }).sort(function(a,b) { return (a.entitas + "|" + a.kode).localeCompare(b.entitas + "|" + b.kode); });
 return { masterVersion: sha256Short_(JSON.stringify(rows.map(function(i){return [i.entitas,i.kode,i.nama,i.satuan,i.divisi,i.stockAman];}))), stockVersion: sha256Short_(JSON.stringify(rows.map(function(i){return [i.entitas,i.kode,i.stockAkhir,i.stockValue];}))) };
}


function getStockDelta(body) {
 const sinceRaw = String(body && (body.sinceTimestamp || body.since || "") || "").trim();
 if (!sinceRaw) return { success: false, status: "REJECTED", code: "SINCE_TIMESTAMP_REQUIRED", error: "sinceTimestamp wajib diisi untuk delta-sync." };
 const since = new Date(sinceRaw);
 if (isNaN(since.getTime())) return { success: false, status: "REJECTED", code: "INVALID_TIMESTAMP", error: "sinceTimestamp tidak valid." };
 const entitas = String(body && body.entitas || "ALL").toUpperCase();
 const log = getSS().getSheetByName("System Log");
 const affected = {};
 if (log && log.getLastRow() >= OPS_DATA_START_ROW) {
 const rows = log.getRange(OPS_DATA_START_ROW,1,log.getLastRow()-OPS_HEADER_ROW,6).getValues();
 rows.forEach(function(r) {
 const ts = new Date(r[0]);
 if (isNaN(ts.getTime()) || ts <= since) return;
 const action = String(r[2] || "");
 if (action !== "WRITE_TRANSACTION") return;
 let d = {}; try { d = JSON.parse(String(r[4] || "{}")); } catch(e) {}
 const e = String(d.entitas || "").toUpperCase();
 const k = String(d.kode || d.kodeBarang || "").trim();
 if (!k || (entitas !== "ALL" && e !== entitas)) return;
 affected[(e || "ALL") + "|" + k] = { entitas: e || null, kode: k };
 });
 }
 const items = [];
 Object.keys(affected).forEach(function(key) {
 const a = affected[key];
 const found = getStockByCode(a.kode, a.entitas || undefined);
 if (found && found.success) items.push(found);
 });
 items.sort(function(a,b){ return (String(a.entitas)+"|"+String(a.kode)).localeCompare(String(b.entitas)+"|"+String(b.kode)); });
 const versions = getCurrentSyncVersions_();
 return { success: true, status: "OK", mode: "DELTA", sinceTimestamp: since.toISOString(), generatedAt: new Date().toISOString(), count: items.length, items: items, masterVersion: versions.masterVersion, stockVersion: versions.stockVersion, lastUpdate: getLastUpdateTimestamp() };
}


function formatPOPeriodDate_(value) {
 const match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
 return match ? match[3] + "-" + match[2] + "-" + match[1] : String(value || "-");
}


function getPOPeriodBounds_(poDate) {
 if (!(poDate instanceof Date) || isNaN(poDate.getTime())) return null;
 const poKey = Utilities.formatDate(poDate, TIMEZONE, "yyyy-MM-dd");
 const p = poKey.split("-").map(Number);
 const dateUtc = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
 const day = dateUtc.getUTCDay() || 7;
 const monday = new Date(dateUtc.getTime());
 monday.setUTCDate(monday.getUTCDate() - day + 1);
 const nextMonday = new Date(monday.getTime());
 nextMonday.setUTCDate(nextMonday.getUTCDate() + 7);
 const sunday = new Date(nextMonday.getTime());
 sunday.setUTCDate(sunday.getUTCDate() - 1);
 return {
 poStart: poKey,
 periodStart: Utilities.formatDate(monday, "UTC", "yyyy-MM-dd"),
 periodEnd: Utilities.formatDate(sunday, "UTC", "yyyy-MM-dd"),
 periodEndExclusive: Utilities.formatDate(nextMonday, "UTC", "yyyy-MM-dd"),
 weekKey: getWeekKey_(poDate)
 };
}


function getPOInfoFromHeader_(sheet) {
 // Pembacaan sederhana & efisien: tanggal hanya dari baris 4, No PO dari baris 4/5.
 // Tidak bergantung pada kode unik rumit di keterangan untuk menentukan tanggal PO.
 const width = Math.max(9, sheet.getLastColumn());
 const dateRow = sheet.getRange(PO_DATE_ROW, 1, 1, width).getDisplayValues()[0];
 const headerRow = sheet.getRange(PO_HEADER_ROW, 1, 1, width).getDisplayValues()[0];
 let tanggal = null;
 let noPO = null;


 // 1) Tanggal PO = baris 4 saja
 for (let i = 0; i < dateRow.length; i++) {
 const cell = String(dateRow[i] || "").trim();
 if (!cell) continue;
 const labeled = cell.match(/TANGGAL\s*:\s*(.+)/i);
 if (labeled) {
 tanggal = parseTransactionDate_(labeled[1].trim());
 if (tanggal) break;
 }
 const direct = parseTransactionDate_(cell);
 if (direct) { tanggal = direct; break; }
 }


 // 2) No PO dari baris 4 atau 5 (teks "NO PO : xxx")
 const sources = dateRow.concat(headerRow);
 for (let i = 0; i < sources.length; i++) {
 const cell = String(sources[i] || "");
 const m = cell.match(/NO\s*PO\s*[:#\-]?\s*([A-Za-z0-9._\/\-]+)/i);
 if (m) { noPO = String(m[1]).trim(); break; }
 }


 const period = tanggal ? getPOPeriodBounds_(tanggal) : null;
 return {
 noPO: noPO,
 tanggal: tanggal,
 weekKey: period ? period.weekKey : null,
 periodStart: period ? period.periodStart : null,
 periodEnd: period ? period.periodEnd : null,
 periodEndExclusive: period ? period.periodEndExclusive : null,
 tanggalText: tanggal ? Utilities.formatDate(tanggal, TIMEZONE, DATE_FORMAT) : null
 };
}


function normalizePONameKey_(value) {
 return String(value == null ? '' : value).toLowerCase().replace(/[“”‘’]/g, '').replace(/\s+/g, ' ').trim();
}


function canonicalPONameKey_(value) {
 let s = normalizePONameKey_(value)
 .replace(/\(\s*knuckle\s*\)/g, '')
 .replace(/\(\s+/g, '(')
 .replace(/\s+\)/g, ')')
 .replace(/\s*-\s*/g, ' ')
 .replace(/krongkongan/g, 'kerongkongan')
 .replace(/chiken/g, 'chicken')
 .replace(/es\s*cream/g, 'ice cream')
 .replace(/\s+/g, ' ')
 .trim();
 return s;
}


function getPORequestStatus(body) {
 const requestId = String(body && (body.requestId || body.transactionId) || "").trim();
 if (!requestId) return { success: false, status: "REJECTED", code: "IDENTITY_REQUIRED", error: "requestId wajib diisi." };
 const rec = findIdempotencyRecord_(requestId, requestId);
 if (!rec || rec.operation !== "writePurchaseOrder") {
 return { success: false, status: "NOT_FOUND", code: "PO_REQUEST_NOT_FOUND", requestId: requestId, writeOccurred: false };
 }
 const details = String(rec.details || "");
 let payload = null;
 try { payload = JSON.parse(details); } catch (e) {}
 return { success: rec.status === "APPLIED" || rec.status === "COMPLETED", status: rec.status || "UNKNOWN", code: rec.errorCode || "PO_LEDGER_FOUND", requestId: requestId, writeOccurred: rec.writeOccurred, row: rec.dataRow || null, record: rec, result: payload };
}


function recordPOArrival(body) {
 body = body || {};
 const requestId = String(body.requestId || "").trim();
 const transactionId = String(body.transactionId || (requestId ? "POARR-" + requestId : "")).trim();
 const qty = Number(body.qtyDatangBaru != null ? body.qtyDatangBaru : body.qtyDatang);
 if (!requestId) return { success: false, status: "REJECTED", code: "REQUEST_ID_REQUIRED", error: "requestId wajib untuk kedatangan PO." };
 if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_QTY) return { success: false, status: "REJECTED", code: "INVALID_QTY", error: "Qty kedatangan harus lebih dari 0 dan <= " + MAX_QTY + "." };


 const ss = getSS();
 const po = ss.getSheetByName("purchase order");
 if (!po) return { success: false, status: "REJECTED", code: "PO_SHEET_NOT_FOUND", error: "Sheet purchase order tidak ditemukan." };
 const last = po.getLastRow();
 if (last < PO_DATA_START_ROW) return { success: false, status: "REJECTED", code: "PO_EMPTY", error: "Tabel purchase order kosong." };


 const rows = po.getRange(PO_DATA_START_ROW, PO_DATA_START_COL, last - PO_DATA_START_ROW + 1, PO_DATA_NUM_COLS).getDisplayValues();
 const wantedNo = body.itemNo == null ? "" : String(body.itemNo).trim();
 const wantedName = normalizePONameKey_(body.nama || "");
 let found = null;
 rows.forEach(function(r, idx) {
 if (found) return;
 const no = String(r[0] || "").trim();
 const nama = String(r[1] || "").trim();
 if (!nama) return;
 if ((wantedNo && no === wantedNo) || (wantedName && normalizePONameKey_(nama) === wantedName)) {
 found = { row: idx + PO_DATA_START_ROW, no: no || String(idx + 1), nama: nama, poCV: toNumber_(r[4]), poPT: toNumber_(r[5]), total: Math.max(0, toNumber_(r[6]) || toNumber_(r[4]) + toNumber_(r[5])) };
 }
 });
 if (!found) return { success: false, status: "REJECTED", code: "PO_ITEM_NOT_FOUND", error: "Item PO tidak ditemukan." };


 const poInfo = getPOInfoFromHeader_(po);
 const arrivalDate = parseTransactionDate_(body.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT));
 if (!poInfo.tanggal || !poInfo.periodEndExclusive || !arrivalDate) {
 return { success: false, status: "REJECTED", code: "PO_PERIOD_DATE_INVALID", error: "Tanggal PO atau tanggal kedatangan tidak valid." };
 }
 const arrivalKey = Utilities.formatDate(arrivalDate, TIMEZONE, "yyyy-MM-dd");
 const poStartKey = Utilities.formatDate(poInfo.tanggal, TIMEZONE, "yyyy-MM-dd");
 if (arrivalKey < poStartKey || arrivalKey >= poInfo.periodEndExclusive) {
 return { success: false, status: "REJECTED", code: "PO_PERIOD_MISMATCH",
 error: "Kedatangan berada di luar periode PO " + poInfo.periodStart + " s.d. " + poInfo.periodEnd + ".",
 periodStart: poInfo.periodStart, periodEnd: poInfo.periodEnd, tanggalKedatangan: arrivalKey };
 }


 const entityInfo = normalizeEntityGroup_(body.entitas || body.entity, body.kode || body.kodeBarang);
 let entitas = entityInfo.valid ? entityInfo.entitas : "";
 if (!entitas) {
 if (found.poCV > 0 && found.poPT <= 0) entitas = "CV";
 else if (found.poPT > 0 && found.poCV <= 0) entitas = "PT";
 else return { success: false, status: "REJECTED", code: "PO_ENTITY_REQUIRED", error: "Item PO memiliki kebutuhan CV dan PT. Pilih entitas kedatangan: CV atau PT." };
 }
 const entityPOQty = entitas === "CV" ? found.poCV : found.poPT;
 if (entityPOQty <= 0) return { success: false, status: "REJECTED", code: "PO_ENTITY_NOT_ELIGIBLE", error: "Item PO tidak memiliki kebutuhan " + entitas + "." };


 let kode = String(body.kode || body.kodeBarang || "").trim();
 if (!kode) {
 const all = getAllStock(entitas);
 const candidates = all.success ? all.items.filter(function(it) { return normalizePONameKey_(it.nama) === normalizePONameKey_(found.nama); }) : [];
 if (candidates.length !== 1) return { success: false, status: "REJECTED", code: "PO_CODE_AMBIGUOUS", error: "Kode master untuk item PO ambigu/tidak ditemukan pada " + entitas + "." };
 kode = candidates[0].kode;
 }
 const stock = getStockByCode(kode, entitas);
 if (!stock || !stock.success) return { success: false, status: "REJECTED", code: "PO_CODE_ENTITY_MISMATCH", error: "Kode item tidak cocok dengan entitas " + entitas + "." };


 const tx = addTransaction({
 action: "addTransaction", operation: "addTransaction", sheet: "Barang masuk", entitas: entitas, kodeBarang: kode, qty: qty,
 tanggal: body.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT),
 keterangan: "DATANG PO " + (getPOInfoFromHeader_(po).noPO || "-") + " [ITEM : " + String(found.no).padStart(2, "0") + "]",
 requestId: requestId, transactionId: transactionId, nonce: String(body.nonce || transactionId), queueApproved: true, client: body.client || {}
 });
 if (!tx || tx.success !== true || tx.writeOccurred !== true) return Object.assign({}, tx || { success: false }, { code: (tx && tx.code) || "PO_ARRIVAL_WRITE_FAILED" });
 return { success: true, status: "APPLIED", code: "PO_ARRIVAL_APPLIED", itemNo: found.no, nama: found.nama, kode: kode, entitas: entitas, qtyDatangBaru: qty, transactionId: tx.transactionId, readBack: tx.readBack || null, message: "Kedatangan PO tercatat sebagai Barang masuk." };
}


function isNonSupplierArrival_(keterangan) {
 const k = String(keterangan || "").trim().toUpperCase();
 if (!k) return false;
 if (/\bMUTASI\b/.test(k)) return true;
 if (/RETURT?/.test(k)) return true;
 if (/\bTAMBAHAN\b/.test(k)) return true;
 return false;
}

function getStatusPO_currentSnapshot_(body) {
 body = body || {};
 const ss = getSS();
 const po = ss.getSheetByName("purchase order");
 const masuk = ss.getSheetByName("Barang masuk");
 if (!po) return { success: false, status: "ERROR", code: "PO_SHEET_NOT_FOUND", error: "Sheet 'purchase order' tidak ditemukan" };
 if (!masuk) return { success: false, status: "ERROR", code: "INBOUND_SHEET_NOT_FOUND", error: "Sheet 'Barang masuk' tidak ditemukan" };

 const info = getPOInfoFromHeader_(po);
 const noPO = info.noPO;
 const last = po.getLastRow();
 const rows = last >= PO_DATA_START_ROW
 ? po.getRange(PO_DATA_START_ROW, PO_DATA_START_COL, last - PO_DATA_START_ROW + 1, PO_DATA_NUM_COLS).getDisplayValues()
 : [];
 const allStockForPO_ = getAllStock("ALL").items || [];

 // Jendela kedatangan PO sederhana: mulai tanggal PO dibuat s.d. 1 minggu ke depan (7 hari inklusif)
 const poKey = info.tanggal ? Utilities.formatDate(info.tanggal, TIMEZONE, "yyyy-MM-dd") : null;
 const effectiveEndExclusive = info.periodEndExclusive || null;

 // Peta kedatangan PO berbasis tanggal + nama barang (kecualikan mutasi / retur / tambahan)
 const arrivalsByCanonList = Object.create(null);
 const ignoredTransfers = [];

 if (masuk.getLastRow() >= 4 && poKey && effectiveEndExclusive) {
 const a = masuk.getRange(4, 2, masuk.getLastRow() - 3, 6).getValues();
 for (let i = 0; i < a.length; i++) {
 const r = a[i];
 const tanggalMasuk = parseTransactionDate_(r[0]);
 if (!tanggalMasuk) continue;
 const masukKey = Utilities.formatDate(tanggalMasuk, TIMEZONE, "yyyy-MM-dd");
 if (masukKey < poKey || masukKey >= effectiveEndExclusive) continue;
 const qty = Math.max(0, toNumber_(r[4]));
 if (qty <= 0) continue;
 const kodeMasuk = String(r[1] || "").trim().toUpperCase();
 const namaMasuk = String(r[2] || "").trim();
 const ket = String(r[5] || "").trim();

 if (isNonSupplierArrival_(ket)) {
 ignoredTransfers.push({ tanggal: masukKey, kode: kodeMasuk, nama: namaMasuk, qty: qty, keterangan: ket });
 continue;
 }

 const cKey = canonicalPONameKey_(namaMasuk);
 if (cKey) {
 if (!arrivalsByCanonList[cKey]) arrivalsByCanonList[cKey] = [];
 arrivalsByCanonList[cKey].push({ tanggal: masukKey, kode: kodeMasuk, nama: namaMasuk, qty: qty, keterangan: ket, remaining: qty });
 }
 }
 }

 const items = [];
 let totalAktif = 0, totalKonfirmasi = 0, itemMenunggu = 0, itemSebagian = 0, itemSelesai = 0;
 let totalKonfirmasiQty = 0, totalPOQty = 0, totalMismatchCount = 0;

 rows.forEach(function(r, idx) {
 if (!String(r.join("")).trim()) return;
 const no = Number(r[0]) || idx + 1;
 const nama = String(r[1] || "").trim();
 const poCV = Math.max(0, toNumber_(r[4]));
 const poPT = Math.max(0, toNumber_(r[5]));
 const sumCvPt = poCV + poPT;
 const rawTotal = Math.max(0, toNumber_(r[6]));
 const total = rawTotal > 0 ? rawTotal : sumCvPt;
 if (!nama || total <= 0) return;

 const totalMismatch = rawTotal > 0 && sumCvPt > 0 && rawTotal !== sumCvPt;
 if (totalMismatch) totalMismatchCount++;

 const canonKey = canonicalPONameKey_(nama);
 let datang = 0;
 const arrivalDetails = [];

 // Pencocokan sederhana FIFO berdasarkan tanggal dalam jendela 1 minggu + nama barang kanonik
 if (datang < total && canonKey && arrivalsByCanonList[canonKey]) {
 arrivalsByCanonList[canonKey].forEach(function(ev) {
 if (datang >= total || ev.remaining <= 0) return;
 const take = Math.min(total - datang, ev.remaining);
 ev.remaining -= take;
 datang += take;
 arrivalDetails.push({ tanggal: ev.tanggal, kode: ev.kode, qtyDialokasikan: take, keterangan: ev.keterangan, matchType: "DATE_AND_NAME_FIFO" });
 });
 }

 const belumDatang = Math.max(0, total - datang);
 const status = datang <= 0 ? "MENUNGGU" : (datang < total ? "SEBAGIAN" : "SELESAI");
 totalPOQty += total;
 totalKonfirmasiQty += datang;
 if (status === "SELESAI") { itemSelesai++; totalKonfirmasi++; }
 else if (status === "SEBAGIAN") { itemSebagian++; totalAktif++; }
 else { itemMenunggu++; totalAktif++; }

 // Cocokkan kode di CV, PT, dan Bahan Baku (BBCV-* / BBPT-*)
 const cvCandidates = allStockForPO_.filter(function(it) {
 const ent = String(it.entitas || "").toUpperCase();
 const kd = String(it.kode || "").toUpperCase();
 return (ent === "CV" || kd.indexOf("BBCV-") === 0) && canonicalPONameKey_(it.nama) === canonKey;
 });
 const ptCandidates = allStockForPO_.filter(function(it) {
 const ent = String(it.entitas || "").toUpperCase();
 const kd = String(it.kode || "").toUpperCase();
 return (ent === "PT" || kd.indexOf("BBPT-") === 0) && canonicalPONameKey_(it.nama) === canonKey;
 });

 const tglKedatanganDate = parseTransactionDate_(r[7]);
 const tglKedatangan = tglKedatanganDate ? Utilities.formatDate(tglKedatanganDate, TIMEZONE, "yyyy-MM-dd") : null;

 items.push({
 no: no, itemNo: no, nama: nama, totalPO: total, qtyPO: total,
 poCV: poCV, poPT: poPT, sumCvPt: sumCvPt, totalMismatch: totalMismatch,
 kodeCV: cvCandidates.length === 1 ? cvCandidates[0].kode : null,
 kodePT: ptCandidates.length === 1 ? ptCandidates[0].kode : null,
 qtyDatang: datang, qtyBelumDatang: belumDatang, status: status,
 arrivalDetails: arrivalDetails,
 tanggalPO: poKey,
 tglKedatangan: tglKedatangan,
 kodeUnik: noPO ? ("No : " + noPO + "[ ITEM : " + String(no).padStart(2, "0") + " ]") : null,
 progressPct: total ? Math.min(100, Math.round((datang / total) * 1000) / 10) : 0
 });
 });

 const todayKey = Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd");
 const totalSisaQty = Math.max(0, totalPOQty - totalKonfirmasiQty);
 return {
 success: true,
 readOnly: true,
 noPO: noPO || null,
 weekKey: info.weekKey || null,
 periodStart: info.periodStart || poKey,
 periodEnd: info.periodEnd || null,
 periodStatus: poKey && effectiveEndExclusive && todayKey >= poKey && todayKey < effectiveEndExclusive ? "AKTIF" : (poKey ? "SELESAI" : "KOSONG"),
 tanggalPO: poKey,
 windowStart: poKey,
 windowEndExclusive: effectiveEndExclusive,
 totalItems: items.length,
 totalAktif: totalAktif,
 totalKonfirmasi: totalKonfirmasi,
 itemMenunggu: itemMenunggu,
 itemSebagian: itemSebagian,
 itemSelesai: itemSelesai,
 totalPOQty: totalPOQty,
 totalKonfirmasiQty: totalKonfirmasiQty,
 totalSisaQty: totalSisaQty,
 totalMismatchCount: totalMismatchCount,
 summary: {
 totalItems: items.length,
 itemMenunggu: itemMenunggu,
 itemSebagian: itemSebagian,
 itemSelesai: itemSelesai,
 totalPOQty: totalPOQty,
 totalKonfirmasiQty: totalKonfirmasiQty,
 totalSisaQty: totalSisaQty
 },
 ignoredTransferCount: ignoredTransfers.length,
 ignoredTransfersSample: ignoredTransfers.slice(0, 15),
 items: items,
 sourceReadAt: new Date().toISOString()
 };
}


function isExcludedPOArrivalDescription_(description) {
 const ket = String(description == null ? "" : description).toUpperCase().replace(/\s+/g, " ").trim();
 if (!ket) return false;
 if (ket.indexOf("RETUR") >= 0) return true;
 return /DARI\s+STOCK\s+GUDANG\s+BELAKANG|DARI\s+CV\b|DARI\s+PT\b/.test(ket);
}


function resolvePOArrivalEntity_(kodeBarang, candidates) {
 const code = String(kodeBarang == null ? "" : kodeBarang).trim().toUpperCase();
 const prefix = code.match(/^(CV|PT)[-_]/);
 if (prefix) return prefix[1];
 const entities = {};
 (candidates || []).forEach(function(item) {
 if (Number(item.poCV || 0) > Number(item.arrivalCV || 0)) entities.CV = true;
 if (Number(item.poPT || 0) > Number(item.arrivalPT || 0)) entities.PT = true;
 });
 const available = Object.keys(entities);
 return available.length === 1 ? available[0] : "";
}


function allocatePOArrivalUnassignedQty_(item, quantity) {
 const current = Math.max(0, Number(item.arrivalUnassigned) || 0);
 const total = Math.max(0, Number(item.totalPO) || 0);
 const assigned = Math.max(0, Number(item.arrivalCV) || 0) + Math.max(0, Number(item.arrivalPT) || 0);
 const room = Math.max(0, total - assigned - current);
 const applied = Math.min(room, Math.max(0, Number(quantity) || 0));
 item.arrivalUnassigned = current + applied;
 return Math.max(0, Number(quantity || 0) - applied);
}


function allocatePOArrivalQty_(item, entity, quantity) {
 const key = entity === "CV" ? "arrivalCV" : (entity === "PT" ? "arrivalPT" : "");
 const targetKey = entity === "CV" ? "poCV" : (entity === "PT" ? "poPT" : "");
 if (!key || !targetKey) return Math.max(0, Number(quantity) || 0);
 const current = Math.max(0, Number(item[key]) || 0);
 const target = Math.max(0, Number(item[targetKey]) || 0);
 const room = Math.max(0, target - current);
 const applied = Math.min(room, Math.max(0, Number(quantity) || 0));
 item[key] = current + applied;
 return Math.max(0, Number(quantity || 0) - applied);
}


function buildPOItemArrivalPattern_(noPO) {
 const value = String(noPO || "").trim();
 if (!value) return null;
 const escaped = value.split("").map(function(ch) {
 return "\\.^$*+?()[]{}|".indexOf(ch) >= 0 ? "\\" + ch : ch;
 }).join("");
 return new RegExp("(?:No\\s*:?\\s*|DATANG\\s+PO\\s+)" + escaped + "\\s*\\[\\s*ITEM\\s*:\\s*([0-9]+)\\s*\\]", "i");
}


function hasPOIdentity_(description, noPO) {
 const value = String(noPO || "").trim();
 if (!value) return false;
 const escaped = value.split("").map(function(ch) {
 return "\\.^$*+?()[]{}|".indexOf(ch) >= 0 ? "\\" + ch : ch;
 }).join("");
 const pattern = new RegExp("(?:No\\s*:?\\s*|DATANG\\s+PO\\s+)" + escaped + "(?![A-Za-z0-9])", "i");
 return pattern.test(String(description || ""));
}


function getStatusPO(body) {
 body = body || {};
 const ss = getSS();
 const po = ss.getSheetByName("purchase order");
 const masuk = ss.getSheetByName("Barang masuk");
 if (!po) return { success: false, status: "ERROR", code: "PO_SHEET_NOT_FOUND", error: "Sheet 'purchase order' tidak ditemukan" };
 if (!masuk) return { success: false, status: "ERROR", code: "INBOUND_SHEET_NOT_FOUND", error: "Sheet 'Barang masuk' tidak ditemukan" };
 const info = getPOInfoFromHeader_(po);
 const noPO = info.noPO;
 const last = po.getLastRow();
 const rows = last >= PO_DATA_START_ROW ? po.getRange(PO_DATA_START_ROW, PO_DATA_START_COL, last - PO_DATA_START_ROW + 1, PO_DATA_NUM_COLS).getDisplayValues() : [];
 const items = [];
 const itemsByName = {};
 const allStockForPO_ = getAllStock("ALL").items || [];
 rows.forEach(function(r, idx) {
 if (!String(r.join("")).trim()) return;
 const no = Number(r[0]) || idx + 1;
 const nama = String(r[1] || "").trim();
 const poCV = Math.max(0, toNumber_(r[4]));
 const poPT = Math.max(0, toNumber_(r[5]));
 const total = Math.max(0, toNumber_(r[6]) || poCV + poPT);
 const key = normalizePONameKey_(nama);
 if (!nama || !key || total <= 0) return;
 const cvCandidates = allStockForPO_.filter(function(stockItem) { return stockItem.entitas === "CV" && normalizePONameKey_(stockItem.nama) === key; });
 const ptCandidates = allStockForPO_.filter(function(stockItem) { return stockItem.entitas === "PT" && normalizePONameKey_(stockItem.nama) === key; });
 const tglKedatanganDate = parseTransactionDate_(r[7]);
 const item = { no:no, itemNo:no, nama:nama, totalPO:total, qtyPO:total, poCV:poCV, poPT:poPT,
 kodeCV:cvCandidates.length === 1 ? cvCandidates[0].kode : null,
 kodePT:ptCandidates.length === 1 ? ptCandidates[0].kode : null,
 tglKedatangan:tglKedatanganDate ? Utilities.formatDate(tglKedatanganDate, TIMEZONE, "yyyy-MM-dd") : null,
 arrivalCV:0, arrivalPT:0, arrivalUnassigned:0 };
 items.push(item);
 if (!itemsByName[key]) itemsByName[key] = [];
 itemsByName[key].push(item);
 });
 if (masuk.getLastRow() >= 4 && info.tanggal && info.periodEndExclusive) {
 const transactions = masuk.getRange(4, 2, masuk.getLastRow() - 3, 6).getDisplayValues();
 const poKey = Utilities.formatDate(info.tanggal, TIMEZONE, "yyyy-MM-dd");
 transactions.forEach(function(r) {
 const tanggalMasuk = parseTransactionDate_(r[0]);
 const kodeBarang = String(r[1] || "").trim();
 const namaMasuk = String(r[2] || "").trim();
 const qty = Math.max(0, toNumber_(r[4]));
 const ket = String(r[5] || "");
 if (qty <= 0 || !namaMasuk) return;
 if (isExcludedPOArrivalDescription_(ket)) return;
 if (!tanggalMasuk || isNaN(tanggalMasuk.getTime())) return;
 const masukKey = Utilities.formatDate(tanggalMasuk, TIMEZONE, "yyyy-MM-dd");
 if (masukKey < poKey || masukKey >= info.periodEndExclusive) return;
 const key = normalizePONameKey_(namaMasuk);
 const candidates = itemsByName[key] || [];
 if (!candidates.length) return;
 const entity = resolvePOArrivalEntity_(kodeBarang, candidates);
 let remaining = qty;
 for (let i = 0; i < candidates.length && remaining > 0; i++) {
 remaining = entity ? allocatePOArrivalQty_(candidates[i], entity, remaining) : allocatePOArrivalUnassignedQty_(candidates[i], remaining);
 }
 });
 }
 let totalAktif = 0, totalKonfirmasi = 0, itemMenunggu = 0, itemSebagian = 0, itemSelesai = 0;
 let totalKonfirmasiQty = 0, totalPOQty = 0;
 items.forEach(function(item) {
 const datangCV = Math.min(item.poCV, item.arrivalCV);
 const datangPT = Math.min(item.poPT, item.arrivalPT);
 const datangTidakTerpetakan = Math.min(Math.max(0, item.totalPO - datangCV - datangPT), Math.max(0, item.arrivalUnassigned));
 const datang = Math.min(item.totalPO, datangCV + datangPT + datangTidakTerpetakan);
 const belumDatang = Math.max(0, item.totalPO - datang);
 const status = datang <= 0 ? "MENUNGGU" : (datang < item.totalPO ? "SEBAGIAN" : "SELESAI");
 totalPOQty += item.totalPO;
 totalKonfirmasiQty += datang;
 if (status === "SELESAI") { itemSelesai++; totalKonfirmasi++; }
 else if (status === "SEBAGIAN") { itemSebagian++; totalAktif++; }
 else { itemMenunggu++; totalAktif++; }
 item.qtyDatangCV = datangCV;
 item.qtyDatangPT = datangPT;
 item.qtyDatangTidakTerpetakan = datangTidakTerpetakan;
 item.qtyBelumDatangCV = Math.max(0, item.poCV - datangCV);
 item.qtyBelumDatangPT = Math.max(0, item.poPT - datangPT);
 item.qtyDatang = datang;
 item.qtyBelumDatang = belumDatang;
 item.status = status;
 item.tanggalPO = info.tanggal ? Utilities.formatDate(info.tanggal, TIMEZONE, "yyyy-MM-dd") : null;
 item.kodeUnik = noPO ? ("No : " + noPO + "[ ITEM : " + String(item.no).padStart(2, "0") + " ]") : null;
 item.progressPct = item.totalPO ? Math.min(100, Math.round(datang / item.totalPO * 1000) / 10) : 0;
 delete item.arrivalCV;
 delete item.arrivalPT;
 delete item.arrivalUnassigned;
 });
 const todayKey = Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd");
 const periodStatus = !info.periodStart || !info.periodEndExclusive ? "TANGGAL_PO_TIDAK_VALID" :
 (todayKey < info.periodStart ? "BELUM_MULAI" : (todayKey >= info.periodEndExclusive ? "TERTUNDA" : "AKTIF"));
 const previousSnapshot = getPreviousPOStatus_();
 const previousWeek = previousSnapshot && previousSnapshot.weekKey && previousSnapshot.weekKey !== info.weekKey ? previousSnapshot : null;
 return { success:true, status:"OK", timestamp:new Date().toISOString(), noPO:noPO,
 tanggalPO:info.tanggal ? Utilities.formatDate(info.tanggal, TIMEZONE, DATE_FORMAT) : (info.tanggalText || null),
 weekKey:info.weekKey, periodStart:info.periodStart, periodEnd:info.periodEnd, periodEndExclusive:info.periodEndExclusive,
 periodStatus: periodStatus, isActivePeriod: periodStatus === "AKTIF", previousWeek:previousWeek,
 summary:{ totalAktif:totalAktif, totalKonfirmasi:totalKonfirmasi, itemMenunggu:itemMenunggu, itemSebagian:itemSebagian,
 itemSelesai:itemSelesai, totalItem:items.length, totalPOQty:totalPOQty, totalKonfirmasiQty:totalKonfirmasiQty,
 totalSisaQty:Math.max(0, totalPOQty - totalKonfirmasiQty) }, items:items, sourceReadAt: new Date().toISOString() };
}


function dashboardClearPOArea_(sheet, startRow, endRow) {
 const rows = Math.max(0, endRow - startRow + 1);
 if (!rows) return;
 const cols = 13;
 if (sheet.getMaxRows() < endRow) sheet.insertRowsAfter(sheet.getMaxRows(), endRow - sheet.getMaxRows());
 sheet.getRange(startRow, 1, rows, cols).breakApart().clearContent();
}


function renderPOStatusBlock_(sheet, topRow, title, subtitle, data, items, startCol) {
 const cols = 6;
 const col = Number(startCol || 1);
 sheet.getRange(topRow, col, 1, cols).merge().setValue(title).setFontWeight('bold').setFontSize(12).setFontColor('#FFFFFF').setBackground(UI_PRIMARY).setHorizontalAlignment('left');
 sheet.getRange(topRow + 1, col, 1, cols).merge().setValue(subtitle).setFontSize(9).setFontColor(UI_TEXT).setBackground(UI_PRIMARY_LIGHT).setHorizontalAlignment('left').setWrap(true);
 sheet.getRange(topRow + 3, col, 1, cols).setValues([['NO', 'NAMA BARANG', 'TOTAL QTY', 'DATANG', 'BELUM DATANG', 'STATUS PO']])
 .setFontWeight('bold').setFontSize(9).setFontColor('#FFFFFF').setBackground(UI_PRIMARY).setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true)
 .setBorder(true, true, true, true, true, true, UI_BORDER, SpreadsheetApp.BorderStyle.SOLID);
 const visible = (items || []).slice(0, PO_DASHBOARD_MAX_VISIBLE_ROWS);
 const rows = visible.map(function(x) { return [x.no, x.nama, x.totalPO || 0, x.qtyDatang || 0, x.qtyBelumDatang != null ? x.qtyBelumDatang : Math.max(0, (x.totalPO || 0) - (x.qtyDatang || 0)), x.status || 'MENUNGGU']; });
 if (rows.length) {
 sheet.getRange(topRow + 4, col, rows.length, cols).setValues(rows);
 const bodyRange = sheet.getRange(topRow + 4, col, rows.length, cols);
 bodyRange.setFontColor(UI_TEXT).setVerticalAlignment('middle')
 .setBorder(true, true, true, true, true, true, UI_BORDER, SpreadsheetApp.BorderStyle.SOLID);
 for (let i = 0; i < rows.length; i++) {
 sheet.getRange(topRow + 4 + i, col, 1, cols).setBackground(i % 2 === 0 ? UI_ROW_ALT : '#FFFFFF');
 }
 sheet.getRange(topRow + 4, col, rows.length, 1).setHorizontalAlignment('center');
 sheet.getRange(topRow + 4, col + 2, rows.length, 3).setHorizontalAlignment('center').setNumberFormat('#,##0');
 sheet.getRange(topRow + 4, col + 5, rows.length, 1).setHorizontalAlignment('center').setFontWeight('bold');
 }
 sheet.setRowHeight(topRow, 26); sheet.setRowHeight(topRow + 1, 23); sheet.setRowHeight(topRow + 3, 28);
 return topRow + 4 + Math.max(1, rows.length) - 1;
}


function renderPODonutChart_(sheet, chartStartRow, title, summary, chartTitle) {
 const col = 16;
 if (sheet.getMaxColumns() < col + 2) sheet.insertColumnsAfter(sheet.getMaxColumns(), col + 2 - sheet.getMaxColumns());
 const rows = [['STATUS PO', 'QTY'], ['SELESAI', Number(summary.itemSelesai || 0)], ['SEBAGIAN', Number(summary.itemSebagian || 0)], ['MENUNGGU', Number(summary.itemMenunggu || 0)]];
 sheet.getRange(chartStartRow, col, rows.length, 2).setValues(rows);
 try { sheet.hideColumns(col, 2); } catch (e) {}
 removeChartByTitle_(sheet, chartTitle);
 const chart = sheet.newChart().setChartType(Charts.ChartType.PIE).addRange(sheet.getRange(chartStartRow, col, 4, 2))
 .setOption('title', title).setOption('pieHole', 0.55).setOption('legend', {position:'right'})
 .setOption('width', 420).setOption('height', 240).setPosition(chartStartRow, 8, 0, 0).build();
 sheet.insertChart(chart);
}


function refreshDashboardPOSection_(options) {
 options = options || { renderCharts: true };
 const ss = getSS();
 const sh = ss.getSheetByName('Dashboard');
 if (!sh) return { success: false, code: 'DASHBOARD_NOT_FOUND', error: 'Sheet Dashboard tidak ditemukan' };
 const data = getStatusPO();
 if (!data.success) return data;
 const previous = getPreviousPOStatus_();
 const currentTop = PO_SECTION_CURRENT_ROW;
 const currentCount = Math.min(PO_DASHBOARD_MAX_VISIBLE_ROWS, Math.max(1, (data.items || []).length));
 const currentEnd = currentTop + 4 + currentCount - 1;
 const previousTop = currentTop;
 const previousItems = previous.items || [];
 const previousCount = Math.min(PO_DASHBOARD_MAX_VISIBLE_ROWS, Math.max(1, previousItems.length));
 const previousEnd = previousTop + 4 + previousCount - 1;
 const chartStart = previousEnd + 3;
 const clearEnd = Math.max(chartStart + 20, Math.min(sh.getMaxRows(), chartStart + 80));
 dashboardClearPOArea_(sh, currentTop, clearEnd);


 const currentSubtitle = 'Periode: ' + (data.periodStart && data.periodEnd ? formatPOPeriodDate_(data.periodStart) + ' s.d. ' + formatPOPeriodDate_(data.periodEnd) : data.tanggalPO || '-') + ' • Status: ' + (data.periodStatus || '-') + ' • No PO: ' + (data.noPO || '-') + ' • Total Qty: ' + (data.summary.totalPOQty || 0) + ' • Datang: ' + (data.summary.totalKonfirmasiQty || 0) + ' • Belum Datang: ' + (data.summary.totalSisaQty || 0);
 renderPOStatusBlock_(sh, currentTop, '4 STATUS PO MINGGU INI', currentSubtitle, data, data.items, 1);


 const previousSubtitle = previous.weekKey ? 'Periode: ' + (previous.periodStart && previous.periodEnd ? formatPOPeriodDate_(previous.periodStart) + ' s.d. ' + formatPOPeriodDate_(previous.periodEnd) : previous.weekKey) + ' • Status: TERTUNDA / ARSIP • No PO: ' + (previous.noPO || '-') + ' • Data PO minggu lalu' : 'Belum ada arsip PO minggu lalu.';
 renderPOStatusBlock_(sh, previousTop, '5 STATUS PO MINGGU LALU', previousSubtitle, previous, previousItems, 8);


 [60, 300, 100, 100, 120, 120].forEach(function(w, i) { sh.setColumnWidth(i + 1, w); });
 [60, 300, 100, 100, 120, 120].forEach(function(w, i) { sh.setColumnWidth(i + 8, w); });
 sh.setColumnWidth(7, 24);
 sh.getRange(currentTop, 1, Math.max(1, previousEnd - currentTop + 1), 13).setVerticalAlignment('middle');
 return { success: true, status: 'OK', sectionCurrent: 4, sectionPrevious: 5, noPO: data.noPO,
 currentCount: (data.items || []).length, previousCount: previousItems.length, chartStartRow: chartStart,
 chartsRendered: options.renderCharts !== false, updatedAt: new Date().toISOString() };
}


function getCurrentSyncVersions_() {
 const all=getAllStock("ALL");
 if(!all || !all.success) return getCachedSyncVersions_();
 const versions=computeDeterministicVersions_(all.items||[]);
 setSyncVersions_(versions.masterVersion, versions.stockVersion, new Date().toISOString());
 return versions;
}


function getSyncMetrics() {
 const props=PropertiesService.getScriptProperties(); let metrics={unknown24h:0,retries24h:0,writes24h:0,avgWriteMs24h:0};
 try { const raw=props.getProperty(SYNC_METRICS_KEY); if(raw) metrics=Object.assign(metrics,JSON.parse(raw)); } catch(e) {}
 return {success:true,status:"OK",generatedAt:new Date().toISOString(),metrics:metrics};
}


function recordSyncMetric_(result) {
 try {
 const props=PropertiesService.getScriptProperties(); let m={unknown24h:0,retries24h:0,writes24h:0,totalWriteMs24h:0,avgWriteMs24h:0};
 const raw=props.getProperty(SYNC_METRICS_KEY); if(raw) m=Object.assign(m,JSON.parse(raw));
 if(result && result.status==="UNKNOWN") m.unknown24h++;
 if(result && result.writeOccurred) { m.writes24h++; m.retries24h += Number(result.retries)||0; m.totalWriteMs24h += Number(result.execMs)||0; m.avgWriteMs24h = m.writes24h ? Math.round(m.totalWriteMs24h/m.writes24h) : 0; }
 props.setProperty(SYNC_METRICS_KEY,JSON.stringify(m));
 } catch(e) {}
}


function getConnectionCircuitState_() {
 const key="GUDANGAI_CIRCUIT_STATE"; let state={failures:[],openUntil:0};
 try { const raw=PropertiesService.getScriptProperties().getProperty(key); if(raw) state=Object.assign(state,JSON.parse(raw)); } catch(e) {}
 const now=Date.now(); state.failures=(state.failures||[]).filter(function(ts){return now-ts<CIRCUIT_FAILURE_WINDOW_MS;});
 if(state.openUntil && now>=state.openUntil) state.openUntil=0;
 return state;
}


/**
 * Agent Rubee knowledge reader — READ ONLY.
 * mode=manifest: metadata seluruh tab tanpa membocorkan isi konfigurasi.
 * mode=page: halaman data terbatas (maks. 50 baris x 30 kolom).
 * mode=search: pencarian lintas tab, hasil dibatasi dan disertai provenance.
 */
function getAgentKnowledge_(params) {
 params = params || {};
 const mode = String(params.mode || "manifest").trim().toLowerCase();
 const ss = getSS();
 if (mode === "manifest") return getAgentSheetManifest_(ss);
 if (mode === "context" || mode === "overview" || mode === "summary") return getAgentContextOverview_(ss);
 if (mode === "mutasi" || mode === "mutation") return getMutationRecommendations_(params);
 if (mode === "page") return getAgentSheetPage_(ss, params);
 if (mode === "registry") return getAgentRegistry_(ss);
 if (mode !== "search") return { success:false, readOnly:true, code:"INVALID_KNOWLEDGE_MODE", error:"Mode harus manifest, context, search, atau page." };
 const query = String(params.query || params.q || "").trim().slice(0, 240);
 if (query.length < 2) return { success:false, readOnly:true, code:"KNOWLEDGE_QUERY_TOO_SHORT", error:"Masukkan kata kunci minimal 2 karakter." };
 const includeFormulas = params.includeFormulas === true;
 const terms = query.toLowerCase().split(/[^a-z0-9À-ÿ_-]+/i).filter(function(term) {
 return term.length >= 3 && !/^(dan|atau|yang|untuk|dari|dengan|pada|apa|bagaimana|berapa|tolong|jelaskan|semua|sheet|spreadsheet|gudangai)$/i.test(term);
 }).slice(0, 5);
 if (!terms.length) terms.push(query.toLowerCase());
 const requestedSheet = String(params.sheetName || params.sheet || "").trim();
 const sensitiveSheets = ["Config", "System Log"];
 if (requestedSheet && sensitiveSheets.indexOf(requestedSheet) !== -1) {
 return { success:false, readOnly:true, code:"SENSITIVE_SHEET_REDACTED", error:"Tab sensitif tidak diekspos melalui pencarian umum." };
 }
 const sheets = ss.getSheets().filter(function(sh) { return sensitiveSheets.indexOf(sh.getName()) === -1 && (!requestedSheet || sh.getName() === requestedSheet); });
 if (requestedSheet && !sheets.length) return { success:false, readOnly:true, code:"SHEET_NOT_FOUND", error:"Tab yang diminta tidak ditemukan.", requestedSheet:requestedSheet };
 const maxResults = Math.min(40, Math.max(1, Math.floor(Number(params.limit) || 24)));
 const results = [], seen = Object.create(null);
 let scannedSheets = 0;
 for (let s = 0; s < sheets.length && results.length < maxResults; s++) {
 const sh = sheets[s], lastRow = sh.getLastRow(), lastCol = Math.min(30, sh.getLastColumn());
 if (lastRow < 1 || lastCol < 1) continue;
 scannedSheets++;
 for (let t = 0; t < terms.length && results.length < maxResults; t++) {
 let finder = sh.getRange(1, 1, lastRow, lastCol).createTextFinder(terms[t])
 .matchCase(false).matchEntireCell(false).useRegularExpression(false).matchFormulaText(includeFormulas);
 let match, perTerm = 0;
 while ((match = finder.findNext()) && results.length < maxResults && perTerm < 4) {
 const rowNumber = match.getRow(), key = sh.getSheetId() + ":" + rowNumber;
 perTerm++;
 if (seen[key]) continue;
 seen[key] = true;
 const rowRange = sh.getRange(rowNumber, 1, 1, lastCol);
 const values = rowRange.getDisplayValues()[0];
 const formulas = includeFormulas ? rowRange.getFormulas()[0].map(function(formula, index) {
 return formula ? { column:index + 1, formula:formula } : null;
 }).filter(Boolean) : [];
 results.push({ sheetName:sh.getName(), sheetId:sh.getSheetId(), rowNumber:rowNumber,
 matchedCell:match.getA1Notation(), matchedTerm:terms[t], values:values, formulas:formulas });
 }
 }
 }
 const nowIso = new Date().toISOString();
 return { success:true, readOnly:true, mode:"search", query:query, terms:terms,
 scannedSheets:scannedSheets, totalMatches:results.length, truncated:results.length >= maxResults,
 results:results, sourceReadAt:nowIso, readAt:nowIso, spreadsheetTitle:String(ss.getName() || "").trim(), spreadsheetName:ss.getName() };
}


function getAgentSheetManifest_(ss) {
 const knownHeaderRows = {
 "stock cv":3, "stock pt":3, "stock bahan baku":3, "stock awal":3,
 "barang masuk":3, "barang keluar":3, "barang rusak":3, "barang rusak/lo":3,
 "purchase order":5, "data stok per divisi":3, "stok gabungan per divisi":3,
 "dashboard":3, "dashboard live":4, "riwayat transaksi":3,
 "idempotency ledger":3, "daily snapshots":3, "stok aman":3, "hampir habis":3
 };
 const seenSheetNames = Object.create(null);
 const sheets = [];
 ss.getSheets().forEach(function(sh) {
 const sheetName = String(sh.getName() || "").trim();
 if (!sheetName || seenSheetNames[sheetName]) return;
 seenSheetNames[sheetName] = true;
 const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
 const sensitive = sheetName === "Config" || sheetName === "System Log" || sheetName === "Sistem Log";
 const headerRow = sensitive ? null : (knownHeaderRows[sheetName.toLowerCase()] || null);
 // Hanya baca baris header yang diketahui; jangan menebak header dari baris
 // transaksi pertama karena manifest tidak boleh membocorkan sampel data.
 const headerPreview = headerRow && lastRow >= headerRow && lastCol > 0
 ? sh.getRange(headerRow, 1, 1, Math.min(100, lastCol)).getDisplayValues()[0]
 : [];
 sheets.push({
 name: sheetName,
 sheetName: sheetName,
 sheetId: sh.getSheetId(),
 lastRow: lastRow,
 lastColumn: lastCol,
 headerRow: headerRow,
 headerPreview: headerPreview,
 headerTruncated: lastCol > 100,
 usedRows: lastRow,
 redacted: sensitive,
 hidden: sh.isSheetHidden()
 });
 });
 const nowIso = new Date().toISOString();
 const title = String(ss.getName() || "").trim();
 return {
 success: true,
 readOnly: true,
 schemaVersion: "1.0",
 backendVersion: BACKEND_VERSION,
 backendBuild: BACKEND_BUILD,
 mode: "manifest",
 spreadsheetTitle: title,
 spreadsheetName: title,
 activeMonth: getActiveMonth(),
 sheetCount: sheets.length,
 sheets: sheets,
 sourceReadAt: nowIso,
 readAt: nowIso
 };
}


function getAgentSheetPage_(ss, params) {
 const name = String(params.sheetName || params.sheet || "").trim();
 const sh = name ? ss.getSheetByName(name) : null;
 if (!sh) return { success:false, readOnly:true, code:"SHEET_NOT_FOUND", error:"Nama tab tidak valid atau tidak ditemukan." };
 if (name === "Config" || name === "System Log") return { success:false, readOnly:true, code:"SENSITIVE_SHEET_REDACTED", error:"Tab sensitif tidak diekspos ke Agent melalui pembaca umum." };
 const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
 const startRow = Math.max(1, Math.floor(Number(params.startRow) || 1));
 const startColumn = Math.max(1, Math.floor(Number(params.startColumn) || 1));
 const pageSize = Math.min(50, Math.max(1, Math.floor(Number(params.pageSize) || 25)));
 const pageColumns = Math.min(30, Math.max(1, Math.floor(Number(params.pageColumns) || 30)));
 if (startRow > lastRow || startColumn > lastCol) return { success:true, readOnly:true, mode:"page",
 sheetName:name, startRow:startRow, startColumn:startColumn, pageSize:pageSize, pageColumns:pageColumns,
 totalRows:lastRow, totalColumns:lastCol, rows:[], formulas:[], nextStartRow:null,
 nextStartColumn:null, readAt:new Date().toISOString() };
 const count = Math.min(pageSize, lastRow - startRow + 1);
 const columns = Math.min(pageColumns, lastCol - startColumn + 1);
 const range = sh.getRange(startRow, startColumn, count, columns);
 const values = range.getDisplayValues();
 const formulaRows = params.includeFormulas === true ? range.getFormulas().map(function(row, rowIndex) {
 return row.map(function(formula, columnIndex) {
 return formula ? { rowNumber:startRow + rowIndex, column:startColumn + columnIndex, formula:formula } : null;
 }).filter(Boolean);
 }).reduce(function(all, row) { return all.concat(row); }, []) : [];
 const nextRow = startRow + count;
 const nextColumn = startColumn + columns;
 return { success:true, readOnly:true, mode:"page", sheetName:name, sheetId:sh.getSheetId(),
 startRow:startRow, startColumn:startColumn, pageSize:pageSize, pageColumns:pageColumns,
 totalRows:lastRow, totalColumns:lastCol,
 rows:values.map(function(row, index) { return { rowNumber:startRow + index, values:row }; }),
 formulas:formulaRows, nextStartRow:nextRow <= lastRow ? nextRow : null,
 nextStartColumn:nextColumn <= lastCol ? nextColumn : null, readAt:new Date().toISOString() };
}




// ============================================================
// 18.2 MIGRASI LEDGER TUNGGAL — TAHAP 1 [BUILD 6.7.2]
// Menggabungkan sheet lama "Idempotency Ledger" ke "Riwayat Transaksi" tanpa
// menghapus apa pun. APPEND-ONLY, idempoten (dedup per TransactionID), dan
// default DRY-RUN. Jalankan dari editor Apps Script:
// 1) migrasiLedgerDryRun() -> hanya melaporkan, tidak menulis
// 2) migrasiLedgerJalankan() -> menambahkan baris yang belum ada
// 3) migrasiLedgerJalankan({sembunyikan:true}) -> juga menyembunyikan sheet lama
// Sheet lama TIDAK dihapus oleh fungsi ini (hapus manual setelah verifikasi).
// ============================================================
function migrasiLedgerDryRun() { return migrasiLedger_({ dryRun: true }); }
function migrasiLedgerJalankan(opsi) {
 const o = opsi || {};
 return migrasiLedger_({ dryRun: false, sembunyikan: o.sembunyikan === true });
}


function migrasiLedger_(opsi) {
 const dryRun = opsi.dryRun !== false;
 const ss = getSS();
 const legacy = ss.getSheetByName(LEGACY_LEDGER_SHEET_NAME);
 const riwayat = ss.getSheetByName(IDEMPOTENCY_SHEET_NAME);
 if (!riwayat) return { success: false, code: "RIWAYAT_TIDAK_ADA", error: "Sheet Riwayat Transaksi belum ada; jalankan setupEnvironment lebih dulu." };
 if (!legacy) return { success: true, dryRun: dryRun, code: "TIDAK_ADA_LEDGER_LAMA", legacyRows: 0, toAppend: 0, appended: 0 };


 const lock = LockService.getScriptLock();
 if (!lock.tryLock(30000)) return { success: false, code: "SIBUK", error: "Sistem sedang memproses transaksi lain; coba lagi." };
 try {
 const width = IDEMPOTENCY_HEADERS.length;
 const hdr = riwayat.getRange(OPS_HEADER_ROW, 1, 1, width).getValues()[0];
 if (hdr.join("|") !== IDEMPOTENCY_HEADERS.join("|")) {
 return { success: false, code: "HEADER_TIDAK_SESUAI", error: "Header Riwayat Transaksi tidak sama dengan struktur 21 kolom; migrasi dihentikan tanpa perubahan." };
 }
 const rLast = riwayat.getLastRow();
 const existing = Object.create(null);
 if (rLast >= OPS_DATA_START_ROW) {
 riwayat.getRange(OPS_DATA_START_ROW, 3, rLast - OPS_DATA_START_ROW + 1, 1).getValues()
 .forEach(function(r) { const id = String(r[0] || "").trim(); if (id) existing[id] = true; });
 }
 const lLast = legacy.getLastRow();
 const lCols = Math.min(17, legacy.getLastColumn());
 const legacyRows = lLast >= OPS_DATA_START_ROW
 ? legacy.getRange(OPS_DATA_START_ROW, 1, lLast - OPS_DATA_START_ROW + 1, lCols).getValues() : [];


 const pending = [];
 let sudahAda = 0, kosong = 0;
 legacyRows.forEach(function(r) {
 const id = String(r[2] || "").trim();
 if (!id) { kosong++; return; }
 if (existing[id]) { sudahAda++; return; }
 existing[id] = true; // cegah duplikat di dalam sheet lama sendiri
 pending.push(r);
 });
 pending.sort(function(a, b) { return String(a[0]).localeCompare(String(b[0])); });


 // Lengkapi Nama/Satuan/Keterangan dari baris transaksinya (hanya jika kode sama).
 const blocks = {};
 function bacaBlok_(namaSheet, barisList) {
 if (blocks[namaSheet] !== undefined) return blocks[namaSheet];
 const sh = ss.getSheetByName(namaSheet);
 const cfg = SHEET_CONFIG[namaSheet];
 if (!sh || !cfg || !barisList.length) { blocks[namaSheet] = null; return null; }
 const min = Math.max(cfg.headerRow + 1, Math.min.apply(null, barisList));
 const max = Math.min(sh.getLastRow(), Math.max.apply(null, barisList));
 if (max < min) { blocks[namaSheet] = null; return null; }
 blocks[namaSheet] = { min: min, vals: sh.getRange(min, 3, max - min + 1, 5).getValues() }; // kolom C..G
 return blocks[namaSheet];
 }
 const barisPerSheet = {};
 pending.forEach(function(r) {
 const n = String(r[7] || ""), b = Number(r[13]);
 if (SHEET_CONFIG[n] && b > 0) (barisPerSheet[n] = barisPerSheet[n] || []).push(b);
 });
 const hasil = pending.map(function(r) {
 const base = r.slice(0, 17); while (base.length < 17) base.push("");
 const namaSheet = String(r[7] || "");
 let nama = "", satuan = "", ket = "";
 const blk = barisPerSheet[namaSheet] ? bacaBlok_(namaSheet, barisPerSheet[namaSheet]) : null;
 const b = Number(r[13]);
 if (blk && b >= blk.min && (b - blk.min) < blk.vals.length) {
 const v = blk.vals[b - blk.min]; // [kode, nama, satuan, qty, ket]
 if (String(v[0] || "").trim().toUpperCase() === String(r[9] || "").trim().toUpperCase()) {
 nama = String(v[1] == null ? "" : v[1]); satuan = String(v[2] == null ? "" : v[2]);
 ket = String(v[4] == null ? "" : v[4]).substring(0, 1000);
 }
 }
 return base.concat([RIWAYAT_JENIS_MAP[namaSheet] || "", nama, satuan, ket]);
 });


 const laporan = {
 success: true, dryRun: dryRun, riwayatSebelum: Math.max(0, rLast - OPS_HEADER_ROW),
 legacyRows: legacyRows.length, sudahAdaDiRiwayat: sudahAda, barisKosong: kosong, toAppend: hasil.length, appended: 0,
 riwayatSesudahPerkiraan: Math.max(0, rLast - OPS_HEADER_ROW) + hasil.length
 };
 if (dryRun || !hasil.length) {
 if (!dryRun && opsi.sembunyikan) { try { legacy.hideSheet(); laporan.legacyDisembunyikan = true; } catch (e) {} }
 return laporan;
 }


 const startRow = Math.max(rLast, OPS_HEADER_ROW) + 1;
 const needMax = startRow + hasil.length - 1;
 if (needMax > riwayat.getMaxRows()) riwayat.insertRowsAfter(riwayat.getMaxRows(), needMax - riwayat.getMaxRows() + 200);
 riwayat.getRange(startRow, 1, hasil.length, width).setValues(hasil);
 SpreadsheetApp.flush();
 _ledgerSheet = null;
 laporan.appended = hasil.length;
 laporan.barisAwal = startRow; laporan.barisAkhir = startRow + hasil.length - 1;
 PropertiesService.getScriptProperties().setProperty("LEDGER_MIGRATED_AT", new Date().toISOString());
 if (opsi.sembunyikan) { try { legacy.hideSheet(); laporan.legacyDisembunyikan = true; } catch (e) {} }
 return laporan;
 } finally {
 lock.releaseLock();
 }
}


// Audit READ-ONLY struktur tab: membandingkan tab aktual dengan 12 tab target.
const TAB_TARGET_12 = [
 "Data Stok Per Divisi", "Stok Gabungan Per Divisi", "Barang masuk", "Barang keluar", "Barang Rusak",
 "Stock CV", "Stock PT", "Stock Bahan Baku", "Dashboard Live", "purchase order", "Stock Awal", "Riwayat Transaksi"
];
function auditStrukturTab() {
 const sheets = getSS().getSheets();
 const aktual = sheets.map(function(s) { return { nama: s.getName(), tersembunyi: s.isSheetHidden(), baris: s.getLastRow() }; });
 const namaAktual = aktual.map(function(x) { return x.nama; });
 return {
 success: true, build: BACKEND_BUILD, totalTab: aktual.length,
 hilangDariTarget: TAB_TARGET_12.filter(function(n) { return namaAktual.indexOf(n) < 0; }),
 kelebihanDariTarget: aktual.filter(function(x) { return TAB_TARGET_12.indexOf(x.nama) < 0; }),
 aktual: aktual
 };
}




// ============================================================
// 19. AI AGENT KNOWLEDGE CONTEXT & SINKRONISASI RIWAYAT PENUH [BUILD 6.7.3]
// ============================================================
function getAgentContextOverview_(ss) {
 const allStock = getAllStock("ALL");
 const items = (allStock && allStock.items) ? allStock.items : [];
 let aman = 0, waspada = 0, kritis = 0, totalStok = 0;
 const divMap = Object.create(null);
 const kritisList = [];
 items.forEach(function(it) {
 const s = Number(it.stockAkhir) || 0;
 totalStok += s;
 const div = String(it.divisi || "LAINNYA");
 if (!divMap[div]) divMap[div] = { divisi: div, total: 0, aman: 0, waspada: 0, kritis: 0 };
 divMap[div].total++;
 if (s < 10) {
 kritis++; divMap[div].kritis++;
 if (kritisList.length < 20) kritisList.push({ kode: it.kode, nama: it.nama, entitas: it.entitas, divisi: div, sisa: s });
 } else if (s < 20) {
 waspada++; divMap[div].waspada++;
 } else {
 aman++; divMap[div].aman++;
 }
 });


 // Pergerakan 7 hari terakhir (dinamis berbasis TODAY)
 const today = new Date();
 const dayKeys = [];
 const movement = Object.create(null);
 for (let d = 6; d >= 0; d--) {
 const dt = new Date(today.getTime());
 dt.setDate(dt.getDate() - d);
 const k = Utilities.formatDate(dt, TIMEZONE, "yyyy-MM-dd");
 dayKeys.push(k);
 movement[k] = { tanggal: k, masuk: 0, keluar: 0, rusak: 0 };
 }
 const minKey = dayKeys[0];
 [["Barang masuk", "masuk"], ["Barang keluar", "keluar"], ["Barang Rusak", "rusak"]].forEach(function(pair) {
 const sh = ss.getSheetByName(pair[0]);
 if (!sh || sh.getLastRow() < 4) return;
 const vals = sh.getRange(4, 2, sh.getLastRow() - 3, 5).getValues();
 vals.forEach(function(r) {
 const k = normalizeTransactionDateKey_(r[0]);
 if (k && k >= minKey && movement[k]) movement[k][pair[1]] += Math.max(0, Number(r[4]) || 0);
 });
 });


 const poStatus = getStatusPO({});
 return {
 success: true,
 readOnly: true,
 mode: "context",
 spreadsheetName: ss.getName(),
 activeMonth: getActiveMonth(),
 lastUpdate: getLastUpdateTimestamp(),
 architecture: {
 masterStockSheets: ["Stock CV", "Stock PT", "Stock Bahan Baku"],
 transactionSheets: ["Barang masuk", "Barang keluar", "Barang Rusak"],
 protectedColumnsOnTransactions: "Kolom D (Nama Barang) & E (Satuan) diisi otomatis oleh VLOOKUP; Apps Script tidak menulis ke D & E.",
 divisionSheet: "Data Stok Per Divisi",
 poSheet: "purchase order (header tanggal di baris 4, data mulai baris 6)",
 ledgerSheet: IDEMPOTENCY_SHEET_NAME
 },
 stockSummary: {
 totalItems: items.length,
 aman: aman,
 waspada: waspada,
 kritis: kritis,
 totalSisaStok: totalStok,
 perDivisi: Object.keys(divMap).map(function(k) { return divMap[k]; }),
 topKritis: kritisList
 },
 movement7Days: dayKeys.map(function(k) { return movement[k]; }),
 poStatus: poStatus,
 readAt: new Date().toISOString()
 };
}


function sinkronkanRiwayatPenuh() {
 const migrasi = migrasiLedgerJalankan({ sembunyikan: true });
 const rekonsiliasi = rekonsiliasiRiwayatTransaksi({ hari: 31 });
 return {
 success: true,
 migrasi: migrasi,
 rekonsiliasi: rekonsiliasi,
 updatedAt: new Date().toISOString()
 };
}




// ============================================================
// 20. SKILL AGENT: MUTASI ANTAR ENTITAS (CV <-> PT) & DRAFT INPUT PWA [BUILD 6.7.4]
// ============================================================
const AGENT_DRAFT_QUEUE_KEY = "GUDANGAI_AGENT_DRAFT_QUEUE";


function getRecentHoldItems_(ss, lookbackDays) {
 const targetSS = ss || getSS();
 const days = Math.min(31, Math.max(1, Math.floor(Number(lookbackDays) || 14)));
 const now = new Date();
 const cutoffMs = now.getTime() - days * 86400000;
 const seenKey = Object.create(null);
 const holdItems = [];

 // A. Sumber utama: System Log (SHORTAGE_HOLD / HOLD_CREATED)
 const sysLog = targetSS.getSheetByName("System Log");
 if (sysLog && sysLog.getLastRow() >= 2) {
 const lastRow = sysLog.getLastRow();
 const startRow = Math.max(2, lastRow - 1200 + 1);
 const rows = sysLog.getRange(startRow, 1, lastRow - startRow + 1, 6).getValues();
 for (let i = rows.length - 1; i >= 0; i--) {
 const r = rows[i];
 const action = String(r[2] || "").trim().toUpperCase();
 const status = String(r[3] || "").trim().toUpperCase();
 if (action !== "SHORTAGE_HOLD" || status !== "HOLD_CREATED") continue;
 const ts = r[0] instanceof Date ? r[0] : new Date(r[0]);
 if (!isNaN(ts.getTime()) && ts.getTime() < cutoffMs) continue;
 let payload = {};
 try { payload = JSON.parse(String(r[4] || "{}")); } catch (e) { payload = {}; }
 const kode = String(payload.kode || "").trim().toUpperCase();
 const entitas = String(payload.entitas || "").trim().toUpperCase();
 const txId = String(payload.transactionId || r[1] || "").trim();
 if (!kode) continue;
 const dedupKey = txId || (entitas + "|" + kode + "|" + (isNaN(ts.getTime()) ? i : Utilities.formatDate(ts, TIMEZONE, "yyyy-MM-dd")));
 if (seenKey[dedupKey]) continue;
 seenKey[dedupKey] = true;
 holdItems.push({
 source: "SYSTEM_LOG_SHORTAGE_HOLD",
 timestamp: isNaN(ts.getTime()) ? null : ts.toISOString(),
 transactionId: txId || null,
 batchId: payload.batchId || null,
 entitas: entitas || null,
 kode: kode,
 orderQty: Math.max(0, Number(payload.orderQty) || 0),
 availableQty: Math.max(0, Number(payload.availableQty) || 0),
 kekuranganQty: Math.max(0, (Number(payload.orderQty) || 0) - (Number(payload.availableQty) || 0)),
 keterangan: String(payload.keterangan || "HOLD kekurangan stok"),
 syncState: "HOLD_MOVED_TO_MUTATION",
 isError: false
 });
 }
 }

 // B. Sumber tambahan: baris Barang keluar dengan kolom G (Keterangan) mengandung HOLD
 const outSheet = targetSS.getSheetByName("Barang keluar");
 if (outSheet && outSheet.getLastRow() >= 4) {
 const lastRow = outSheet.getLastRow();
 const startRow = Math.max(4, lastRow - 1200 + 1);
 const rows = outSheet.getRange(startRow, 2, lastRow - startRow + 1, 6).getDisplayValues();
 const cutoffKey = Utilities.formatDate(new Date(cutoffMs), TIMEZONE, "yyyy-MM-dd");
 for (let i = rows.length - 1; i >= 0; i--) {
 const r = rows[i];
 const ket = String(r[5] || "").trim();
 if (ket.toUpperCase().indexOf("HOLD") < 0) continue;
 const dateKey = normalizeTransactionDateKey_(r[0]);
 if (dateKey && dateKey < cutoffKey) continue;
 const kode = String(r[1] || "").trim().toUpperCase();
 if (!kode) continue;
 const dedupKey = "SHEET|" + (dateKey || "") + "|" + kode + "|" + ket.slice(0, 24);
 if (seenKey[dedupKey]) continue;
 seenKey[dedupKey] = true;
 holdItems.push({
 source: "BARANG_KELUAR_KETERANGAN_HOLD",
 timestamp: dateKey || null,
 transactionId: null,
 batchId: null,
 entitas: null,
 kode: kode,
 orderQty: Math.max(0, toNumber_(r[4])),
 availableQty: 0,
 kekuranganQty: Math.max(0, toNumber_(r[4])),
 keterangan: ket,
 syncState: "HOLD_MOVED_TO_MUTATION",
 isError: false
 });
 }
 }

 return holdItems;
}

// ---------------------------------------------------------------------
// 4. REKOMENDASI MUTASI TERPADU (CV<->PT + ANTRIAN HOLD)
// ---------------------------------------------------------------------
/**
 * Membaca peta pasangan kode resmi CV <-> PT/WK/MM langsung dari tab
 * "Stok Gabungan Per Divisi" kolom H (Kode CV) dan kolom I (Kode PT/WK/MM).
 * Baris dengan hanya 1 kode (tidak berpasangan) tidak dimasukkan.
 */
function readPairedCodesFromCombinedSheet_(ss) {
 const targetSS = ss || getSS();
 const sh = targetSS.getSheetByName("Stok Gabungan Per Divisi");
 if (!sh) return { success: false, code: "COMBINED_SHEET_NOT_FOUND", error: "Sheet 'Stok Gabungan Per Divisi' tidak ditemukan.", pairs: [], partnerByCode: Object.create(null) };

 const lastRow = sh.getLastRow();
 if (lastRow < 5) return { success: true, pairs: [], partnerByCode: Object.create(null) };

 const vals = sh.getRange(1, 1, lastRow, 9).getValues();
 const pairs = [];
 const partnerByCode = Object.create(null);
 const seenPair = Object.create(null);

 for (let i = 0; i < vals.length; i++) {
 const r = vals[i];
 const noVal = r[0];
 if (typeof noVal !== "number" && !/^\d+$/.test(String(noVal || "").trim())) continue;
 const kodeCV = String(r[7] || "").trim().toUpperCase();
 const kodePT = String(r[8] || "").trim().toUpperCase();
 if (!kodeCV || !kodePT) continue;
 if (kodeCV === kodePT) continue;
 if (kodeCV.indexOf("KODE") === 0 || kodePT.indexOf("KODE") === 0) continue;

 const pairKey = kodeCV + "|" + kodePT;
 if (seenPair[pairKey]) continue;
 seenPair[pairKey] = true;

 pairs.push({
 rowNumber: i + 1,
 namaGabungan: String(r[1] || "").trim(),
 satuanGabungan: String(r[2] || "").trim(),
 divisiGabungan: String(r[3] || "").trim(),
 kodeCV: kodeCV,
 kodePT: kodePT
 });
 partnerByCode[kodeCV] = kodePT;
 partnerByCode[kodePT] = kodeCV;
 }

 return { success: true, pairs: pairs, partnerByCode: partnerByCode };
}

function getMutationRecommendations_(params) {
 params = params || {};
 const ss = getSS();
 const paired = readPairedCodesFromCombinedSheet_(ss);
 if (!paired.success) return paired;

 const all = getAllStock("ALL");
 if (!all || !all.success) return all || { success: false, error: "Gagal membaca stok live." };

 const stockByCode = Object.create(null);
 (all.items || []).forEach(function(it) {
 const codeKey = String(it.kode || "").trim().toUpperCase();
 if (codeKey) stockByCode[codeKey] = it;
 });

 const holdLookbackDays = Number(params.holdDays) > 0 ? Number(params.holdDays) : 14;
 const todayStr = Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT);
 const holdRecommendations = [];
 const recommendations = [];
 const skippedNoMinimum = [];
 const skippedMissingStock = [];
 const seenPairKey = Object.create(null);

 // A. Prioritas 1: item HOLD (donor dicari HANYA dari peta pasangan resmi)
 const holdList = typeof getRecentHoldItems_ === "function" ? getRecentHoldItems_(ss, holdLookbackDays) : [];
 holdList.forEach(function(h) {
 const targetCode = String(h.kode || "").trim().toUpperCase();
 const targetItem = stockByCode[targetCode];
 if (!targetItem) return;
 const rawDonorCode = paired.partnerByCode[targetCode] || null;
 const donorCode = rawDonorCode;
 const donorItem = donorCode ? stockByCode[donorCode] : null;
 const targetStok = Number(targetItem.stockAkhir) || 0;
 const donorStok = donorItem ? (Number(donorItem.stockAkhir) || 0) : null;
 const qtyNeed = Math.max(1, Number(h.kekuranganQty) || Number(h.orderQty) || 1);
 // A verified H:I pair is enough to offer a Mutasi draft. Do not block the
 // operator on prefix heuristics, gramasi, stock minimum, or surplus. The
 // approved execution path performs its own live stock validation.
 const qtyDisarankan = rawDonorCode ? qtyNeed : 0;

 let statusMutasiHold;
 let blockedReasonHold = null;
 let alasanHold = "HOLD: butuh " + qtyNeed + " " + (targetItem.satuan || "") + " (" + h.keterangan + ")";
 if (!rawDonorCode) {
 statusMutasiHold = "TIDAK_ADA_PASANGAN_RESMI";
 } else if (!donorItem) {
 statusMutasiHold = "PASANGAN_STOCK_UNAVAILABLE";
 blockedReasonHold = "Stok live untuk kode pasangan " + rawDonorCode + " belum dapat dibaca.";
 } else {
 statusMutasiHold = "SIAP_MUTASI_DARI_PASANGAN";
 alasanHold = "Pasangan resmi H:I ditemukan (" + rawDonorCode + "). Qty mutasi ditentukan operator setelah pemeriksaan stok live.";
 }

 holdRecommendations.push({
 prioritas: "HOLD",
 source: h.source,
 transactionId: h.transactionId,
 kodePenerima: targetItem.kode,
 kodePengirim: donorItem ? donorItem.kode : (rawDonorCode || null),
 nama: targetItem.nama,
 satuan: targetItem.satuan || "",
 divisi: targetItem.divisi || "",
 dariEntitas: donorItem ? donorItem.entitas : (rawDonorCode ? resolveMutationEntityFromCode_(rawDonorCode) || null : null),
 keEntitas: targetItem.entitas,
 stokPengirim: donorStok,
 minPengirim: donorItem && isFinite(Number(donorItem.stockAman)) ? Number(donorItem.stockAman) : null,
 stokPenerima: targetStok,
 orderQtyHold: h.orderQty,
 qtyDisarankan: qtyDisarankan,
 requiresOperatorQty: true,
 statusMutasi: statusMutasiHold,
 blockedReason: blockedReasonHold,
 alasan: alasanHold
 });
 });

 // B. Prioritas 2: rekomendasi mutasi CV <-> PT/WK/MM berbasis pasangan resmi di 'Stok Gabungan Per Divisi'
 paired.pairs.forEach(function(pair) {
 const pairKey = pair.kodeCV + "|" + pair.kodePT;
 if (seenPairKey[pairKey]) return;
 if (!isPureMutationPairCode_(pair.kodeCV, pair.kodePT)) return;
 if (getPairedBlockReason_(pair.kodeCV, pair.kodePT)) return;

 const itemA = stockByCode[pair.kodeCV];
 const itemB = stockByCode[pair.kodePT];
 if (!itemA || !itemB) {
 skippedMissingStock.push({ kodeCV: pair.kodeCV, kodePT: pair.kodePT, nama: pair.namaGabungan });
 return;
 }

 const minA = Number(itemA.stockAman);
 const minB = Number(itemB.stockAman);
 const validMinA = isFinite(minA) && minA > 0;
 const validMinB = isFinite(minB) && minB > 0;
 if (!validMinA || !validMinB) {
 skippedNoMinimum.push({ kodeCV: pair.kodeCV, kodePT: pair.kodePT, nama: pair.namaGabungan, minCV: validMinA ? minA : null, minPT: validMinB ? minB : null });
 return;
 }

 const stokA = Number(itemA.stockAkhir) || 0;
 const stokB = Number(itemB.stockAkhir) || 0;
 let fromItem = null, toItem = null, fromStok = 0, toStok = 0, fromMin = 0, toMin = 0;

 if (stokA < minA && stokB > minB) {
 fromItem = itemB; toItem = itemA; fromStok = stokB; toStok = stokA; fromMin = minB; toMin = minA;
 } else if (stokB < minB && stokA > minA) {
 fromItem = itemA; toItem = itemB; fromStok = stokA; toStok = stokB; fromMin = minA; toMin = minB;
 } else {
 return;
 }

 const defisitTujuan = toMin - toStok;
 const surplusAsal = fromStok - fromMin;
 const qtyMutasi = Math.min(defisitTujuan, surplusAsal);
 if (qtyMutasi <= 0) return;

 recommendations.push({
 prioritas: "REBALANCE",
 source: "PAIRED_SHEET_STOK_GABUNGAN",
 matchSource: "Stok Gabungan Per Divisi!H:I",
 nama: pair.namaGabungan || toItem.nama || fromItem.nama,
 satuan: pair.satuanGabungan || toItem.satuan || fromItem.satuan || "",
 divisi: pair.divisiGabungan || toItem.divisi || fromItem.divisi || "",
 kodePengirim: fromItem.kode,
 kodePenerima: toItem.kode,
 dariEntitas: fromItem.entitas,
 keEntitas: toItem.entitas,
 stokPengirim: fromStok,
 minPengirim: fromMin,
 surplusAsal: surplusAsal,
 stokPenerima: toStok,
 minPenerima: toMin,
 defisitTujuan: defisitTujuan,
 qtyDisarankan: qtyMutasi,
 statusMutasi: "SIAP_MUTASI_DARI_PASANGAN",
 tanggal: todayStr,
 alasan: fromItem.kode + " surplus " + surplusAsal + " di atas min " + fromMin + "; " + toItem.kode + " defisit " + defisitTujuan + " di bawah min " + toMin
 });
 });

 const combined = holdRecommendations.concat(recommendations);
 return {
 success: true,
 readOnly: true,
 matchSource: "Stok Gabungan Per Divisi (kolom H & I)",
 totalPairsFound: paired.pairs.length,
 count: combined.length,
 holdCount: holdRecommendations.length,
 rebalanceCount: recommendations.length,
 skippedNoMinimumCount: skippedNoMinimum.length,
 skippedMissingStockCount: skippedMissingStock.length,
 skippedNoMinimum: skippedNoMinimum,
 recommendations: combined,
 generatedAt: new Date().toISOString()
 };
}

function stageAgentDraft_(body) {
 body = body || {};
 const draftId = String(body.draftId || ("DRAFT-" + Date.now())).trim();
 const drafts = Array.isArray(body.transactions) ? body.transactions : (body.draft ? [body.draft] : []);
 if (!drafts.length) return { success: false, code: "EMPTY_DRAFT", error: "Draft transaksi kosong." };


 const lock = LockService.getScriptLock();
 if (!lock.tryLock(10000)) return { success: false, code: "LOCK_TIMEOUT", error: "Antrean draft sedang sibuk." };
 try {
 const props = PropertiesService.getScriptProperties();
 let queue = [];
 try { queue = JSON.parse(props.getProperty(AGENT_DRAFT_QUEUE_KEY) || "[]"); } catch (e) { queue = []; }
 const entry = {
 draftId: draftId,
 title: String(body.title || "Instruksi Agent AI"),
 reason: String(body.reason || ""),
 status: "PENDING_APPROVAL",
 createdAt: new Date().toISOString(),
 transactions: drafts
 };
 queue.unshift(entry);
 if (queue.length > 30) queue = queue.slice(0, 30);
 props.setProperty(AGENT_DRAFT_QUEUE_KEY, JSON.stringify(queue));
 return { success: true, status: "STAGED", draft: entry };
 } finally {
 lock.releaseLock();
 }
}


function getPendingAgentDrafts_() {
 let queue = [];
 try { queue = JSON.parse(PropertiesService.getScriptProperties().getProperty(AGENT_DRAFT_QUEUE_KEY) || "[]"); } catch (e) { queue = []; }
 const pending = queue.filter(function(d) { return d && d.status === "PENDING_APPROVAL"; });
 return { success: true, count: pending.length, drafts: pending };
}


function resolveAgentDraft_(body) {
 body = body || {};
 const draftId = String(body.draftId || "").trim();
 const decision = String(body.decision || "APPROVED").toUpperCase(); // APPROVED | REJECTED
 if (!draftId) return { success: false, code: "DRAFT_ID_REQUIRED", error: "draftId wajib diisi." };


 const lock = LockService.getScriptLock();
 if (!lock.tryLock(10000)) return { success: false, code: "LOCK_TIMEOUT", error: "Antrean draft sedang sibuk." };
 try {
 const props = PropertiesService.getScriptProperties();
 let queue = [];
 try { queue = JSON.parse(props.getProperty(AGENT_DRAFT_QUEUE_KEY) || "[]"); } catch (e) { queue = []; }
 let updated = null;
 queue = queue.map(function(d) {
 if (d && d.draftId === draftId) {
 d.status = decision === "REJECTED" ? "REJECTED" : "APPROVED";
 d.resolvedAt = new Date().toISOString();
 updated = d;
 }
 return d;
 });
 if (!updated) return { success: false, code: "DRAFT_NOT_FOUND", error: "Draft tidak ditemukan." };
 props.setProperty(AGENT_DRAFT_QUEUE_KEY, JSON.stringify(queue));
 return { success: true, status: updated.status, draft: updated };
 } finally {
 lock.releaseLock();
 }
}

// ============================================================
// 20. UNIFIED REGISTRY & ATOMIC PAIRED MUTATION [BUILD 6.8.0]
// Additive extensions: does not modify addTransaction() or BACKEND_VERSION.
// ============================================================

function getAgentRegistry_(ss) {
 const targetSS = ss || getSS();
 const nowIso = new Date().toISOString();
 const sheets = targetSS.getSheets().map(function(sh) {
 return String(sh.getName() || "").trim();
 }).filter(Boolean);
 return {
 success: true,
 readOnly: true,
 schemaVersion: "1.0",
 mode: "registry",
 backendVersion: BACKEND_VERSION,
 backendBuild: BACKEND_BUILD,
 spreadsheetTitle: String(targetSS.getName() || "").trim(),
 activeMonth: getActiveMonth(),
 knowledgeModes: ["manifest", "context", "mutasi", "page", "search", "registry"],
 writeActions: ["addTransaction", "executePairedMutation", "stageAgentDraft", "resolveAgentDraft"],
 readActions: [
 "ping", "healthCheck", "status", "getConfig", "getDashboardData", "getAllStock",
 "getStockByCode", "searchByName", "getLowStock", "getStockoutRisk", "getLastUpdate",
 "getTransactionHistory", "getTransactionStatus", "getStockDelta", "getStatusPO",
 "getPOAnalysis", "getSyncMetrics", "getMutationRecommendations", "getPendingAgentDrafts",
 "getAgentKnowledge", "getAgentRegistry"
 ],
 sheetNames: sheets,
 sourceReadAt: nowIso
 };
}

// ============================================================
// 21. PAIRED MUTATION & AUTO-RESUME HARDENED [BUILD 6.8.4 + 6.8.5]
// Merged from Patch 6.8.4 + unified retry/auto-keterangan hardening.
// ============================================================

function getPairedBlockReason_(codeA, codeB) {
 return "";
}

function resolveMutationEntityFromCode_(code) {
 const c = String(code || "").trim().toUpperCase();
 if (/^(CV|BBCV)-/.test(c)) return "CV";
 if (/^(PT|BBPT|WK|MM)-/.test(c)) return "PT";
 return "";
}

function isPureMutationPairCode_(codeA, codeB) {
 const entA = resolveMutationEntityFromCode_(codeA);
 const entB = resolveMutationEntityFromCode_(codeB);
 if (!entA || !entB) return false;
 return entA !== entB;
}

function buildPairedMutationKeterangan_(userNote, autoLabel) {
 const cleanAuto = String(autoLabel || "").trim();
 const cleanNote = String(userNote || "").trim();
 if (!cleanNote) return cleanAuto;
 if (cleanNote.toLowerCase().indexOf(cleanAuto.toLowerCase()) >= 0) return cleanNote;
 return cleanAuto + " | " + cleanNote;
}

function executePairedMutation_(body) {
 if (!body || typeof body !== "object") {
 return { success: false, status: "REJECTED", code: "INVALID_BODY", error: "Body mutasi berpasangan tidak valid." };
 }
 const pairId = String(body.pairId || body.requestId || "").trim() || ("PAIR-" + Utilities.getUuid().substring(0, 12));
  const linkedHoldId = String(body.holdId || body.holdTransactionId || "").trim();
  const operatorName = String(body.operator || body.user || body.actor || "").trim();
 const sourceRaw = body.source;
 const targetRaw = body.target;
 if (!sourceRaw || typeof sourceRaw !== "object" || !targetRaw || typeof targetRaw !== "object") {
 return { success: false, status: "REJECTED", code: "PAIRED_PAYLOAD_MISSING", pairId: pairId, error: "Payload source dan target wajib diisi." };
 }

 const sourceCode = String(sourceRaw.kodeBarang || sourceRaw.kode || "").trim().toUpperCase();
 const targetCode = String(targetRaw.kodeBarang || targetRaw.kode || "").trim().toUpperCase();
 const sourceEntity = resolveMutationEntityFromCode_(sourceCode);
 const targetEntity = resolveMutationEntityFromCode_(targetCode);
 if (!sourceEntity || !targetEntity) {
 return {
 success: false,
 status: "REJECTED",
 code: "NON_PURE_MUTATION_CODE",
 pairId: pairId,
 writeOccurred: false,
 error: "Mutasi berpasangan hanya mendukung kode entitas CV dan PT, termasuk prefix WK-/MM- pada PT."
 };
 }
 if (sourceEntity === targetEntity) {
 return {
 success: false,
 status: "REJECTED",
 code: "SAME_ENTITY_MUTATION",
 pairId: pairId,
 writeOccurred: false,
 error: "Entitas sumber dan tujuan tidak boleh sama (" + sourceEntity + ")."
 };
 }
 if (!isPureMutationPairCode_(sourceCode, targetCode)) {
 return {
 success: false,
 status: "REJECTED",
 code: "NON_PURE_MUTATION_PAIR",
 pairId: pairId,
 writeOccurred: false,
 error: "Pasangan kode tidak memenuhi aturan mutasi murni CV <-> PT."
 };
 }

 const blockReason = getPairedBlockReason_(sourceCode, targetCode);
 if (blockReason) {
 return {
 success: false,
 status: "REJECTED",
 code: "BLOCKED_IDENTITY_REVIEW",
 pairId: pairId,
 writeOccurred: false,
 error: "Pasangan ditahan untuk tinjauan identitas: " + blockReason
 };
 }

 const sourceQty = Number(sourceRaw.qty);
 const targetQty = Number(targetRaw.qty);
 if (!isFinite(sourceQty) || sourceQty <= 0 || !isFinite(targetQty) || targetQty <= 0) {
 return {
 success: false,
 status: "REJECTED",
 code: "INVALID_MUTATION_QTY",
 pairId: pairId,
 writeOccurred: false,
 error: "Qty mutasi wajib lebih besar dari 0."
 };
 }
 if (sourceQty !== targetQty) {
 return {
 success: false,
 status: "REJECTED",
 code: "MUTATION_QTY_MISMATCH",
 pairId: pairId,
 writeOccurred: false,
 error: "Qty keluar (" + sourceQty + ") dan qty masuk (" + targetQty + ") wajib sama."
 };
 }

 // Validasi pasangan terdaftar di sheet "Stok Gabungan Per Divisi" kolom H & I
 const ss = getSS();
 const paired = readPairedCodesFromCombinedSheet_(ss);
 if (!paired.success) {
 return {
 success: false,
 status: "REJECTED",
 code: paired.code || "COMBINED_SHEET_NOT_FOUND",
 pairId: pairId,
 writeOccurred: false,
 error: paired.error || "Gagal membaca peta pasangan resmi."
 };
 }
 if (String(paired.partnerByCode[sourceCode] || "").trim().toUpperCase() !== targetCode) {
 return {
 success: false,
 status: "REJECTED",
 code: "UNREGISTERED_MUTATION_PAIR",
 pairId: pairId,
 writeOccurred: false,
 error: "Pasangan " + sourceCode + " <-> " + targetCode + " tidak terdaftar di 'Stok Gabungan Per Divisi' kolom H & I."
 };
 }

 const outKeterangan = buildPairedMutationKeterangan_(sourceRaw.keterangan, "Mutasi ke " + targetEntity);
 const inKeterangan = buildPairedMutationKeterangan_(targetRaw.keterangan, "Mutasi dari " + sourceEntity);
 const sharedDate = sourceRaw.tanggal || targetRaw.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT);

 const sourceTxId = pairId + ":OUT";
 const targetTxId = pairId + ":IN";
 const sourceReq = normalizeIncomingRequest_(Object.assign({}, sourceRaw, {
 sheet: sourceRaw.sheet || "Barang keluar",
 entitas: sourceEntity,
 kodeBarang: sourceCode,
 qty: sourceQty,
 tanggal: sharedDate,
 keterangan: outKeterangan,
 transactionId: sourceRaw.transactionId || sourceTxId,
 nonce: sourceRaw.nonce || sourceTxId,
 requestId: sourceRaw.requestId || sourceTxId,
 _syncMode: true
 }));
 const targetReq = normalizeIncomingRequest_(Object.assign({}, targetRaw, {
 sheet: targetRaw.sheet || "Barang masuk",
 entitas: targetEntity,
 kodeBarang: targetCode,
 qty: targetQty,
 tanggal: sharedDate,
 keterangan: inKeterangan,
 transactionId: targetRaw.transactionId || targetTxId,
 nonce: targetRaw.nonce || targetTxId,
 requestId: targetRaw.requestId || targetTxId,
 _syncMode: true
 }));

 if (String(sourceReq.sheet || "").trim() !== "Barang keluar" || String(targetReq.sheet || "").trim() !== "Barang masuk") {
 return { success: false, status: "REJECTED", code: "INVALID_PAIRED_SHEETS", pairId: pairId, writeOccurred: false, error: "Mutasi berpasangan wajib keluar dari 'Barang keluar' dan masuk ke 'Barang masuk'." };
 }

 const srcCheck = validateTransactionRequest_(sourceReq, { requireDate: true, requireEntity: true });
 if (!srcCheck.valid) {
 return { success: false, status: "REJECTED", code: srcCheck.code || "SOURCE_VALIDATION_FAILED", pairId: pairId, error: srcCheck.error, writeOccurred: false };
 }
 const tgtCheck = validateTransactionRequest_(targetReq, { requireDate: true, requireEntity: true });
 if (!tgtCheck.valid) {
 return { success: false, status: "REJECTED", code: tgtCheck.code || "TARGET_VALIDATION_FAILED", pairId: pairId, error: tgtCheck.error, writeOccurred: false };
 }

 const lock = LockService.getScriptLock();
 if (!lock.tryLock(20000)) {
 return { success: false, status: "UNKNOWN", code: "LOCK_TIMEOUT", pairId: pairId, writeOccurred: "unknown", error: "Lock backend tidak tersedia; lakukan read-back sebelum retry." };
 }
 let sourceResult = null;
 let targetResult = null;
 try {
 sourceResult = addTransaction(sourceReq, { allowNegativeStock: true, skipScriptLock: true, deferPostWriteSync: true });
 if (!sourceResult || sourceResult.success !== true) {
 return {
 success: false,
 status: "REJECTED",
 code: (sourceResult && sourceResult.code) || "SOURCE_FAILED_ABORTED",
 pairId: pairId,
 needsReconciliation: false,
 writeOccurred: false,
 source: sourceResult || null,
 target: null,
 error: (sourceResult && sourceResult.error) || "Transaksi sumber gagal; transaksi tujuan dibatalkan."
 };
 }

 targetResult = addTransaction(targetReq, { skipScriptLock: true, deferPostWriteSync: true });
 if (!targetResult || targetResult.success !== true) {
  try {
    appendHoldMutationEvent_(ss, {
      eventId: pairId + ":RECON", refId: pairId, holdId: linkedHoldId,
      eventType: "MUTASI_CV_PT", status: "NEEDS_RECONCILIATION",
      direction: sourceCode + " -> " + targetCode,
      qtyTarget: sourceQty, qtyRealized: 0, sisaQty: sourceQty,
      note: "Sisi :OUT sukses (" + sourceReq.transactionId + "), sisi :IN gagal (" + targetReq.transactionId + "). Retry dengan pairId sama." + (operatorName ? " | op:" + operatorName : "")
    });
  } catch (_holdReconError) { console.error("appendHoldMutationEvent_ RECON gagal: " + _holdReconError.message); }

 return {
 success: false,
 status: "NEEDS_RECONCILIATION",
 code: (targetResult && targetResult.code) || "TARGET_FAILED_AFTER_SOURCE_APPLIED",
 pairId: pairId,
 needsReconciliation: true,
 writeOccurred: true,
 source: sourceResult,
 target: targetResult || null,
 error: (targetResult && targetResult.error) || "Transaksi sumber berhasil tetapi transaksi tujuan gagal; perlu rekonsiliasi. Retry dengan pairId sama untuk forward recovery."
 };
 }
  let holdLifecycle = null;
  try {
    appendHoldMutationEvent_(ss, {
      eventId: pairId + ":COMPLETED", refId: pairId, holdId: linkedHoldId,
      eventType: "MUTASI_CV_PT", status: "COMPLETED",
      direction: sourceCode + " -> " + targetCode,
      qtyTarget: sourceQty, qtyRealized: targetQty, sisaQty: 0,
      note: (outKeterangan || "") + " | ref:" + sourceReq.transactionId + "," + targetReq.transactionId + (operatorName ? " | op:" + operatorName : "")
    });
    if (linkedHoldId) {
      const holdStates = getLatestHoldMutationStates_(ss);
      const holdTargetQty = Math.max(targetQty, Number(holdStates.targetByHoldId[linkedHoldId] || 0));
      const holdRealizedQty = Math.max(0, Number(holdStates.realizedByHoldId[linkedHoldId] || 0));
      const holdRemainingQty = Math.max(0, holdTargetQty - holdRealizedQty);
      const holdNextStatus = holdRemainingQty <= 0 ? "COMPLETED" : "PARTIAL_FULFILLED";
      appendHoldMutationEvent_(ss, {
        eventId: pairId + ":HOLD_UPDATE", refId: linkedHoldId, holdId: linkedHoldId,
        eventType: "HOLD", status: holdNextStatus,
        direction: sourceCode + " -> " + targetCode,
        qtyTarget: holdTargetQty, qtyRealized: holdRealizedQty, sisaQty: holdRemainingQty,
        note: "Update dari mutasi " + pairId + (operatorName ? " | op:" + operatorName : "")
      });
      holdLifecycle = {
        holdId: linkedHoldId, status: holdNextStatus,
        qtyTarget: holdTargetQty, qtyRealized: holdRealizedQty, sisaQty: holdRemainingQty
      };
    }
  } catch (_holdCompleteError) { console.error("appendHoldMutationEvent_ COMPLETED gagal: " + _holdCompleteError.message); }

 } finally {
 if (lock.hasLock()) lock.releaseLock();
 }

 // Jalankan post-write sync 1x setelah kedua sisi (keluar & masuk) berhasil
 try { updateLastUpdateTimestamp(); } catch (tsErr) { console.error("updateLastUpdateTimestamp gagal: " + tsErr.message); }
 try { clearMasterCache(); } catch (mcErr) { console.error("clearMasterCache gagal: " + mcErr.message); }
 try { syncDivisionStockLightweight_(); } catch (divErr) { console.error("syncDivisionStockLightweight_ gagal: " + divErr.message); }

 return {
 success: true,
 status: "COMPLETED",
 code: "PAIRED_MUTATION_APPLIED",
 pairId: pairId,
 needsReconciliation: false,
 writeOccurred: true,
 summary: {
 from: sourceEntity + " " + sourceCode + " (-" + sourceQty + ", " + outKeterangan + ")",
 to: targetEntity + " " + targetCode + " (+" + targetQty + ", " + inKeterangan + ")"
 },
 source: sourceResult,
 target: targetResult,
 sourceReadAt: new Date().toISOString()
 };
}

// =====================================================================
// 6.8.8 — RIWAYAT HOLD & MUTASI (APPEND-ONLY EVENT LOG + LIFECYCLE)
// =====================================================================

function ensureHoldMutationHistorySheet_(ss) {
  const targetSS = ss || getSS();
  let sh = targetSS.getSheetByName(HOLD_MUTASI_SHEET_NAME);
  if (!sh) {
    sh = targetSS.insertSheet(HOLD_MUTASI_SHEET_NAME);
    sh.getRange(1, 1, 1, HOLD_MUTASI_HEADERS.length).setValues([HOLD_MUTASI_HEADERS]);
    if (typeof styleOperationalHeader_ === "function") {
      try {
        sh.getRange(1, 1, 1, HOLD_MUTASI_HEADERS.length)
          .setBackground(UI_PRIMARY)
          .setFontColor("#FFFFFF")
          .setFontWeight("bold");
        sh.setFrozenRows(1);
      } catch (_fmtErr) {}
    }
  } else if (sh.getLastRow() < 1) {
    sh.getRange(1, 1, 1, HOLD_MUTASI_HEADERS.length).setValues([HOLD_MUTASI_HEADERS]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function setupHoldMutationHistorySheet_() {
  const sh = ensureHoldMutationHistorySheet_(getSS());
  return {
    success: true,
    status: "READY",
    sheetName: sh.getName(),
    columns: HOLD_MUTASI_HEADERS,
    rows: Math.max(0, sh.getLastRow() - 1)
  };
}

function appendHoldMutationEvent_(ss, ev) {
  if (!ev || typeof ev !== "object") return { appended: false, reason: "INVALID_EVENT" };
  const sh = ensureHoldMutationHistorySheet_(ss);
  const eventId = String(ev.eventId || "").trim() || ("EVT-" + Utilities.getUuid().substring(0, 12));
  const lastRow = sh.getLastRow();
  if (lastRow >= 2) {
    const startRow = Math.max(2, lastRow - 2000 + 1);
    const ids = sh.getRange(startRow, 1, lastRow - startRow + 1, 1).getValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      if (String(ids[i][0] || "").trim() === eventId) {
        return { appended: false, duplicate: true, eventId: eventId };
      }
    }
  }
  const ts = ev.timestamp || new Date().toISOString();
  const row = [
    eventId,
    ts,
    String(ev.refId || "").trim(),
    String(ev.holdId || "").trim(),
    String(ev.eventType || "").trim().toUpperCase(),
    String(ev.status || "").trim().toUpperCase(),
    String(ev.direction || "").trim(),
    Math.max(0, Number(ev.qtyTarget) || 0),
    Math.max(0, Number(ev.qtyRealized) || 0),
    Math.max(0, Number(ev.sisaQty) || 0),
    String(ev.note || "").trim()
  ];
  sh.appendRow(row);
  return { appended: true, eventId: eventId, row: sh.getLastRow() };
}

function findHoldMutationEventById_(ss, eventId) {
  const targetSS = ss || getSS();
  const sh = targetSS.getSheetByName(HOLD_MUTASI_SHEET_NAME);
  const wantedId = String(eventId || "").trim();
  if (!sh || !wantedId || sh.getLastRow() < 2) return null;
  const lastRow = sh.getLastRow();
  const startRow = Math.max(2, lastRow - 2000 + 1);
  const values = sh.getRange(startRow, 1, lastRow - startRow + 1, HOLD_MUTASI_HEADERS.length).getValues();
  for (let i = values.length - 1; i >= 0; i--) {
    if (String(values[i][0] || "").trim() !== wantedId) continue;
    return {
      eventId: wantedId,
      refId: String(values[i][2] || "").trim(),
      holdId: String(values[i][3] || "").trim(),
      eventType: String(values[i][4] || "").trim().toUpperCase(),
      status: String(values[i][5] || "").trim().toUpperCase()
    };
  }
  return null;
}

function getLatestHoldMutationStates_(ss) {
  const targetSS = ss || getSS();
  const sh = targetSS.getSheetByName(HOLD_MUTASI_SHEET_NAME);
  const byRefId = Object.create(null);
  const realizedByHoldId = Object.create(null);
  const targetByHoldId = Object.create(null);
  const countedRealizationEventIds = Object.create(null);
  if (!sh || sh.getLastRow() < 2) return { byRefId, realizedByHoldId, targetByHoldId };
  const values = sh.getRange(2, 1, sh.getLastRow() - 1, HOLD_MUTASI_HEADERS.length).getValues();
  for (let i = 0; i < values.length; i++) {
    const r = values[i];
    const eventId = String(r[0] || "").trim();
    const ts = r[1] instanceof Date ? r[1].toISOString() : String(r[1] || "");
    const refId = String(r[2] || "").trim();
    const holdId = String(r[3] || "").trim();
    const eventType = String(r[4] || "").trim().toUpperCase();
    const status = String(r[5] || "").trim().toUpperCase();
    const direction = String(r[6] || "").trim();
    const qtyTarget = Math.max(0, Number(r[7]) || 0);
    const qtyRealized = Math.max(0, Number(r[8]) || 0);
    const sisaQty = Math.max(0, Number(r[9]) || 0);
    const note = String(r[10] || "").trim();
    if (refId) byRefId[refId] = { eventId, timestamp: ts, refId, holdId, eventType, status, direction, qtyTarget, qtyRealized, sisaQty, note };
    if (holdId) {
      if (eventType === "HOLD" && qtyTarget > 0) targetByHoldId[holdId] = Math.max(targetByHoldId[holdId] || 0, qtyTarget);
      const isPairedCompletion = eventType === "MUTASI_CV_PT" && status === "COMPLETED";
      const isOrdinaryHoldRealization = eventType === "HOLD" && status === "COMPLETED" && /:HOLD_REALIZED$/i.test(eventId);
      if (isPairedCompletion || isOrdinaryHoldRealization) {
        const eventKey = holdId + "|" + (eventId || ("row:" + i));
        if (!countedRealizationEventIds[eventKey]) {
          countedRealizationEventIds[eventKey] = true;
          realizedByHoldId[holdId] = (realizedByHoldId[holdId] || 0) + qtyRealized;
        }
      }
    }
  }
  return { byRefId, realizedByHoldId, targetByHoldId };
}

function getHoldMutationHistory_(params) {
  params = params || {};
  const ss = getSS();
  const sh = ss.getSheetByName(HOLD_MUTASI_SHEET_NAME);
  if (!sh || sh.getLastRow() < 2) {
    return { success: true, sheetName: HOLD_MUTASI_SHEET_NAME, total: 0, page: 1, pageSize: 50, items: [] };
  }
  const eventTypeFilter = String(params.eventType || params.jenisEvent || "").trim().toUpperCase();
  const statusFilter = String(params.status || "").trim().toUpperCase();
  const refFilter = String(params.refId || "").trim();
  const holdFilter = String(params.holdId || "").trim();
  const page = Math.max(1, Math.floor(Number(params.page) || 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(Number(params.pageSize || params.limit) || 50)));

  const values = sh.getRange(2, 1, sh.getLastRow() - 1, HOLD_MUTASI_HEADERS.length).getValues();
  const matched = [];
  for (let i = values.length - 1; i >= 0; i--) {
    const r = values[i];
    const item = {
      eventId: String(r[0] || "").trim(),
      timestamp: r[1] instanceof Date ? r[1].toISOString() : String(r[1] || ""),
      refId: String(r[2] || "").trim(),
      holdId: String(r[3] || "").trim(),
      eventType: String(r[4] || "").trim().toUpperCase(),
      status: String(r[5] || "").trim().toUpperCase(),
      direction: String(r[6] || "").trim(),
      qtyTarget: Math.max(0, Number(r[7]) || 0),
      qtyRealized: Math.max(0, Number(r[8]) || 0),
      sisaQty: Math.max(0, Number(r[9]) || 0),
      note: String(r[10] || "").trim()
    };
    if (eventTypeFilter && item.eventType !== eventTypeFilter) continue;
    if (statusFilter && item.status !== statusFilter) continue;
    if (refFilter && item.refId !== refFilter) continue;
    if (holdFilter && item.holdId !== holdFilter) continue;
    matched.push(item);
  }
  const start = (page - 1) * pageSize;
  return {
    success: true,
    sheetName: HOLD_MUTASI_SHEET_NAME,
    total: matched.length,
    page: page,
    pageSize: pageSize,
    items: matched.slice(start, start + pageSize)
  };
}

function splitIntoChunks_(items, chunkSize) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.max(1, Math.floor(Number(chunkSize) || HOLD_CHUNK_SIZE));
  const chunks = [];
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size));
  }
  return chunks;
}


/**
 * Read-only three-lane classification. Only "bersih" items may enter Sync.
 * Identity comes exclusively from the official H:I paired-code map.
 */

/**
 * Persists a preflight shortage as a HOLD without putting it in the Sync cart.
 * The lock spans the shortage check and the existing addTransaction HOLD writer.
 */
function stageHoldFromPreflight_(body) {
  body = body || {};
  const kode = String(body.kode || "").trim().toUpperCase();
  const entitas = resolveMutationEntityFromCode_(kode) || String(body.entitas || "").trim().toUpperCase();
  const qty = Number(body.qty);
  const tanggal = String(body.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT));
  const clientItemId = String(body.clientItemId || body.idempotencyKey || "").trim();
  if (!kode || !["CV", "PT"].includes(entitas) || !isFinite(qty) || qty <= 0 ||
      !/^[A-Za-z0-9._:-]{8,64}$/.test(clientItemId)) {
    return { success: false, status: "REJECTED", code: "INVALID_HOLD_STAGE_PAYLOAD", writeOccurred: false, error: "Kode, entitas, qty, dan clientItemId wajib valid." };
  }
  const transactionId = "HOLD-" + clientItemId;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { success: false, status: "RETRY", code: "LOCK_TIMEOUT", transactionId: transactionId, writeOccurred: "unknown", error: "Lock backend sibuk; periksa status HOLD sebelum retry." };
  try {
    const ss = getSS();
    const priorEvent = findHoldMutationEventById_(ss, transactionId + ":HOLD_OPEN");
    if (priorEvent) {
      if (priorEvent.eventType !== "HOLD" || priorEvent.status !== "OPEN" || priorEvent.holdId !== transactionId) {
        return { success: false, status: "CONFLICT", code: "HOLD_STAGE_IDEMPOTENCY_CONFLICT", transactionId: transactionId, writeOccurred: false, error: "ID item sudah digunakan oleh event lain." };
      }
      const priorLedger = findIdempotencyRecord_(transactionId, transactionId);
      const priorRead = priorLedger ? readBackByRecord_(priorLedger) : null;
      if (!priorRead || priorRead.matched !== true) return { success: false, status: "UNKNOWN", code: "HOLD_STAGE_READBACK_AMBIGUOUS", transactionId: transactionId, writeOccurred: true, error: "Event HOLD ada tetapi transaksi asal belum terbukti pada ledger." };
      return { success: true, status: "OPEN", code: "HOLD_STAGE_IDEMPOTENT", holdId: transactionId, transactionId: transactionId, readBack: priorRead, duplicate: true };
    }
    const stock = getStockByCode(kode, entitas);
    if (!stock || stock.success !== true) return { success: false, status: "REJECTED", code: "LIVE_STOCK_UNAVAILABLE", writeOccurred: false, error: stock && stock.error ? stock.error : "Stok live tidak dapat dibaca." };
    const rawAvailable = Number(stock.stockAkhir);
    if (stock.stockAkhir === null || stock.stockAkhir === undefined || String(stock.stockAkhir).trim() === "" || !isFinite(rawAvailable)) return { success: false, status: "REJECTED", code: "LIVE_STOCK_INVALID", writeOccurred: false, error: "Nilai Stock Akhir tidak valid; HOLD tidak dibuat." };
    const available = Math.max(0, rawAvailable);
    if (available >= qty) return { success: false, status: "REJECTED", code: "STOCK_BECAME_AVAILABLE", availableQty: available, requestedQty: qty, writeOccurred: false, error: "Stok sudah mencukupi. Jalankan preflight ulang agar item masuk jalur bersih." };
    const result = addTransaction({
      action: "addTransaction", requestId: transactionId, transactionId: transactionId, nonce: transactionId,
      sheet: "Barang keluar", entitas: entitas, kodeBarang: kode, qty: qty, tanggal: tanggal,
      keterangan: String(body.keterangan || "HOLD hasil preflight stok kurang").trim()
    }, { skipScriptLock: true, deferPostWriteSync: true, forceHoldOnly: true });
    if (!result || result.success !== true || result.status !== "APPLIED" || result.shortage !== true || !result.readBack || result.readBack.matched !== true) {
      return Object.assign({ transactionId: transactionId, writeOccurred: result && result.writeOccurred !== undefined ? result.writeOccurred : "unknown" }, result || { success: false, status: "UNKNOWN", code: "HOLD_STAGE_RESULT_MISSING", error: "Hasil pencatatan HOLD belum dapat diverifikasi." });
    }
    let holdEvent = findHoldMutationEventById_(ss, transactionId + ":HOLD_OPEN");
    if (!holdEvent && Number(result.holdQty) > 0) {
      appendHoldMutationEvent_(ss, {
        eventId: transactionId + ":HOLD_OPEN", refId: transactionId, holdId: transactionId,
        eventType: "HOLD", status: "OPEN", direction: entitas + " " + kode,
        qtyTarget: Number(result.holdQty), qtyRealized: 0, sisaQty: Number(result.holdQty),
        note: String(result.keterangan || body.keterangan || "HOLD hasil preflight stok kurang")
      });
      holdEvent = findHoldMutationEventById_(ss, transactionId + ":HOLD_OPEN");
    }
    if (!holdEvent || holdEvent.eventType !== "HOLD" || holdEvent.status !== "OPEN" || holdEvent.holdId !== transactionId) {
      return { success: false, status: "UNKNOWN", code: "HOLD_STAGE_EVENT_READBACK_FAILED", transactionId: transactionId, writeOccurred: true, readBack: result.readBack, error: "Baris transaksi tercatat, tetapi event HOLD:OPEN belum terbukti. Jangan retry dengan ID baru." };
    }
    return { success: true, status: "OPEN", code: "HOLD_STAGED", holdId: transactionId, transactionId: transactionId, readBack: result.readBack, shortage: result.shortage, duplicate: false };
  } finally {
    if (typeof lock.hasLock === "function" ? lock.hasLock() : true) lock.releaseLock();
  }
}

function preflightHoldMutationBatch_(body) {
  body = body || {};
  const input = Array.isArray(body.items) ? body.items : [];
  if (!input.length) return { success: false, code: "PREFLIGHT_ITEMS_REQUIRED", error: "items wajib berisi minimal satu barang." };
  if (input.length > BULK_MAX_ITEMS) return { success: false, code: "PREFLIGHT_CHUNK_TOO_LARGE", maxChunk: BULK_MAX_ITEMS, error: "Jumlah item melebihi batas batch." };
  const ss = getSS();
  const paired = readPairedCodesFromCombinedSheet_(ss);
  if (!paired || paired.success !== true) return paired || { success: false, code: "PAIRED_MAP_UNAVAILABLE", error: "Peta pasangan kode tidak tersedia." };
  const states = getLatestHoldMutationStates_(ss);
  const active = { OPEN: true, PARTIAL_FULFILLED: true, NEEDS_RECONCILIATION: true };
  const result = { success: true, maxChunk: BULK_MAX_ITEMS, bersih: [], holdMutasi: [], holdIndependen: [], rejected: [] };
  input.forEach(function(raw, index) {
    const item = raw && typeof raw === "object" ? raw : {};
    const kode = String(item.kode || "").trim().toUpperCase();
    const qty = Number(item.qty);
    const entitas = resolveMutationEntityFromCode_(kode) || String(item.entitas || "").trim().toUpperCase();
    if (!kode || !isFinite(qty) || qty <= 0 || (entitas !== "CV" && entitas !== "PT")) {
      result.rejected.push({ index: index, item: item, code: "INVALID_PREFLIGHT_ITEM", reason: "Kode, qty, atau entitas tidak valid." });
      return;
    }
    const stock = getStockByCode(kode, entitas);
    if (!stock || stock.success !== true) {
      result.rejected.push({ index: index, item: item, code: "LIVE_STOCK_UNAVAILABLE", reason: stock && stock.error ? stock.error : "Stok live tidak dapat dibaca." });
      return;
    }
    const rawAvailable = Number(stock.stockAkhir);
    if (stock.stockAkhir === null || stock.stockAkhir === undefined || String(stock.stockAkhir).trim() === "" || !isFinite(rawAvailable)) {
      result.rejected.push({ index: index, item: item, code: "LIVE_STOCK_INVALID", reason: "Nilai Stock Akhir tidak valid." });
      return;
    }
    const available = Math.max(0, rawAvailable);
    const row = {
      index: index, kode: kode, nama: String(item.nama || stock.nama || ""),
      qty: qty, satuan: String(item.satuan || stock.satuan || ""),
      entitas: entitas, sumber: String(item.sumber || ""), refId: String(item.refId || ""),
      availableQty: available, shortageQty: Math.max(0, qty - available)
    };
    const partnerCode = paired.partnerByCode[kode] || "";
    if (row.refId) {
      const latest = states.byRefId[row.refId];
      if (!latest || !active[latest.status]) {
        result.rejected.push({ index: index, item: item, code: "HOLD_NOT_ACTIVE", reason: "Referensi HOLD tidak ditemukan atau sudah final." });
        return;
      }
      row.holdId = latest.holdId || latest.refId;
      row.holdStatus = latest.status;
      row.remainingQty = Math.max(0, Number(latest.sisaQty) || 0);
      if (row.remainingQty <= 0) {
        result.rejected.push({ index: index, item: item, code: "HOLD_NO_REMAINING", reason: "Referensi HOLD tidak memiliki sisa qty untuk diproses." });
        return;
      }
      if (partnerCode) {
        row.lane = "holdMutasi";
        row.partnerCode = partnerCode;
        row.partnerEntity = resolveMutationEntityFromCode_(partnerCode) || "";
        result.holdMutasi.push(row);
      } else {
        row.lane = "holdIndependen";
        result.holdIndependen.push(row);
      }
      return;
    }
    if (available >= qty) {
      row.lane = "bersih";
      result.bersih.push(row);
      return;
    }
    if (partnerCode) {
      row.lane = "holdMutasi";
      row.partnerCode = partnerCode;
      row.partnerEntity = resolveMutationEntityFromCode_(partnerCode) || "";
      result.holdMutasi.push(row);
      return;
    }
    row.lane = "holdIndependen";
    result.holdIndependen.push(row);
  });
  result.counts = {
    total: input.length, bersih: result.bersih.length,
    holdMutasi: result.holdMutasi.length, holdIndependen: result.holdIndependen.length,
    rejected: result.rejected.length
  };
  return result;
}

/**
 * Executes a single independent HOLD realization under one ScriptLock.
 * Reuses addTransaction's ledger, transaction-row verification and HOLD audit.
 * It never converts RELEASED into COMPLETED.
 */
function completeHoldIndependent_(body) {
  body = body || {};
  const holdId = String(body.holdId || body.refId || "").trim();
  const kode = String(body.kode || body.kodeBarang || "").trim().toUpperCase();
  const qty = Number(body.qty);
  const entitas = resolveMutationEntityFromCode_(kode) || String(body.entitas || "").trim().toUpperCase();
  const tanggal = String(body.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT));
  const idempotencyKey = String(body.idempotencyKey || body.requestId || "").trim();
  if (!holdId || !kode || !isFinite(qty) || qty <= 0 || !idempotencyKey || !/^[A-Za-z0-9._:-]{8,64}$/.test(idempotencyKey)) {
    return { success: false, status: "REJECTED", code: "INVALID_HOLD_REALIZATION_PAYLOAD", writeOccurred: false, error: "holdId, kode, qty, dan idempotencyKey valid wajib diisi." };
  }
  if (entitas !== "CV" && entitas !== "PT") return { success: false, status: "REJECTED", code: "INVALID_ENTITY", writeOccurred: false, error: "Entitas kode tidak valid." };

  const transactionId = "HRI-" + idempotencyKey;
  const eventId = transactionId + ":HOLD_REALIZED";
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { success: false, status: "RETRY", code: "LOCK_TIMEOUT", holdId: holdId, writeOccurred: "unknown", error: "Lock backend tidak tersedia; baca ulang status sebelum retry." };
  try {
    const ss = getSS();
    const priorEvent = findHoldMutationEventById_(ss, eventId);
    if (priorEvent) {
      if (priorEvent.eventType !== "HOLD" || priorEvent.status !== "COMPLETED" || priorEvent.holdId !== holdId) {
        return { success: false, status: "CONFLICT", code: "HOLD_EVENT_ID_REUSE_CONFLICT", holdId: holdId, eventId: eventId, writeOccurred: false, error: "Idempotency key telah dipakai oleh event lain." };
      }
      const priorLedger = findIdempotencyRecord_(transactionId, transactionId);
      const priorRead = priorLedger ? readBackByRecord_(priorLedger) : null;
      const priorSheet = ss.getSheetByName("Barang keluar");
      const priorQty = priorSheet && priorRead && Number.isInteger(Number(priorRead.row))
        ? Number(priorSheet.getRange(Number(priorRead.row), 6).getValue()) : NaN;
      const priorStates = getLatestHoldMutationStates_(ss);
      const priorTargetQty = Math.max(0, Number(priorStates.targetByHoldId[holdId] || 0));
      const priorRealizedQty = Math.max(0, Number(priorStates.realizedByHoldId[holdId] || 0));
      if (!priorRead || priorRead.matched !== true || !priorLedger ||
          priorLedger.sheet !== "Barang keluar" || priorLedger.kodeBarang !== kode ||
          Number(priorLedger.qty) !== qty || priorQty !== qty || priorRealizedQty < priorTargetQty) {
        return { success: false, status: "UNKNOWN", code: "HOLD_REALIZATION_TRANSACTION_READBACK_FAILED", holdId: holdId, eventId: eventId, transactionId: transactionId, writeOccurred: true, readBack: priorRead || null, writtenQty: priorQty, realizedQty: priorRealizedQty, targetQty: priorTargetQty, error: "Event selesai ditemukan, tetapi transaksi stok penuh dan agregat realisasi belum terbukti." };
      }
      return { success: true, status: "COMPLETED", code: "HOLD_REALIZATION_IDEMPOTENT", holdId: holdId, eventId: eventId, transactionId: transactionId, readBack: priorRead, duplicate: true };
    }

    const states = getLatestHoldMutationStates_(ss);
    const latest = states.byRefId[holdId];
    const activeStatuses = { OPEN: true };
    if (!latest || !activeStatuses[latest.status]) {
      return { success: false, status: "REJECTED", code: "HOLD_NOT_ACTIVE", holdId: holdId, currentStatus: latest ? latest.status : "NOT_FOUND", writeOccurred: false, error: "HOLD tidak aktif atau tidak ditemukan." };
    }
    const pairedNow = readPairedCodesFromCombinedSheet_(ss);
    if (!pairedNow || pairedNow.success !== true) return pairedNow || { success: false, status: "REJECTED", code: "PAIRED_MAP_UNAVAILABLE", holdId: holdId, writeOccurred: false, error: "Peta pasangan kode tidak tersedia." };
    const currentPartnerCode = pairedNow.partnerByCode[kode] || "";
    if (currentPartnerCode) {
      return { success: false, status: "REJECTED", code: "HOLD_NOW_PAIRED", holdId: holdId, partnerCode: currentPartnerCode, partnerEntity: resolveMutationEntityFromCode_(currentPartnerCode), writeOccurred: false, error: "Kode HOLD kini memiliki pasangan resmi; lanjutkan melalui halaman Mutasi." };
    }
    const targetQty = Math.max(0, Number(states.targetByHoldId[holdId] || latest.qtyTarget) || 0);
    const realizedQty = Math.max(0, Number(states.realizedByHoldId[holdId] || 0));
    if (realizedQty > 0) {
      return { success: false, status: "REJECTED", code: "HOLD_REQUIRES_RECONCILIATION", holdId: holdId, realizedQty: realizedQty, writeOccurred: false, error: "HOLD yang pernah terealisasi sebagian harus direkonsiliasi, bukan dieksekusi ulang." };
    }
    const remainingQty = Math.max(0, targetQty - realizedQty);
    if (remainingQty <= 0 || Math.abs(qty - remainingQty) > 0.0000001) {
      return { success: false, status: "REJECTED", code: "HOLD_QTY_MUST_MATCH_REMAINING", holdId: holdId, remainingQty: remainingQty, requestedQty: qty, writeOccurred: false, error: "Realisasi harus sama dengan sisa HOLD agar status final dan ledger tetap konsisten." };
    }
    const direction = String(latest.direction || "").trim().toUpperCase();
    const directionMatch = direction.match(/^(CV|PT)\s+(.+)$/);
    const expectedCode = directionMatch ? String(directionMatch[2] || "").trim() : "";
    if (expectedCode && expectedCode !== kode) {
      return { success: false, status: "REJECTED", code: "HOLD_CODE_MISMATCH", holdId: holdId, expectedCode: expectedCode, writeOccurred: false, error: "Kode barang tidak sama dengan kode pada HOLD." };
    }
    const stock = getStockByCode(kode, entitas);
    if (!stock || stock.success !== true) {
      return { success: false, status: "REJECTED", code: "LIVE_STOCK_UNAVAILABLE", holdId: holdId, writeOccurred: false, error: stock && stock.error ? stock.error : "Stok live tidak dapat dibaca." };
    }
    const rawAvailable = Number(stock.stockAkhir);
    if (stock.stockAkhir === null || stock.stockAkhir === undefined || String(stock.stockAkhir).trim() === "" || !isFinite(rawAvailable)) return { success: false, status: "REJECTED", code: "LIVE_STOCK_INVALID", holdId: holdId, writeOccurred: false, error: "Nilai Stock Akhir tidak valid; HOLD tetap aktif." };
    const available = Math.max(0, rawAvailable);
    if (available < qty) {
      return { success: false, status: "REJECTED", code: "INSUFFICIENT_STOCK", holdId: holdId, availableQty: available, requestedQty: qty, writeOccurred: false, error: "Stok live belum mencukupi; HOLD tetap aktif." };
    }

    const transactionBody = {
      action: "addTransaction", requestId: transactionId, transactionId: transactionId, nonce: transactionId,
      sheet: "Barang keluar", entitas: entitas, kodeBarang: kode, qty: qty, tanggal: tanggal,
      holdTransactionId: holdId,
      keterangan: String(body.keterangan || ("Realisasi HOLD " + holdId)).trim()
    };
    const priorLedger = findIdempotencyRecord_(transactionId, transactionId);
    let txResult = null;
    if (priorLedger) {
      const priorRead = readBackByRecord_(priorLedger);
      if (priorRead && priorRead.matched === true) {
        if (priorLedger.sheet !== "Barang keluar" || priorLedger.kodeBarang !== kode || Number(priorLedger.qty) !== qty) {
          return { success: false, status: "CONFLICT", code: "HOLD_TRANSACTION_IDENTITY_CONFLICT", holdId: holdId, transactionId: transactionId, writeOccurred: false, error: "Idempotency key transaksi sudah dipakai untuk payload berbeda." };
        }
        txResult = { success: true, status: "APPLIED", transactionId: transactionId, row: priorRead.row, readBack: priorRead, replayed: true };
      } else if (!priorLedger.dataRow && priorLedger.status !== "APPLIED" &&
          String(priorLedger.writeOccurred || "").toLowerCase() === "false") {
        txResult = addTransaction(transactionBody, { skipScriptLock: true, deferPostWriteSync: true, requireFullQty: true });
      } else {
        return { success: false, status: "UNKNOWN", code: "HOLD_TRANSACTION_READBACK_AMBIGUOUS", holdId: holdId, transactionId: transactionId, writeOccurred: priorLedger.writeOccurred, readBack: priorRead || null, error: "Transaksi pernah dimulai dan tidak terbukti belum menulis; tidak dilakukan write ulang." };
      }
    } else {
      txResult = addTransaction(transactionBody, { skipScriptLock: true, deferPostWriteSync: true, requireFullQty: true });
    }
    if (!txResult || txResult.success !== true || txResult.status !== "APPLIED" || !txResult.readBack || txResult.readBack.matched !== true) {
      return Object.assign({ holdId: holdId, transactionId: transactionId }, txResult || { success: false, status: "UNKNOWN", code: "HOLD_TRANSACTION_RESULT_MISSING", writeOccurred: "unknown", error: "Hasil transaksi tidak dapat diverifikasi." });
    }

    const txRow = Number(txResult.row || (txResult.readBack && txResult.readBack.row) || 0);
    const txSheet = ss.getSheetByName("Barang keluar");
    if (!txSheet || !Number.isInteger(txRow) || txRow < 1) {
      return { success: false, status: "UNKNOWN", code: "HOLD_TRANSACTION_ROW_READBACK_FAILED", holdId: holdId, transactionId: transactionId, writeOccurred: true, error: "Lokasi baris transaksi belum dapat diverifikasi." };
    }
    const writtenQty = Number(txSheet.getRange(txRow, 6).getValue());
    if (writtenQty !== qty) {
      return { success: false, status: "REJECTED", code: "INSUFFICIENT_STOCK_RACE", holdId: holdId, transactionId: transactionId, requestedQty: qty, writtenQty: writtenQty, writeOccurred: true, error: "Stok berubah sebelum penulisan; transaksi realisasi tidak memenuhi qty penuh. HOLD asal tetap harus ditinjau." };
    }

    let realizedEvent = findHoldMutationEventById_(ss, eventId);
    if (!realizedEvent) {
      appendHoldMutationEvent_(ss, {
        eventId: eventId, refId: holdId, holdId: holdId, eventType: "HOLD", status: "COMPLETED",
        direction: entitas + " " + kode, qtyTarget: qty, qtyRealized: qty, sisaQty: 0,
        note: "Realisasi HOLD terverifikasi via transaksi " + transactionId
      });
      realizedEvent = findHoldMutationEventById_(ss, eventId);
    }
    if (!realizedEvent || realizedEvent.eventType !== "HOLD" || realizedEvent.status !== "COMPLETED" || realizedEvent.holdId !== holdId) {
      return { success: false, status: "UNKNOWN", code: "HOLD_COMPLETION_READBACK_FAILED", holdId: holdId, transactionId: transactionId, eventId: eventId, writeOccurred: true, error: "Transaksi stok sudah tercatat, tetapi event HOLD:COMPLETED belum terbukti. Jangan retry dengan key baru." };
    }
    const finalStates = getLatestHoldMutationStates_(ss);
    const finalRealized = Math.max(0, Number(finalStates.realizedByHoldId[holdId] || 0));
    if (finalRealized < targetQty) {
      return { success: false, status: "UNKNOWN", code: "HOLD_COMPLETION_STATE_READBACK_FAILED", holdId: holdId, transactionId: transactionId, eventId: eventId, realizedQty: finalRealized, targetQty: targetQty, writeOccurred: true, error: "Event ditemukan tetapi agregat realisasi belum memenuhi target HOLD." };
    }
    updateLastUpdateTimestamp();
    clearMasterCache();
    try { syncDivisionStockLightweight_(); } catch (syncErr) { console.error("syncDivisionStockLightweight_ gagal setelah HOLD: " + syncErr.message); }
    return { success: true, status: "COMPLETED", code: "HOLD_REALIZED", holdId: holdId, transactionId: transactionId, eventId: eventId, row: txResult.row || null, readBack: txResult.readBack, duplicate: txResult.replayed === true };
  } finally {
    if (typeof lock.hasLock === "function" ? lock.hasLock() : true) lock.releaseLock();
  }
}

function getActiveHoldMutationQueue_(params) {
  params = params || {};
  const ss = getSS();
  const states = getLatestHoldMutationStates_(ss);
  const paired = readPairedCodesFromCombinedSheet_(ss);
  if (!paired || paired.success !== true) return paired || { success: false, code: "PAIRED_MAP_UNAVAILABLE", error: "Peta pasangan kode tidak tersedia." };
  const activeStatuses = { OPEN: true, PARTIAL_FULFILLED: true, NEEDS_RECONCILIATION: true };
  const items = [];
  const keys = Object.keys(states.byRefId);
  for (let i = 0; i < keys.length; i++) {
    const st = states.byRefId[keys[i]];
    if (!activeStatuses[st.status]) continue;
    const direction = String(st.direction || "").trim().toUpperCase();
    const match = direction.match(/^(CV|PT)\s+(.+)$/);
    const kode = match ? String(match[2] || "").trim() : "";
    const partnerCode = kode ? (paired.partnerByCode[kode] || "") : "";
    items.push(Object.assign({}, st, {
      kode: kode,
      entitas: match ? match[1] : resolveMutationEntityFromCode_(kode),
      holdLane: partnerCode ? "holdMutasi" : "holdIndependen",
      partnerCode: partnerCode || null,
      partnerEntity: partnerCode ? resolveMutationEntityFromCode_(partnerCode) : null
    }));
  }
  const laneFilter = String(params.lane || "").trim().toLowerCase();
  if (laneFilter === "holdmutasi" || laneFilter === "holdindependen") {
    for (let i = items.length - 1; i >= 0; i--) {
      if (String(items[i].holdLane || "").toLowerCase() !== laneFilter) items.splice(i, 1);
    }
  }
  items.sort(function(a, b) {
    return String(b.timestamp || "").localeCompare(String(a.timestamp || ""));
  });
  const chunkSize = Math.min(HOLD_CHUNK_SIZE, Math.max(1, Math.floor(Number(params.chunkSize || params.pageSize || HOLD_CHUNK_SIZE))));
  const chunks = splitIntoChunks_(items, chunkSize);
  const chunkIndex = Math.max(1, Math.floor(Number(params.chunk || params.page || 1)));
  const pageItems = chunks.length ? (chunks[chunkIndex - 1] || []) : [];
  return {
    success: true,
    sheetName: HOLD_MUTASI_SHEET_NAME,
    count: items.length,
    chunk: { index: chunkIndex, size: chunkSize, totalChunks: chunks.length, returned: pageItems.length, max: HOLD_CHUNK_SIZE },
    items: pageItems
  };
}

function releaseHold_(body) {
  body = body || {};
  const holdId = String(body.holdId || body.holdTransactionId || "").trim();
  if (!holdId) return { success: false, status: "REJECTED", code: "MISSING_HOLD_ID", error: "holdId wajib diisi." };
  const reason = String(body.reason || body.alasan || body.keterangan || "Release HOLD oleh operator").trim();
  const operator = String(body.operator || body.user || "").trim();
  const eventId = String(body.eventId || body.requestId || (holdId + ":RELEASE")).trim();

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, status: "RETRY", code: "LOCK_TIMEOUT", holdId: holdId, error: "Server sedang memproses transaksi lain; silakan coba lagi." };
  }
  try {
    const ss = getSS();
    const priorEvent = findHoldMutationEventById_(ss, eventId);
    if (priorEvent) {
      if (priorEvent.eventType !== "RELEASE_HOLD" || priorEvent.holdId !== holdId) {
        return { success: false, status: "CONFLICT", code: "HOLD_EVENT_ID_REUSE_CONFLICT", holdId: holdId, eventId: eventId, error: "eventId sudah dipakai oleh event HOLD lain." };
      }
      return { success: true, status: "RELEASED", code: "HOLD_RELEASE_IDEMPOTENT", holdId: holdId, eventId: eventId, duplicate: true };
    }
    const states = getLatestHoldMutationStates_(ss);
    const latest = states.byRefId[holdId];
    if (latest && (latest.status === "COMPLETED" || latest.status === "RELEASED" || latest.status === "CANCELLED")) {
      return {
        success: false,
        status: "REJECTED",
        code: "HOLD_ALREADY_TERMINAL",
        holdId: holdId,
        currentStatus: latest.status,
        error: "HOLD sudah berstatus final: " + latest.status
      };
    }
    const targetQty = latest ? latest.qtyTarget : Math.max(0, Number(body.qtyTarget) || 0);
    const realizedQty = Math.max(0, Number(states.realizedByHoldId[holdId] || 0));
    const res = appendHoldMutationEvent_(ss, {
      eventId: eventId,
      refId: holdId,
      holdId: holdId,
      eventType: "RELEASE_HOLD",
      status: "RELEASED",
      direction: latest ? latest.direction : String(body.kode || "").trim().toUpperCase(),
      qtyTarget: targetQty,
      qtyRealized: realizedQty,
      sisaQty: 0,
      note: reason + (operator ? " | op:" + operator : "")
    });
    writeAuditLogSecure("RELEASE_HOLD", "RELEASED", { holdId: holdId, reason: reason, operator: operator, eventId: eventId }, "", holdId);
    return {
      success: true,
      status: "RELEASED",
      code: res.duplicate ? "HOLD_RELEASE_IDEMPOTENT" : "HOLD_RELEASED",
      holdId: holdId,
      eventId: res.eventId,
      duplicate: res.duplicate === true
    };
  } finally {
    if (typeof lock.hasLock === "function" ? lock.hasLock() : true) lock.releaseLock();
  }
}

function cancelHold_(body) {
  body = body || {};
  const holdId = String(body.holdId || body.holdTransactionId || "").trim();
  if (!holdId) return { success: false, status: "REJECTED", code: "MISSING_HOLD_ID", error: "holdId wajib diisi." };
  const reason = String(body.reason || body.alasan || body.keterangan || "Pembatalan HOLD oleh operator").trim();
  const operator = String(body.operator || body.user || "").trim();
  const eventId = String(body.eventId || body.requestId || (holdId + ":CANCEL")).trim();

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, status: "RETRY", code: "LOCK_TIMEOUT", holdId: holdId, error: "Server sedang memproses transaksi lain; silakan coba lagi." };
  }
  try {
    const ss = getSS();
    const priorEvent = findHoldMutationEventById_(ss, eventId);
    if (priorEvent) {
      if (priorEvent.eventType !== "HOLD_CANCEL" || priorEvent.holdId !== holdId) {
        return { success: false, status: "CONFLICT", code: "HOLD_EVENT_ID_REUSE_CONFLICT", holdId: holdId, eventId: eventId, error: "eventId sudah dipakai oleh event HOLD lain." };
      }
      return { success: true, status: "CANCELLED", code: "HOLD_CANCEL_IDEMPOTENT", holdId: holdId, eventId: eventId, duplicate: true };
    }
    const states = getLatestHoldMutationStates_(ss);
    const latest = states.byRefId[holdId];
    if (latest && (latest.status === "COMPLETED" || latest.status === "RELEASED" || latest.status === "CANCELLED")) {
      return {
        success: false,
        status: "REJECTED",
        code: "HOLD_ALREADY_TERMINAL",
        holdId: holdId,
        currentStatus: latest.status,
        error: "HOLD sudah berstatus final: " + latest.status
      };
    }
    const targetQty = latest ? latest.qtyTarget : Math.max(0, Number(body.qtyTarget) || 0);
    const realizedQty = Math.max(0, Number(states.realizedByHoldId[holdId] || 0));
    const res = appendHoldMutationEvent_(ss, {
      eventId: eventId,
      refId: holdId,
      holdId: holdId,
      eventType: "HOLD_CANCEL",
      status: "CANCELLED",
      direction: latest ? latest.direction : String(body.kode || "").trim().toUpperCase(),
      qtyTarget: targetQty,
      qtyRealized: realizedQty,
      sisaQty: 0,
      note: reason + (operator ? " | op:" + operator : "")
    });
    writeAuditLogSecure("HOLD_CANCEL", "CANCELLED", { holdId: holdId, reason: reason, operator: operator, eventId: eventId }, "", holdId);
    return {
      success: true,
      status: "CANCELLED",
      code: res.duplicate ? "HOLD_CANCEL_IDEMPOTENT" : "HOLD_CANCELLED",
      holdId: holdId,
      eventId: res.eventId,
      duplicate: res.duplicate === true
    };
  } finally {
    if (typeof lock.hasLock === "function" ? lock.hasLock() : true) lock.releaseLock();
  }
}

// ===== APPEND-ONLY HOLD SAFETY PATCH (2026-12-23) =====

/**
 * APPEND-ONLY SAFETY OVERRIDE — HOLD stage tanpa menulis ke Barang keluar.
 * Assignment ini mengganti referensi fungsi yang sudah ada tanpa deklarasi global ganda.
 * Qty target selalu qty asli permintaan/PDF; stok kurang hanya dicatat di antrean HOLD.
 */
stageHoldFromPreflight_ = function stageHoldFromPreflightAppendOnly(body) {
  body = body || {};
  const kode = String(body.kode || body.kodeBarang || "").trim().toUpperCase();
  const entitas = resolveMutationEntityFromCode_(kode) || String(body.entitas || "").trim().toUpperCase();
  const qty = Number(body.qty);
  const tanggal = String(body.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT));
  const clientItemId = String(body.clientItemId || body.idempotencyKey || body.requestId || "").trim();
  if (!kode || !["CV", "PT"].includes(entitas) || !isFinite(qty) || qty <= 0 ||
      !/^[A-Za-z0-9._:-]{8,64}$/.test(clientItemId)) {
    return { success:false, status:"REJECTED", code:"INVALID_HOLD_STAGE_PAYLOAD", writeOccurred:false,
      error:"Kode, entitas, qty asli, dan clientItemId wajib valid." };
  }

  const transactionId = "HOLD-" + clientItemId;
  const eventId = transactionId + ":HOLD_OPEN";
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    try { sendErrorEmailWithCooldown("stageHoldFromPreflight_", new Error("LOCK_TIMEOUT"), { transactionId:transactionId, sheet:HOLD_MUTASI_SHEET_NAME, kodeBarang:kode, qty:qty }); } catch (_notifyLock) {}
    return { success:false, status:"RETRY", code:"LOCK_TIMEOUT", transactionId:transactionId,
      writeOccurred:"unknown", error:"Lock backend sibuk; status HOLD harus dibaca ulang sebelum retry." };
  }

  try {
    const ss = getSS();
    const existing = findHoldMutationEventById_(ss, eventId);
    if (existing) {
      if (existing.eventType !== "HOLD" || existing.holdId !== transactionId || existing.status !== "OPEN") {
        return { success:false, status:"CONFLICT", code:"HOLD_STAGE_IDEMPOTENCY_CONFLICT",
          transactionId:transactionId, writeOccurred:false, error:"Event ID sudah dipakai atau HOLD sudah berubah status." };
      }
      const priorStates = getLatestHoldMutationStates_(ss);
      const prior = priorStates.byRefId[transactionId];
      if (prior && prior.eventId === eventId && prior.status === "OPEN" &&
          Math.abs(Number(prior.qtyTarget) - qty) < 0.0000001 &&
          Math.abs(Number(prior.sisaQty) - qty) < 0.0000001) {
        return { success:true, status:"OPEN", code:"HOLD_STAGE_IDEMPOTENT", holdId:transactionId,
          transactionId:transactionId, readBack:{ matched:true, eventId:eventId, qtyTarget:prior.qtyTarget, sisaQty:prior.sisaQty },
          duplicate:true, mainSheetWrite:false };
      }
      return { success:false, status:"UNKNOWN", code:"HOLD_STAGE_READBACK_AMBIGUOUS",
        transactionId:transactionId, writeOccurred:true, error:"Event HOLD ditemukan tetapi data target belum cocok; jangan retry dengan ID baru." };
    }

    const stock = getStockByCode(kode, entitas);
    if (!stock || stock.success !== true) {
      return { success:false, status:"REJECTED", code:"LIVE_STOCK_UNAVAILABLE", transactionId:transactionId,
        writeOccurred:false, error:(stock && stock.error) || "Stok live tidak dapat dibaca; HOLD tidak dibuat." };
    }
    const rawAvailable = Number(stock.stockAkhir);
    if (stock.stockAkhir === null || stock.stockAkhir === undefined ||
        String(stock.stockAkhir).trim() === "" || !isFinite(rawAvailable)) {
      return { success:false, status:"REJECTED", code:"LIVE_STOCK_INVALID", transactionId:transactionId,
        writeOccurred:false, error:"Stock Akhir tidak valid; HOLD tidak dibuat." };
    }
    const available = Math.max(0, rawAvailable);
    if (available >= qty) {
      return { success:false, status:"REJECTED", code:"STOCK_BECAME_AVAILABLE", transactionId:transactionId,
        availableQty:available, requestedQty:qty, writeOccurred:false,
        error:"Stok sudah mencukupi. Jalankan preflight ulang agar item masuk jalur transaksi bersih." };
    }

    const shortage = Math.max(0, qty - available);
    const satuan = String(stock.satuan || stock.unit || "pack").trim() || "pack";
    const noteBase = String(body.keterangan || "HOLD hasil preflight stok kurang").trim();
    const note = noteBase + " | QTY_ASLI=" + qty + " " + satuan +
      " | STOK_SAAT_HOLD=" + available + " " + satuan +
      " | KEKURANGAN=" + shortage + " " + satuan +
      " | TANGGAL_PERMINTAAN=" + tanggal;

    const appended = appendHoldMutationEvent_(ss, {
      eventId:eventId, refId:transactionId, holdId:transactionId,
      eventType:"HOLD", status:"OPEN", direction:entitas + " " + kode,
      qtyTarget:qty, qtyRealized:0, sisaQty:qty, note:note
    });

    const states = getLatestHoldMutationStates_(ss);
    const readBack = states.byRefId[transactionId];
    const eventRead = findHoldMutationEventById_(ss, eventId);
    const matched = !!eventRead && eventRead.eventType === "HOLD" &&
      eventRead.status === "OPEN" && eventRead.holdId === transactionId &&
      !!readBack && readBack.eventId === eventId && readBack.status === "OPEN" &&
      Math.abs(Number(readBack.qtyTarget) - qty) < 0.0000001 &&
      Math.abs(Number(readBack.qtyRealized) || 0) < 0.0000001 &&
      Math.abs(Number(readBack.sisaQty) - qty) < 0.0000001;
    if (!matched) {
      try { sendErrorEmailWithCooldown("stageHoldFromPreflight_", new Error("HOLD_EVENT_READBACK_FAILED"), {
        transactionId:transactionId, sheet:HOLD_MUTASI_SHEET_NAME, kodeBarang:kode, qty:qty, availableQty:available
      }); } catch (_notifyReadback) {}
      return { success:false, status:"UNKNOWN", code:"HOLD_STAGE_EVENT_READBACK_FAILED",
        transactionId:transactionId, holdId:transactionId,
        writeOccurred:appended && appended.appended ? true : "unknown",
        error:"HOLD belum lolos read-back. Tidak ada penulisan ke Barang keluar; periksa antrean HOLD sebelum retry." };
    }

    // System Log is the read-only recommendation source for recent shortage items.
    try {
      writeAuditLogSecure("SHORTAGE_HOLD", "HOLD_CREATED", {
        transactionId:transactionId, entitas:entitas, kode:kode,
        orderQty:qty, availableQty:available, holdQty:qty,
        keterangan:note, source:"HOLD_MUTATION_QUEUE"
      }, "", transactionId);
    } catch (_auditErr) {}

    return { success:true, status:"OPEN", code:"HOLD_STAGED", holdId:transactionId,
      transactionId:transactionId, requestedQty:qty, availableQty:available, shortageQty:shortage,
      readBack:{ matched:true, eventId:eventId, qtyTarget:qty, qtyRealized:0, sisaQty:qty },
      duplicate:!!(appended && appended.duplicate), mainSheetWrite:false };
  } catch (err) {
    try { sendErrorEmailWithCooldown("stageHoldFromPreflight_", err, {
      transactionId:transactionId, sheet:HOLD_MUTASI_SHEET_NAME, kodeBarang:kode, qty:qty
    }); } catch (_notifyErr) {}
    return { success:false, status:"UNKNOWN", code:"HOLD_STAGE_EXCEPTION",
      transactionId:transactionId, holdId:transactionId, writeOccurred:"unknown",
      error:String(err && err.message || err) };
  } finally {
    if (typeof lock.hasLock === "function" ? lock.hasLock() : true) lock.releaseLock();
  }
};

bulkTransaction = function bulkTransactionAppendOnly(body) {
 if (body && (body._syncMode || body.offlineContext || body.operation === "syncTransaction") && body.queueApproved !== true) {
 return { success: false, status: "REJECTED", code: "QUEUE_APPROVAL_REQUIRED", batchId: body.batchId || null, error: "queueApproved=true wajib untuk bulk outbox." };
 }
 var list = (body && (body.transactions || body.items || body.rows)) || [];
 if (!list.length) return { success: false, error: "transactions array kosong" };
 if (list.length > BULK_MAX_ITEMS) {
 return { success: false, status: "REJECTED", code: "CHUNK_TOO_LARGE", maxChunk: BULK_MAX_ITEMS, received: list.length,
 error: "Maksimal " + BULK_MAX_ITEMS + " item per batch; kirim bertahap." };
 }


 var batchId = String(body.batchId || body.transactionId || body.nonce || ("BATCH-" + Utilities.getUuid())).trim();
 var batchCache = CacheService.getScriptCache();
 var cachedBatch = batchCache.get("batchResult_" + batchId);
 if (cachedBatch) {
 try {
 var previous = JSON.parse(cachedBatch);
 if (previous && previous.success === true) {
 previous.replayed = true;
 return previous;
 }
 // Cache kegagalan lama tidak boleh menghentikan retry.
 batchCache.remove("batchResult_" + batchId);
 } catch (e) { batchCache.remove("batchResult_" + batchId); }
 }


 var t0 = Date.now();
 var sheetName = String(body.sheet || (list[0] && list[0].sheet) || "").trim();
 var entitas = String(body.entitas || body.entity || (list[0] && (list[0].entitas || list[0].entity)) || "").trim().toUpperCase();
 if (!(sheetName in SHEET_CONFIG)) {
 return { success: false, status: "REJECTED", code: "SHEET_NOT_ALLOWED", batchId: batchId, error: "Sheet tidak diizinkan: " + sheetName };
 }
 if (["CV", "PT"].indexOf(entitas) < 0) {
 return { success: false, status: "REJECTED", code: "ENTITY_REQUIRED", batchId: batchId, error: "entitas wajib CV atau PT." };
 }


 var config = SHEET_CONFIG[sheetName];
 var ss = getSS();
 var sheet = ss.getSheetByName(sheetName);
 if (!sheet) {
 return { success: false, status: "REJECTED", code: "SHEET_NOT_FOUND", batchId: batchId, error: "Sheet fisik tidak ditemukan: " + sheetName };
 }


 // Preflight — validasi semua dulu tanpa write
 var prepared = [];
 var validationErrors = [];
 var seenKeys = Object.create(null);
 for (var i = 0; i < list.length; i++) {
 var original = list[i] || {};
 var tx = Object.assign({}, original);
 if (!tx.sheet) tx.sheet = sheetName;
 if (!tx.entitas) tx.entitas = entitas;
 if (tx.queueApproved !== true && body.queueApproved === true) tx.queueApproved = true;
 if (!tx.client && body.client) tx.client = body.client;
 tx.transactionId = String(tx.transactionId || (batchId + "-" + String(i + 1).padStart(3, "0")));
 if (!tx.nonce) tx.nonce = tx.transactionId;
 var check = validateTransactionRequest_(tx, { requireDate: !!tx._syncMode || !!body._syncMode, requireEntity: true });
 if (!check.valid) {
 validationErrors.push({ index: i + 1, error: check.error });
 continue;
 }
 var normalizedKode = String(check.kode || tx.kodeBarang || tx.kode || "").trim();
 var duplicateKey = String(tx.transactionId || "").trim();
 if (seenKeys[duplicateKey]) {
 validationErrors.push({ index: i + 1, error: "transactionId ganda dalam batch: " + duplicateKey });
 continue;
 }
 seenKeys[duplicateKey] = true;
 tx.kodeBarang = normalizedKode;
 prepared.push(tx);
 }
 if (validationErrors.length > 0) {
 var rejected = { success: false, status: "PRECHECK_REJECTED", batchId: batchId, total: list.length, validationErrors: validationErrors, results: [] };
 return rejected;
 }


 // Stok harus dibaca SETELAH ScriptLock didapat agar keputusan shortage
 // tidak memakai snapshot yang kedaluwarsa saat transaksi lain sedang menulis.
 var stockMap = {};
 var isKeluar = sheetName === "Barang keluar";
 var lock = LockService.getScriptLock();
 if (!lock.tryLock(30000)) {
 return { success: false, status: "UNKNOWN", code: "LOCK_TIMEOUT", batchId: batchId, writeOccurred: "unknown", error: "Lock backend tidak tersedia; lakukan read-back sebelum retry." };
 }

 // Load stok 1x di dalam critical section, sebelum memproses seluruh item batch.
 try {
 var allStock = getAllStock(entitas);
 if (allStock && allStock.success && allStock.items) {
 allStock.items.forEach(function(it) {
 stockMap[String(it.kode || "").trim()] = {
 stockAkhir: clampStockToZero_(it.stockAkhir),
 nama: it.nama || "",
 satuan: it.satuan || it.unit || "",
 entitas: it.entitas || entitas
 };
 });
 }
 } catch (eStock) {
 console.error("bulkTransaction stock load: " + eStock.message);
 }

 var results = [];
 var successCount = 0;
 var failCount = 0;
 var writeTouched = false;
 var rowsToWrite = [];
 var ledgerIdx = buildLedgerIndex_();
 var recs = Object.create(null);


 try {
 for (var p = 0; p < prepared.length; p++) {
 var item = prepared[p];
 var prior = ledgerIdx.byTx[String(item.transactionId || "").trim()] || ledgerIdx.byNonce[String(item.nonce || "").trim()] || null;
 // Reconcile every prior identity, including APPLIED. Never infer success or retry
 // from the ledger status alone: the exact reserved spreadsheet row is authoritative.
 if (prior) {
   var priorReadBack = null;
   var priorIdentityMatches = identityPayloadMatches_(prior, {
     sheet: sheetName,
     entitas: entitas,
     kodeBarang: item.kodeBarang,
     qty: Number(item.qty) || 0,
     tanggal: normalizeTransactionDateKey_(item.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT))
   });
   if (!priorIdentityMatches) {
     results.push({
       success: false, status: "CONFLICT", code: "IDENTITY_REUSE_CONFLICT",
       batchId: batchId, batchIndex: p + 1,
       transactionId: item.transactionId, nonce: item.nonce,
       requestId: item.requestId || "", clientItemId: item.clientItemId || item.requestId || "",
       retryable: false,
       error: "transactionId/nonce sudah terikat pada payload berbeda. Item ditahan agar tidak menulis transaksi lain."
     });
     failCount++;
     continue;
   }
   try {
     priorReadBack = readBackByRecord_(prior);
   } catch (reconcileErr) {
     console.error("bulkTransaction reconciliation gagal: " + reconcileErr.message);
   }
   if (priorReadBack && priorReadBack.matched) {
     recs[item.transactionId] = updateIdempotencyRecord_(prior, { status: "APPLIED", dataRow: priorReadBack.row, writeOccurred: true, errorCode: "" }) || prior;
     results.push({ success: true, status: "APPLIED", code: "READBACK_CONFIRMED", batchId: batchId, batchIndex: p + 1, transactionId: item.transactionId, nonce: item.nonce, requestId: item.requestId || "", clientItemId: item.clientItemId || item.requestId || "", sheet: sheetName, row: priorReadBack.row, kode: item.kodeBarang, qty: prior.qty != null ? prior.qty : item.qty, replayed: true, writeOccurred: true });
     successCount++;
     continue;
   }
   var safeEmptyReservation = priorReadBack && priorReadBack.rowEmpty === true
     && prior.status !== "APPLIED"
     && String(prior.writeOccurred || "").toLowerCase() !== "true";
   if (!safeEmptyReservation) {
     results.push({
       success: false, status: "UNKNOWN", code: "READBACK_AMBIGUOUS",
       batchId: batchId, batchIndex: p + 1,
       transactionId: item.transactionId, nonce: item.nonce,
       requestId: item.requestId || "", clientItemId: item.clientItemId || item.requestId || "",
       writeOccurred: prior.writeOccurred, retryable: false,
       error: "Baris reservasi tidak terbukti kosong atau payload tidak cocok. Item ditahan agar tidak membuat duplikasi."
     });
     failCount++;
     continue;
   }
 }


 var numericQty = Number(item.qty) || 0;
 var formattedDate = item.tanggal || Utilities.formatDate(new Date(), TIMEZONE, DATE_FORMAT);
 var finalDateCheck = validateTransactionDate(formattedDate);
 if (!finalDateCheck.valid) {
 results.push({ success: false, status: "REJECTED", code: "INVALID_DATE", batchId: batchId, batchIndex: p + 1, error: finalDateCheck.error, kode: item.kodeBarang });
 failCount++;
 break;
 }


 var finalQty = numericQty;
 var keterangan = String(item.keterangan || "").trim();
 var shortageMode = false;
 var availableQty = null;


 if (isKeluar && numericQty > 0) {
 var st = stockMap[item.kodeBarang];
 var sisa = st ? Math.max(0, Number(st.stockAkhir) || 0) : 0;
 availableQty = sisa;
 var kekurangan = Math.max(0, numericQty - sisa);
 if (kekurangan > 0) {
 // Fail closed on a stock race: never reserve or write a zero-quantity row
 // to "Barang keluar". The next Sync preflight will stage this item in HOLD.
 failCount++;
 results.push({
   success: false, status: "REJECTED", code: "STOCK_SHORTAGE_REQUIRES_HOLD_STAGE",
   batchId: batchId, batchIndex: p + 1,
   transactionId: item.transactionId, nonce: item.nonce,
   requestId: item.requestId || "",
   clientItemId: item.clientItemId || item.requestId || "",
   kode: item.kodeBarang, requestedQty: numericQty,
   availableQty: sisa, shortageQty: kekurangan,
   writeOccurred: false, retryable: true,
   error: "Stok berubah setelah preflight. Tidak ada baris Barang keluar yang ditulis; ulangi Sync agar item masuk antrean HOLD."
 });
 try {
   sendErrorEmailWithCooldown("bulkTransaction_stock_race", new Error("STOCK_SHORTAGE_REQUIRES_HOLD_STAGE"), {
     transactionId:item.transactionId, sheet:sheetName, kodeBarang:item.kodeBarang,
     qty:numericQty, tanggal:formattedDate, availableQty:sisa, shortageQty:kekurangan
   });
 } catch (_notifyStockRace) {}
 continue;
 }
 if (st) st.stockAkhir = Math.max(0, sisa - finalQty);
 }


 keterangan = appendIdentityMarker_(keterangan, item.transactionId, item.nonce);


 try {
 if (prior) {
 recs[item.transactionId] = updateIdempotencyRecord_(prior, { status: "IN_PROGRESS", requestId: item.requestId || batchId, writeOccurred: false });
 } else {
 recs[item.transactionId] = appendIdempotencyRecord_({
 transactionId: item.transactionId, nonce: item.nonce,
 requestId: item.requestId || batchId, deviceId: (item.client && item.client.deviceId) || "",
 operation: "bulkTransaction", sheet: sheetName, entitas: entitas,
 kodeBarang: item.kodeBarang, qty: numericQty, tanggal: normalizeTransactionDateKey_(formattedDate),
 status: "IN_PROGRESS", writeOccurred: false, details: "Batch claim " + batchId,
 nama: (stockMap[item.kodeBarang] && stockMap[item.kodeBarang].nama) || "",
 satuan: (stockMap[item.kodeBarang] && (stockMap[item.kodeBarang].satuan || stockMap[item.kodeBarang].unit)) || "",
 keterangan: keterangan
 });
 }
 } catch (ledErr) { console.error("ledger claim: " + ledErr.message); }


 rowsToWrite.push({
 index: p, date: formattedDate, kode: item.kodeBarang,
 qty: finalQty, originalQty: numericQty, ket: keterangan,
 txId: item.transactionId, nonce: item.nonce,
 requestId: item.requestId || item.clientItemId || "",
 clientItemId: item.clientItemId || item.requestId || "",
 shortage: shortageMode, availableQty: availableQty
 });
 }


 if (rowsToWrite.length === 0 && failCount === 0) {
 var replayResp = {
 success: true, status: "COMMITTED", batchId: batchId,
 total: prepared.length, successCount: successCount, failCount: 0,
 results: results, replayed: true, chunk: { size: prepared.length, max: BULK_MAX_ITEMS }, execMs: Date.now() - t0
 };
 batchCache.put("batchResult_" + batchId, JSON.stringify(replayResp), DUP_CACHE_TTL_SEC);
 return replayResp;
 }


 if (rowsToWrite.length > 0) {
 var startRow = -1;
 var rangeReady = false;
 var rangeAttempts = 0;
 while (rangeAttempts < 4 && !rangeReady) {
 rangeAttempts++;
 startRow = findSafeEmptyRowAdaptively(sheet, config);
 var needEnd = startRow + rowsToWrite.length - 1;
 if (sheet.getMaxRows() < needEnd) {
 try { sheet.insertRowsAfter(sheet.getMaxRows(), needEnd - sheet.getMaxRows() + 10); } catch (insErr) {}
 }
 var rangeCheck = verifyContiguousRangeEmpty_(sheet, startRow, rowsToWrite.length);
 if (rangeCheck.empty) {
 rangeReady = true;
 } else {
 var nextProbeStart = rangeCheck.occupiedRow + 1;
 if (sheet.getMaxRows() < nextProbeStart + rowsToWrite.length) {
 try { sheet.insertRowsAfter(sheet.getMaxRows(), rowsToWrite.length + 10); } catch (insErr2) {}
 }
 var shiftedCheck = verifyContiguousRangeEmpty_(sheet, nextProbeStart, rowsToWrite.length);
 if (shiftedCheck.empty) {
 startRow = nextProbeStart;
 rangeReady = true;
 }
 }
 }
 if (!rangeReady) {
 throw new Error("CONTIGUOUS_EMPTY_RANGE_NOT_FOUND: Gagal menemukan " + rowsToWrite.length + " baris kosong berurutan di " + sheetName);
 }


 // Reserve exact destination rows in the ledger BEFORE any transaction-sheet write.
 // A retry can then reconcile an uncertain write without searching user Keterangan.
 for (var reserveIndex = 0; reserveIndex < rowsToWrite.length; reserveIndex++) {
 var reserveItem = rowsToWrite[reserveIndex];
 var reserveRecord = recs[reserveItem.txId];
 if (!reserveRecord) {
 throw new Error("IDEMPOTENCY_CLAIM_MISSING: " + reserveItem.txId);
 }
 var reservedRecord = updateIdempotencyRecord_(reserveRecord, { dataRow: startRow + reserveIndex, status: "IN_PROGRESS", writeOccurred: false });
 recs[reserveItem.txId] = reservedRecord;
 if (!reservedRecord || Number(reservedRecord.dataRow) !== (startRow + reserveIndex)) {
 throw new Error("IDEMPOTENCY_ROW_RESERVATION_FAILED: " + reserveItem.txId);
 }
 }


 var bcValues = [];
 var fgValues = [];
 for (var r = 0; r < rowsToWrite.length; r++) {
 bcValues.push([rowsToWrite[r].date, rowsToWrite[r].kode]);
 fgValues.push([rowsToWrite[r].qty, rowsToWrite[r].ket]);
 }


 // Mark the write as ambiguous before the first remote setValues call.
 // The reserved row range lets getTransactionStatus distinguish empty from partial commits.
 writeTouched = true;
 sheet.getRange(startRow, 2, rowsToWrite.length, 2).setValues(bcValues);
 sheet.getRange(startRow, 6, rowsToWrite.length, 2).setValues(fgValues);
 SpreadsheetApp.flush();

 // Batch read-back: 2 RPC calls total (instead of 2*N)
 var vBCAll = sheet.getRange(startRow, 2, rowsToWrite.length, 2).getValues();
 var vFGAll = sheet.getRange(startRow, 6, rowsToWrite.length, 2).getValues();
 var bulkPairedData = null;
 if (isKeluar) {
 try { bulkPairedData = readPairedCodesFromCombinedSheet_(ss); } catch (pairErr) { bulkPairedData = null; }
 }

 for (var v = 0; v < rowsToWrite.length; v++) {
 var rowNum = startRow + v;
 var rw = rowsToWrite[v];
 var vBC = vBCAll[v] || [];
 var vFG = vFGAll[v] || [];
 var ok = (normalizeTransactionDateKey_(vBC[0]) === normalizeTransactionDateKey_(rw.date) || String(vBC[0]) === String(rw.date))
 && String(vBC[1] || "").trim() === rw.kode
 && Number(vFG[0]) === Number(rw.qty);


 if (ok) {
 successCount++;
 try {
 var rec = recs[rw.txId];
 if (rec) recs[rw.txId] = updateIdempotencyRecord_(rec, { status: "APPLIED", dataRow: rowNum, writeOccurred: true, errorCode: "" }) || rec;
 } catch (uErr) {}
 results.push(attachHoldRoutingFields_({
 success: true, status: "APPLIED", code: "TRANSACTION_APPLIED",
 batchId: batchId, batchIndex: rw.index + 1,
 transactionId: rw.txId, nonce: rw.nonce,
 requestId: rw.requestId || "",
 clientItemId: rw.clientItemId || rw.requestId || "",
 sheet: sheetName, row: rowNum, kode: rw.kode,
 qty: rw.qty, originalQty: rw.originalQty,
 shortage: rw.shortage, writeOccurred: true
 }, rw.ket, { ss: ss, entitas: entitas, kode: rw.kode, qty: rw.originalQty, availableQty: rw.availableQty, pairedData: bulkPairedData, stockByCode: stockMap }));
 if (rw.shortage) {
 try {
 writeAuditLogSecure("SHORTAGE_HOLD", "HOLD_CREATED", {
 batchId: batchId, transactionId: rw.txId, entitas: entitas, kode: rw.kode,
 orderQty: rw.originalQty, availableQty: rw.availableQty, holdQty: 0
 }, "", rw.txId);
 } catch (aErr) {}
 }
 } else {
 failCount++;
 try {
 var rec2 = recs[rw.txId];
 if (rec2) recs[rw.txId] = updateIdempotencyRecord_(rec2, { status: "UNKNOWN", dataRow: rowNum, writeOccurred: "unknown", errorCode: "VERIFY_FAILED" }) || rec2;
 } catch (u2) {}
 results.push({
 success: false, status: "UNKNOWN", code: "VERIFY_FAILED",
 batchId: batchId, batchIndex: rw.index + 1,
 transactionId: rw.txId, nonce: rw.nonce,
 requestId: rw.requestId || "",
 clientItemId: rw.clientItemId || rw.requestId || "",
 kode: rw.kode,
 writeOccurred: "unknown", error: "Verifikasi integritas gagal di baris " + rowNum
 });
 break;
 }
 }
 }


 } catch (outerErr) {
 failCount++;
 try { sendErrorEmailWithCooldown("bulkTransaction", outerErr, { batchId: batchId, sheet: sheetName, count: prepared.length }); } catch (n) {}
 results.push({ success: false, status: writeTouched ? "UNKNOWN" : "FAILED", code: writeTouched ? "PARTIAL_WRITE_READBACK_REQUIRED" : "WRITE_FAILED", batchId: batchId, error: String(outerErr.message || outerErr) });
 } finally {
 if (lock.hasLock()) lock.releaseLock();
 }

 // Jalankan post-write sync 1x per chunk SETELAH lock dilepas agar waktu tunggu lock minimal
 if (successCount > 0) {
 try { updateLastUpdateTimestamp(); } catch (tsErr) { console.error("updateLastUpdateTimestamp gagal: " + tsErr.message); }
 try { clearMasterCache(); } catch (mcErr) { console.error("clearMasterCache gagal: " + mcErr.message); }
 try { syncDivisionStockLightweight_(); } catch (divErr) { console.error("syncDivisionStockLightweight_ gagal: " + divErr.message); }
 }


 var response = {
 success: failCount === 0 && successCount === prepared.length,
 status: failCount === 0 ? "COMMITTED" : (writeTouched ? "PARTIAL_FAILURE_REVIEW_REQUIRED" : "FAILED"),
 batchId: batchId,
 total: prepared.length,
 chunk: { size: prepared.length, max: BULK_MAX_ITEMS },
 successCount: successCount,
 failCount: failCount,
 failedIndex: failCount ? (results.length ? results[results.length - 1].batchIndex : null) : null,
 resumable: failCount > 0,
 retryPolicy: failCount > 0 ? "READBACK_FIRST_FOR_UNKNOWN; RESUME_UNSENT_ITEMS_ONLY" : "NONE",
 results: results,
 execMs: Date.now() - t0,
 writeOccurred: writeTouched
 };
 if (response.success) { try { batchCache.put("batchResult_" + batchId, JSON.stringify(response), DUP_CACHE_TTL_SEC); } catch (cErr) {} }
 try {
 writeAuditLogSecure("BULK_TRANSACTION", response.success ? "SUCCESS" : "PARTIAL_FAILURE", {
 batchId: batchId, total: prepared.length, successCount: successCount, failCount: failCount, execMs: response.execMs
 }, response.success ? "" : "Jangan ulangi batch sebelum review.", batchId);
 } catch (logErr) {}
 return response;
};


/* ===== GUDANGAI-69 APPEND-ONLY READ / SKU CANONICAL PATCH =====
 * Only verified read-only capabilities are exposed through Worker.
 * WK-0013 is retired for new input; Mie Asmara Baru is an alias of WK-0019.
 * Existing spreadsheet rows and historical balances are intentionally untouched.
 */
if (typeof GUDANGAI69_READ_SKU_PATCH_APPLIED === "undefined") {
  var GUDANGAI69_READ_SKU_PATCH_APPLIED = true;

  var G69_isMieAsmaraBaruAlias_ = function(value) {
    return String(value || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/\([^)]*\)/g, " ")
      .replace(/\b(?:kg|gram|grams|gr|pack|pcs|pc|box|unit)\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() === "mie asmara baru";
  };

  SPECIAL_NAME_MAP["mie asmara baru"] = "WK-0019";

  var G69_originalResolveKodeFromNama_ = resolveKodeFromNama;
  resolveKodeFromNama = function resolveKodeFromNamaCanonicalAsmara_(namaInput, entitas) {
    if (String(entitas || "").trim().toUpperCase() === "PT" && G69_isMieAsmaraBaruAlias_(namaInput)) {
      var canonical = getStockByCode("WK-0019", "PT");
      if (!canonical || canonical.success !== true) {
        return { success:false, code:"CANONICAL_SKU_UNAVAILABLE", error:"SKU kanonis WK-0019 (Bumbu Mie Asmara) belum dapat dibaca dari stok live." };
      }
      return { success:true, kode:"WK-0019", nama:canonical.nama || "Bumbu Mie Asmara",
        confidence:"100%", flags:["SPECIAL_MAP","CANONICAL_ALIAS"], aliasOf:"Mie Asmara Baru" };
    }
    return G69_originalResolveKodeFromNama_(namaInput, entitas);
  };

  var G69_originalValidateImportedItems_ = validateImportedItems_;
  validateImportedItems_ = function validateImportedItemsCanonicalAsmara_(body) {
    body = body || {};
    var rawItems = body.items || body.rows || body.data || [];
    var entityFallback = String(body.entitas || body.entity || "").trim().toUpperCase();
    var mappedItems = Array.isArray(rawItems) ? rawItems.map(function(item) {
      item = item || {};
      var itemEntity = String(item.entitas || item.entity || entityFallback).trim().toUpperCase();
      var itemCode = String(item.kode || item.kodeBarang || "").trim().toUpperCase();
      var itemName = String(item.nama || item.name || item.nameFromPdf || "").trim();
      var canMapPT = !itemEntity || itemEntity === "PT" || itemEntity === "ALL" || itemEntity === "MIXED";
      var retiredCode = itemCode === "WK-0013" && canMapPT;
      var retiredName = canMapPT && G69_isMieAsmaraBaruAlias_(itemName);
      if (!retiredCode && !retiredName) return item;
      return Object.assign({}, item, { kode:"WK-0019", kodeBarang:"WK-0019", entitas:"PT", entity:"PT" });
    }) : rawItems;
    return G69_originalValidateImportedItems_(Object.assign({}, body, { items:mappedItems }));
  };

  var G69_originalValidateTransactionRequest_ = validateTransactionRequest_;
  validateTransactionRequest_ = function validateTransactionRequestRetiredSkuGuard_(tx, options) {
    var code = String(tx && tx.kodeBarang || "").replace(/\s+/g, "").toUpperCase();
    if (code === "WK-0013") {
      return { valid:false, status:"REJECTED", code:"RETIRED_SKU_CODE",
        error:"WK-0013 (Mie Asmara Baru) sudah digabung ke WK-0019 (Bumbu Mie Asmara). Gunakan kode WK-0019.",
        canonicalCode:"WK-0019", writeOccurred:false };
    }
    return G69_originalValidateTransactionRequest_(tx, options);
  };

  var G69_originalSearchByName_ = searchByName;
  searchByName = function searchByNameCanonicalAsmara_(query) {
    var rawQuery = String(query || "").trim();
    var normalizedQuery = rawQuery.replace(/\s+/g, "").toUpperCase();
    if (normalizedQuery === "WK-0013") {
      return { success:false, code:"RETIRED_SKU_ALIAS", canonicalCode:"WK-0019",
        error:"WK-0013 sudah tidak digunakan untuk input. Mie Asmara Baru dipetakan ke Bumbu Mie Asmara (WK-0019)." };
    }
    if (G69_isMieAsmaraBaruAlias_(rawQuery)) {
      var canonical = getStockByCode("WK-0019", "PT");
      if (!canonical || canonical.success !== true) return { success:false, code:"CANONICAL_SKU_UNAVAILABLE",
        error:"SKU kanonis WK-0019 belum dapat dibaca dari stok live." };
      return { success:true, count:1, items:[canonical], aliasOf:"Mie Asmara Baru" };
    }
    var result = G69_originalSearchByName_(rawQuery);
    if (!result || result.success !== true || !Array.isArray(result.items)) return result;
    var filtered = result.items.filter(function(item) {
      return String(item && item.kode || "").trim().toUpperCase() !== "WK-0013";
    });
    return Object.assign({}, result, { items:filtered, count:filtered.length });
  };

  var G69_originalGetAgentKnowledge_ = getAgentKnowledge_;
  getAgentKnowledge_ = function getAgentKnowledgeCanonicalMode_(params) {
    params = params || {};
    var requestedMode = String(params.mode || "manifest").trim().toLowerCase();
    var canonicalMode = requestedMode === "mutation" ? "mutasi" : requestedMode;
    var result = G69_originalGetAgentKnowledge_(params);
    if (!result || result.success !== true) return result;
    return Object.assign({}, result, { mode:canonicalMode, readOnly:true });
  };
}
/* ===== END GUDANGAI-69 APPEND-ONLY READ / SKU CANONICAL PATCH ===== */

