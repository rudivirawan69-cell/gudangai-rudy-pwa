-- Add request correlation and verification state to existing D1 skill-run telemetry.
-- This migration is intentionally separate from transaction_shadow_events.
-- SQLite ALTER TABLE ADD COLUMN is not idempotent; apply once through Wrangler's
-- migration ledger. Do not execute this file manually more than once.

ALTER TABLE agent_skill_runs
  ADD COLUMN correlation_id TEXT;

ALTER TABLE agent_skill_runs
  ADD COLUMN verified INTEGER NOT NULL DEFAULT 0
  CHECK (verified IN (0, 1));

CREATE INDEX IF NOT EXISTS idx_agent_skill_runs_correlation
  ON agent_skill_runs (correlation_id);
