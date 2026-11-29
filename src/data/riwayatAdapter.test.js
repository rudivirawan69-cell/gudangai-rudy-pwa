import { describe, expect, it } from "vitest";
import { kelompokkan, normTx, normalisasiRiwayatServer } from "./riwayatAdapter.js";

const transaksi = (at, id = "tx-1") => normTx({
  id,
  type: "masuk",
  entity: "CV",
  at,
  items: [{ kode: "CV-0001", nama: "Ayam Fillet", qty: 5, satuan: "kg" }],
}, "spreadsheet");

describe("Spreadsheet row identity and timestamps", () => {
  it("keeps the ledger transaction ID and separates transaction date from recorded time", () => {
    const [tx] = normalisasiRiwayatServer([{
      row: 144,
      transactionId: "TX-LEDGER-144",
      requestId: "REQ-144",
      tanggal: "2026-11-28",
      recordedAt: "2026-11-28T08:15:42.000Z",
      updatedAt: "2026-11-29T02:00:00.000Z",
      kode: "CV-0001",
      nama: "Barang manual dan PWA",
      qty: 3,
      satuan: "kg",
    }], "Barang masuk");

    expect(tx).toMatchObject({
      id: "TX-LEDGER-144",
      transactionId: "TX-LEDGER-144",
      requestId: "REQ-144",
      sourceRow: 144,
      transactionDate: "2026-11-28",
      recordedAt: "2026-11-28T08:15:42.000Z",
      updatedAt: "2026-11-29T02:00:00.000Z",
    });
  });

  it("uses a stable sheet-row identity for manual records without ledger metadata", () => {
    const [tx] = normalisasiRiwayatServer([{
      row: 309,
      tanggal: "2026-11-27",
      kode: "PT-0008",
      nama: "Input spreadsheet manual",
      qty: 2,
      satuan: "pack",
    }], "Barang keluar");

    expect(tx).toMatchObject({
      id: "Barang keluar:309",
      transactionId: "",
      sourceRow: 309,
      recordedAt: null,
      manualEditedAt: null,
      at: "2026-11-27",
    });
    expect(normTx(tx, "spreadsheet").adaWaktu).toBe(false);
  });

  it("uses the audited manual edit time without replacing the transaction date", () => {
    const [tx] = normalisasiRiwayatServer([{
      row: 310,
      tanggal: "2026-11-27",
      manualFirstSeenAt: "2026-11-28T08:00:00.000Z",
      manualEditedAt: "2026-11-29T02:10:00.000Z",
      kode: "PT-0008",
      nama: "Edit manual",
      qty: 2,
    }], "Barang masuk");

    expect(tx.transactionDate).toBe("2026-11-27");
    expect(tx.manualFirstSeenAt).toBe("2026-11-28T08:00:00.000Z");
    expect(tx.manualEditedAt).toBe("2026-11-29T02:10:00.000Z");
    expect(normTx(tx, "spreadsheet").jamLabel).toBe("09:10 WIB");
  });
});

describe("Riwayat transaction time and date grouping", () => {
  it("shows the real WIB time, including an exact midnight timestamp", () => {
    expect(transaksi("2026-11-26T00:00:00+07:00").jamLabel).toBe("00:00 WIB");
    expect(transaksi("2026-11-25T17:30:00.000Z").jamLabel).toBe("00:30 WIB");
  });

  it("does not invent a time when the source contains only a date", () => {
    const tx = transaksi("2026-11-26");
    expect(tx.adaWaktu).toBe(false);
    expect(tx.jamLabel).toBe("Waktu tidak tercatat");
  });

  it("groups every transaction on the same Jakarta calendar date", () => {
    const a = transaksi("2026-11-25T17:30:00.000Z", "a");
    const b = transaksi("2026-11-26T08:15:00+07:00", "b");
    const grouped = kelompokkan([b, a]);
    expect(grouped.hari).toHaveLength(1);
    expect(grouped.hari[0].items.map((tx) => tx.id)).toEqual(["b", "a"]);
    expect(grouped.totalValid).toBe(2);
  });
});
