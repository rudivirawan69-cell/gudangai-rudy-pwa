CREATE TABLE IF NOT EXISTS agent_messages (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  user_message TEXT NOT NULL CHECK (length(user_message) BETWEEN 1 AND 20000),
  assistant_message TEXT NOT NULL CHECK (length(assistant_message) BETWEEN 1 AND 80000),
  provider TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 120),
  model TEXT NOT NULL CHECK (length(model) BETWEEN 1 AND 120),
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_agent_messages_user_created
  ON agent_messages (user_id, created_at DESC);
