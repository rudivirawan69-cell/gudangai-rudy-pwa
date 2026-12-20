#!/usr/bin/env python3
"""Regression test for migrations/0003_agent_skill_runs_telemetry.sql."""
import pathlib
import sqlite3
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
migration = ROOT / "migrations/0003_agent_skill_runs_telemetry.sql"

BASELINE = """
CREATE TABLE agent_skill_runs (
  id TEXT PRIMARY KEY,
  skill_id TEXT,
  skill_name TEXT,
  conversation_id TEXT,
  message_id TEXT,
  action_name TEXT,
  input TEXT,
  output_summary TEXT,
  status TEXT NOT NULL DEFAULT 'ok',
  error TEXT,
  duration_ms INTEGER,
  rating INTEGER,
  rated_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_agent_skill_runs_skill
  ON agent_skill_runs(skill_name, created_at);
"""

with tempfile.TemporaryDirectory() as directory:
    db = sqlite3.connect(pathlib.Path(directory) / "test.sqlite")
    db.executescript(BASELINE)
    db.executescript(migration.read_text(encoding="utf-8"))

    columns = {row[1]: row for row in db.execute("PRAGMA table_info(agent_skill_runs)")}
    assert "correlation_id" in columns
    assert "verified" in columns
    assert columns["verified"][3] == 1  # NOT NULL
    assert columns["verified"][4] == "0"  # fail-closed default

    indexes = {row[1] for row in db.execute("PRAGMA index_list(agent_skill_runs)")}
    assert "idx_agent_skill_runs_skill" in indexes
    assert "idx_agent_skill_runs_correlation" in indexes

    db.execute("""
      INSERT INTO agent_skill_runs
        (id, skill_name, action_name, correlation_id, verified)
      VALUES (?, ?, ?, ?, ?)
    """, ("run-1", "codegs", "getAgentKnowledge", "ray-test-123", 1))
    row = db.execute("""
      SELECT skill_name, action_name, correlation_id, verified, status
      FROM agent_skill_runs WHERE id = ?
    """, ("run-1",)).fetchone()
    assert row == ("codegs", "getAgentKnowledge", "ray-test-123", 1, "ok")

    db.execute("""
      INSERT INTO agent_skill_runs (id, skill_name, action_name)
      VALUES (?, ?, ?)
    """, ("run-2", "codegs", "getAgentKnowledge"))
    default_verified = db.execute(
      "SELECT verified FROM agent_skill_runs WHERE id = ?", ("run-2",)
    ).fetchone()[0]
    assert default_verified == 0

    try:
        db.execute("""
          INSERT INTO agent_skill_runs (id, verified)
          VALUES (?, ?)
        """, ("run-invalid", 2))
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("verified CHECK constraint accepted value 2")

    db.commit()
    print("PASS: migration adds correlation_id, verified, index, default, and CHECK")
