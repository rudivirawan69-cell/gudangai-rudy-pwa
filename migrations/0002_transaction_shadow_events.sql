CREATE TABLE IF NOT EXISTS transaction_shadow_events (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 200),
  request_id TEXT NOT NULL CHECK (length(request_id) BETWEEN 8 AND 160),
  payload_hash TEXT NOT NULL CHECK (length(payload_hash) = 64),
  transaction_id TEXT NOT NULL CHECK (length(transaction_id) BETWEEN 8 AND 160),
  transaction_date TEXT NOT NULL CHECK (length(transaction_date) = 10),
  operation TEXT NOT NULL CHECK (operation = 'BARANG_KELUAR'),
  entity TEXT NOT NULL CHECK (entity IN ('CV', 'PT')),
  sku TEXT NOT NULL CHECK (length(sku) BETWEEN 1 AND 80),
  qty REAL NOT NULL CHECK (qty > 0 AND qty <= 1000000),
  available_qty REAL,
  shortage_qty REAL,
  decision TEXT NOT NULL CHECK (decision IN ('SUFFICIENT', 'SHORTAGE', 'UNVERIFIABLE', 'REJECTED')),
  reason_code TEXT NOT NULL CHECK (length(reason_code) BETWEEN 1 AND 80),
  source_read_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, request_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_transaction_shadow_events_user_created
  ON transaction_shadow_events (user_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS transaction_shadow_events_reject_update
BEFORE UPDATE ON transaction_shadow_events
BEGIN
  SELECT RAISE(ABORT, 'transaction_shadow_events is append-only');
END;

CREATE TRIGGER IF NOT EXISTS transaction_shadow_events_reject_delete
BEFORE DELETE ON transaction_shadow_events
BEGIN
  SELECT RAISE(ABORT, 'transaction_shadow_events is append-only');
END;
