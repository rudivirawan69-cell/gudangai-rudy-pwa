import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRemoteTransactionHistory, claimPendingAutoSend, completePendingAutoSend, releasePendingAutoSend, getPendingHomeSuccessReceipt, acknowledgeHomeSuccessReceipt } from "./api.js";
import { parseOrderRecapPageTextItems } from "./pdfValidate.js";

vi.mock("./offlineStore", () => ({ persistQueueBackup: vi.fn(async () => {}), hydrateQueueBackup: vi.fn(async () => ({ queue: [], revision: 0 })) }));

describe("fetchRemoteTransactionHistory", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('gudangai_supabase_session_v1', JSON.stringify({ access_token: 'test-session-token' }));
  });
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it("reads the unified history/ledger endpoint and maps transaction metadata", async () => {
    const rows = [
      { row: 14, type: "Barang masuk", tanggal: "2026-11-26", kode: "CV-0001", nama: "Bonelles Dada", satuan: "Kg", qty: 4, transactionId: "TX-IN-1", entitas: "CV", keterangan: "Masuk" },
      { row: 25, type: "Barang keluar", tanggal: "2026-11-26", kode: "WK-0004", nama: "Iga Sapi", satuan: "Kg", qty: 2, transactionId: "TX-OUT-1", entitas: "PT", keterangan: "Keluar" },
      { row: 31, type: "Barang Rusak", tanggal: "2026-11-26", kode: "BBPT-0012", nama: "Bebek", satuan: "Pack", qty: 1, transactionId: "TX-DMG-1", entitas: "PT", keterangan: "Rusak" },
    ];
    const fetchMock = vi.fn(async (input) => new Response(JSON.stringify({ success: true, count: rows.length, data: rows, hasMore: false }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem('gudangai_api_url', 'https://script.google.com/macros/s/legacy/exec');
    localStorage.setItem('gudangai_api_secret', 'legacy-browser-secret');
    const result = await fetchRemoteTransactionHistory(31);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(String(fetchMock.mock.calls[0][0]), 'https://app.example').searchParams.get('action')).toBe('getTransactionHistory');
    expect(new URL(String(fetchMock.mock.calls[0][0]), 'https://app.example').searchParams.has('sheet')).toBe(false);
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get("authorization")).toBe("Bearer test-session-token");
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("secret=");
    expect(result).toHaveLength(3);
    expect(result.find((row) => row.transactionId === "TX-OUT-1")).toMatchObject({
      entitas: "PT", type: "keluar", keterangan: "Keluar",
      items: [{ kode: "WK-0004", nama: "Iga Sapi", qty: 2, satuan: "Kg" }],
    });
  });

  it("follows beforeRow pages and removes duplicate ledger identities", async () => {
    const fetchMock = vi.fn(async (input) => {
      const url = new URL(String(input), 'https://app.example');
      const cursor = Number(url.searchParams.get('beforeRow') || 1000);
      const first = cursor === 1000;
      const rows = first
        ? [{ row: 999, type: 'Barang masuk', tanggal: '2026-11-26', kode: 'CV-01', nama: 'Item A', qty: 1, transactionId: 'TX-A', entitas: 'CV' }]
        : [{ row: 500, type: 'Barang masuk', tanggal: '2026-11-26', kode: 'CV-02', nama: 'Item A2', qty: 3, transactionId: 'TX-A', entitas: 'CV' }, { row: 499, type: 'Barang keluar', tanggal: '2026-11-26', kode: 'WK-02', nama: 'Item B', qty: 2, transactionId: 'TX-B', entitas: 'PT' }];
      return new Response(JSON.stringify({ success: true, data: rows, hasMore: first, nextBeforeRow: first ? 500 : null }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchRemoteTransactionHistory(31);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new URL(String(fetchMock.mock.calls[1][0]), 'https://app.example').searchParams.get('beforeRow')).toBe('500');
    expect(result).toHaveLength(2);
    expect(new Set(result.map((row) => row.transactionId)).size).toBe(2);
    expect(result.find((row) => row.transactionId === 'TX-A').items).toHaveLength(2);
  });

  it("rejects invalid beforeRow cursors rather than showing partial history", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      success: true, data: [{ row: 999, type: 'Barang masuk', kode: 'CV-01', nama: 'Item A', qty: 1, transactionId: 'TX-A' }],
      hasMore: true, nextBeforeRow: 1000,
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchRemoteTransactionHistory(31)).rejects.toThrow(/Cursor beforeRow riwayat tidak valid/);
  });
});

describe("all-page PDF order recap parser", () => {
  const word = (str, x, y, width = 24) => ({ str, width, transform: [1, 0, 0, 1, x, y] });
  it("extracts only Nama Barang and the rightmost Total column and reuses layout on continuation pages", () => {
    const firstPage = [
      word('Nama Barang', 10, 700, 82), word('Qty', 120, 700), word('Subtotal', 200, 700, 55), word('Total', 300, 700, 32),
      word('Ayam Fillet', 10, 680, 70), word('7', 120, 680), word('999', 200, 680), word('125', 300, 680),
      word('Grand Total', 10, 660, 70), word('125', 300, 660),
    ];
    const first = parseOrderRecapPageTextItems(firstPage, 1);
    expect(first.ok).toBe(true);
    expect(first.items).toEqual([expect.objectContaining({ nama: 'Ayam Fillet', totalQty: 125, pageNo: 1 })]);
    expect(first.grandTotal).toBe(125);

    const secondPage = [
      word('Bumbu Rendang', 10, 680, 90), word('4', 120, 680), word('500', 200, 680), word('25', 300, 680),
      word('Grand Total', 10, 660, 70), word('150', 300, 660),
    ];
    const second = parseOrderRecapPageTextItems(secondPage, 2, first.layout);
    expect(second.ok).toBe(true);
    expect(second.items).toEqual([expect.objectContaining({ nama: 'Bumbu Rendang', totalQty: 25, pageNo: 2 })]);
    expect(second.grandTotal).toBe(150);
  });

  it("fails closed when a named item row has no readable value in the rightmost Total column", () => {
    const page = [
      word('Nama Barang', 10, 700, 82), word('Qty', 120, 700), word('Total', 300, 700, 32),
      word('Daging Sapi', 10, 680, 75), word('5', 120, 680),
    ];
    const result = parseOrderRecapPageTextItems(page, 1);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([expect.objectContaining({ nama: 'Daging Sapi', reason: expect.stringMatching(/Total Qty/) })]);
  });
});

describe("sync handoff and home success receipt", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("claims an auto-send request once and leaves item data in the pending queue", async () => {
    const queued = [{
      id: "Q-1", type: "barangKeluar", entity: "CV", tanggal: "2026-11-27",
      status: "PENDING_REVIEW", autoSendRequested: true,
      items: [{ clientItemId: "CI-1", kode: "CV-0001", nama: "Barang", qty: 2 }],
    }];
    localStorage.setItem("gudangai_queue", JSON.stringify(queued));
    const claimed = await claimPendingAutoSend(["CI-1"]);
    expect(claimed).toEqual(["CI-1"]);
    const stored = JSON.parse(localStorage.getItem("gudangai_queue"));
    expect(stored[0]).toMatchObject({ autoSendRequested: true, status: "PENDING_REVIEW" });\n    expect(stored[0].autoSendClaimedAt).toBeTruthy();
    expect(stored[0].items[0]).toMatchObject({ clientItemId: "CI-1", kode: "CV-0001", qty: 2 });
    expect(await claimPendingAutoSend(["CI-1"])).toEqual([]);\n    await releasePendingAutoSend(["CI-1"]);\n    expect(await claimPendingAutoSend(["CI-1"])).toEqual(["CI-1"]);\n    await completePendingAutoSend(["CI-1"]);\n    expect(JSON.parse(localStorage.getItem("gudangai_queue"))[0].autoSendRequested).toBe(false);
  });

  it("exposes a durable home success receipt until acknowledged", () => {
    const receipt = { id: "HOME-SUCCESS-1", count: 2, expiresAt: Date.now() + 60000 };
    localStorage.setItem("gudangai_home_success_receipt_v1", JSON.stringify(receipt));
    expect(getPendingHomeSuccessReceipt()).toEqual(receipt);
    expect(acknowledgeHomeSuccessReceipt(receipt.id)).toBe(true);
    expect(getPendingHomeSuccessReceipt()).toBeNull();
  });
});

