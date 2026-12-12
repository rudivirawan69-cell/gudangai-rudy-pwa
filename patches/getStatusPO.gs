/**
 * Status PO arrival matching patch — keep in sync with Code.gs.
 * Counts matching item names in the active PO week, permits blank Keterangan,
 * excludes the three specified internal transfers (and RETUR), and allocates
 * CV/PT quantities separately. Ambiguous entity rows still count toward total.
 */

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

function allocatePOArrivalUnassignedQty_(item, quantity) {
  const current = Math.max(0, Number(item.arrivalUnassigned) || 0);
  const total = Math.max(0, Number(item.totalPO) || 0);
  const assigned = Math.max(0, Number(item.arrivalCV) || 0) + Math.max(0, Number(item.arrivalPT) || 0);
  const room = Math.max(0, total - assigned - current);
  const applied = Math.min(room, Math.max(0, Number(quantity) || 0));
  item.arrivalUnassigned = current + applied;
  return Math.max(0, Number(quantity || 0) - applied);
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
  const rows = last >= PO_DATA_START_ROW
    ? po.getRange(PO_DATA_START_ROW, PO_DATA_START_COL, last - PO_DATA_START_ROW + 1, PO_DATA_NUM_COLS).getDisplayValues()
    : [];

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
    const cvCandidates = allStockForPO_.filter(function(stockItem) {
      return stockItem.entitas === "CV" && normalizePONameKey_(stockItem.nama) === key;
    });
    const ptCandidates = allStockForPO_.filter(function(stockItem) {
      return stockItem.entitas === "PT" && normalizePONameKey_(stockItem.nama) === key;
    });
    const tglKedatanganDate = parseTransactionDate_(r[7]);
    const item = {
      no: no, itemNo: no, nama: nama, totalPO: total, qtyPO: total,
      poCV: poCV, poPT: poPT,
      kodeCV: cvCandidates.length === 1 ? cvCandidates[0].kode : null,
      kodePT: ptCandidates.length === 1 ? ptCandidates[0].kode : null,
      tglKedatangan: tglKedatanganDate
        ? Utilities.formatDate(tglKedatanganDate, TIMEZONE, "yyyy-MM-dd") : null,
      arrivalCV: 0, arrivalPT: 0, arrivalUnassigned: 0
    };
    items.push(item);
    if (!itemsByName[key]) itemsByName[key] = [];
    itemsByName[key].push(item);
  });

  // Pembacaan Barang masuk berdasarkan nama item dan periode PO aktif.
  // Keterangan hanya menjadi pengecualian untuk perpindahan internal yang ditentukan.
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
        remaining = entity
          ? allocatePOArrivalQty_(candidates[i], entity, remaining)
          : allocatePOArrivalUnassignedQty_(candidates[i], remaining);
      }
    });
  }

  let totalAktif = 0, totalKonfirmasi = 0, itemMenunggu = 0, itemSebagian = 0, itemSelesai = 0;
  let totalKonfirmasiQty = 0, totalPOQty = 0;
  items.forEach(function(item) {
    const datangCV = Math.min(item.poCV, item.arrivalCV);
    const datangPT = Math.min(item.poPT, item.arrivalPT);
    const datangTidakTerpetakan = Math.min(
      Math.max(0, item.totalPO - datangCV - datangPT), Math.max(0, item.arrivalUnassigned)
    );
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
  const previousWeek = previousSnapshot && previousSnapshot.weekKey && previousSnapshot.weekKey !== info.weekKey
    ? previousSnapshot : null;
  return {
    success: true, status: "OK", timestamp: new Date().toISOString(), noPO: noPO,
    tanggalPO: info.tanggal ? Utilities.formatDate(info.tanggal, TIMEZONE, DATE_FORMAT) : (info.tanggalText || null),
    weekKey: info.weekKey, periodStart: info.periodStart, periodEnd: info.periodEnd,
    periodStatus: periodStatus, isActivePeriod: periodStatus === "AKTIF",
    previousWeek: previousWeek,
    summary: {
      totalAktif: totalAktif, totalKonfirmasi: totalKonfirmasi, itemMenunggu: itemMenunggu,
      itemSebagian: itemSebagian, itemSelesai: itemSelesai, totalItem: items.length,
      totalPOQty: totalPOQty, totalKonfirmasiQty: totalKonfirmasiQty,
      totalSisaQty: Math.max(0, totalPOQty - totalKonfirmasiQty)
    },
    items: items
  };
}
