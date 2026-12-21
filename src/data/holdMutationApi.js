/**
 * API client terpadu untuk halaman Mutasi PWA <-> Code.gs 6.8.8+LOCKED-CHUNK50.
 *
 * Fitur utama:
 * - Chunking deterministik (HOLD_CHUNK_SIZE = 50, BULK_MAX_ITEMS = 50)
 * - Auto-Split keranjang pra-kirim: "Siap Kirim" vs "Perlu Tinjau / Stok Kurang"
 * - Tanpa surplus / tanpa AI agent (qty bebas operator selama qtyKeluar === qtyMasuk > 0)
 * - Idempotensi wajib via eventId / pairId + penanganan LOCK_TIMEOUT & NEEDS_RECONCILIATION
 *
 * Gateway default: POST /api/front (Worker -> Apps Script Gudang Depan). Worker menyuntikkan secret server-side.
 */

export const HOLD_CHUNK_SIZE = 50;
export const BULK_MAX_ITEMS = 50;
export const RECOMMENDED_PEAK_CHUNK = 25;

function normalizeError(payload, fallbackMessage) {
  return (payload && (payload.error || payload.message)) || fallbackMessage;
}

/** Memecah daftar item menjadi array chunk berukuran maksimal chunkSize (default 50). */
export function splitIntoChunks(items, chunkSize = BULK_MAX_ITEMS) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.min(BULK_MAX_ITEMS, Math.max(1, Math.floor(Number(chunkSize) || BULK_MAX_ITEMS)));
  const chunks = [];
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size));
  }
  return chunks;
}

/**
 * Memilah keranjang transaksi pra-kirim (sebelum klik kirim) agar bulkTransaction bersih & cepat:
 * - readyItems: tidak terhalang kekurangan stok -> siap dikirim langsung per chunk
 * - reviewItems: stok kurang / kode tidak ditemukan -> ditampilkan ringkas beserta sisa stok
 */
export function splitCartForBulkValidation(cartItems, stockByCode = {}, chunkSize = BULK_MAX_ITEMS) {
  const readyItems = [];
  const reviewItems = [];

  (Array.isArray(cartItems) ? cartItems : []).forEach((item) => {
    const code = String(item.kodeBarang || item.kode || '').trim().toUpperCase();
    const qty = Number(item.qty) || 0;
    const stockRow = stockByCode[code] || null;
    const sisaStok = stockRow ? Number(stockRow.stockAkhir ?? stockRow.sisaStok ?? 0) : null;
    const isOutbound = String(item.sheet || item.jenis || '').toLowerCase().includes('keluar');

    if (!code || qty <= 0) {
      reviewItems.push({ ...item, sisaStok, reason: 'Kode barang atau qty tidak valid.' });
      return;
    }

    if (isOutbound && sisaStok === null) {
      reviewItems.push({ ...item, sisaStok: null, reason: 'Kode belum ditemukan di stok live.' });
      return;
    }

    if (isOutbound && qty > sisaStok) {
      reviewItems.push({
        ...item,
        sisaStok,
        kekuranganQty: qty - Math.max(0, sisaStok),
        reason: `Sisa stok ${sisaStok}, butuh ${qty} (kurang ${qty - Math.max(0, sisaStok)}).`,
      });
      return;
    }

    readyItems.push({ ...item, sisaStok });
  });

  return {
    readyItems,
    reviewItems,
    readyChunks: splitIntoChunks(readyItems, chunkSize),
    summary: {
      total: readyItems.length + reviewItems.length,
      readyCount: readyItems.length,
      reviewCount: reviewItems.length,
      chunkCount: Math.ceil(readyItems.length / Math.min(BULK_MAX_ITEMS, Math.max(1, chunkSize))),
    },
  };
}

/**
 * @param {object} options
 * @param {string} [options.endpointUrl='/api/back'] - Gateway Worker (bukan URL Apps Script langsung)
 * @param {() => Promise<Record<string,string>>|Record<string,string>} [options.getAuthHeaders]
 * @param {string} [options.defaultOperator]
 */
export function createHoldMutationApi({
  endpointUrl = '/api/front',
  getAuthHeaders,
  defaultOperator = '',
} = {}) {
  if (!endpointUrl) {
    throw new Error('endpointUrl wajib diisi untuk createHoldMutationApi');
  }

  async function postAction(action, body = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(typeof getAuthHeaders === 'function' ? await getAuthHeaders() : {}),
    };

    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, ...body }),
      cache: 'no-store',
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      const err = new Error(normalizeError(data, `Permintaan ${action} gagal (HTTP ${res.status})`));
      err.code = data.code || `HTTP_${res.status}`;
      err.status = data.status || 'ERROR';
      err.retryable = data.code === 'LOCK_TIMEOUT' || res.status >= 500;
      err.payload = data;
      throw err;
    }
    return data;
  }

  return {
    /** Cek versi & build backend (wajib version === "6.6.6+HOLD-SIMPLE+AGENT-KNOWLEDGE"). */
    getStatus() {
      return postAction('status', {});
    },

    /** Jalankan 1x setelah deploy Code.gs 6.8.8 untuk membuat/memastikan tab RIWAYAT HOLD & MUTASI. */
    setupSheet() {
      return postAction('setupHoldMutationHistorySheet', {});
    },

    /** Antrean aktif terpotong per chunk (maksimal 50 item per panggilan). */
    getActiveQueue({ chunk = 1, chunkSize = HOLD_CHUNK_SIZE } = {}) {
      const safeSize = Math.min(HOLD_CHUNK_SIZE, Math.max(1, Math.floor(Number(chunkSize) || HOLD_CHUNK_SIZE)));
      const safeIndex = Math.max(1, Math.floor(Number(chunk) || 1));
      return postAction('getActiveHoldMutationQueue', { chunk: safeIndex, chunkSize: safeSize });
    },

    /** Log append-only terpaginasi dari tab RIWAYAT HOLD & MUTASI. */
    getHistory({ eventType = '', status = '', refId = '', holdId = '', page = 1, pageSize = HOLD_CHUNK_SIZE } = {}) {
      return postAction('getHoldMutationHistory', {
        eventType,
        status,
        refId,
        holdId,
        page: Math.max(1, Math.floor(Number(page) || 1)),
        pageSize: Math.min(200, Math.max(1, Math.floor(Number(pageSize) || HOLD_CHUNK_SIZE))),
      });
    },

    /** Rekomendasi mutasi CV <-> PT + antrean HOLD (tanpa surplus, bebas qty operator). */
    getRecommendations({ holdDays = 14 } = {}) {
      return postAction('getMutationRecommendations', { holdDays });
    },

    /**
     * Eksekusi batch bulkTransaction per chunk (maksimal 50 item/batch).
     */
    async submitBulkChunked({ transactions, chunkSize = BULK_MAX_ITEMS, tanggal, batchPrefix = 'BATCH' }) {
      const list = Array.isArray(transactions) ? transactions : [];
      const chunks = splitIntoChunks(list, chunkSize);
      const responses = [];
      for (let i = 0; i < chunks.length; i += 1) {
        const batchId = `${batchPrefix}-${Date.now()}-${i + 1}`;
        const res = await postAction('bulkTransaction', {
          batchId,
          tanggal,
          transactions: chunks[i],
        });
        responses.push({
          chunkIndex: i + 1,
          totalChunks: chunks.length,
          sent: chunks[i].length,
          execMs: res.execMs ?? null,
          data: res,
        });
      }
      return { totalChunks: chunks.length, totalSent: list.length, responses };
    },

    /**
     * Eksekusi mutasi berpasangan CV <-> PT.
     * Untuk retry NEEDS_RECONCILIATION, kirim kembali `pairId` yang sama persis.
     */
    executePairedMutation({
      pairId,
      holdId = '',
      sourceCode,
      targetCode,
      qty,
      tanggal,
      sourceNote = '',
      targetNote = '',
      operator = defaultOperator,
    }) {
      const numericQty = Number(qty);
      if (!sourceCode || !targetCode) {
        throw new Error('Kode pengirim dan penerima wajib diisi.');
      }
      if (!Number.isFinite(numericQty) || numericQty <= 0) {
        throw new Error('Qty mutasi harus lebih besar dari 0 (tanpa surplus, qty keluar = qty masuk).');
      }

      return postAction('executePairedMutation', {
        pairId: pairId || `PAIR-${Date.now()}`,
        holdId: holdId || undefined,
        operator: operator || undefined,
        source: {
          sheet: 'Barang keluar',
          kodeBarang: sourceCode,
          qty: numericQty,
          tanggal,
          keterangan: sourceNote,
        },
        target: {
          sheet: 'Barang masuk',
          kodeBarang: targetCode,
          qty: numericQty,
          tanggal,
          keterangan: targetNote,
        },
      });
    },

    releaseHold({ holdId, reason = 'Release HOLD oleh operator', qtyTarget, operator = defaultOperator, eventId }) {
      if (!holdId) throw new Error('holdId wajib diisi.');
      return postAction('releaseHold', {
        holdId,
        reason,
        qtyTarget,
        operator,
        eventId: eventId || `${holdId}:RELEASE`,
      });
    },

    cancelHold({ holdId, reason = 'Pembatalan HOLD oleh operator', qtyTarget, operator = defaultOperator, eventId }) {
      if (!holdId) throw new Error('holdId wajib diisi.');
      return postAction('cancelHold', {
        holdId,
        reason,
        qtyTarget,
        operator,
        eventId: eventId || `${holdId}:CANCEL`,
      });
    },
  };
}
