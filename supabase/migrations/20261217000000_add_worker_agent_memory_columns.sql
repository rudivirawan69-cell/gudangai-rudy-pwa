-- Extend the existing personal-note table for Worker v6.8.2 scoped memory upserts.
-- Keep the PWA's title/content/kind/created_at contract and preserve all existing rows.
BEGIN;

ALTER TABLE public.agent_memories
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'global',
  ADD COLUMN IF NOT EXISTS memory_key text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'pwa',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;

-- Give pre-existing PWA notes stable Worker keys without changing their content.
UPDATE public.agent_memories
SET memory_key = 'saved-note-' || id::text,
    updated_at = created_at
WHERE memory_key IS NULL OR updated_at IS NULL;

ALTER TABLE public.agent_memories
  ALTER COLUMN memory_key SET NOT NULL,
  ALTER COLUMN updated_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT now(),
  ALTER COLUMN title SET DEFAULT 'Memori operasional';

CREATE UNIQUE INDEX IF NOT EXISTS agent_memories_user_scope_key_idx
  ON public.agent_memories (user_id, scope, memory_key);

-- Worker v6.8.2 may use the verified user's JWT rather than a service-role key.
-- Keep these writes owner-scoped; the existing restrictive anonymous-user policy remains in force.
DROP POLICY IF EXISTS agent_memories_update_own ON public.agent_memories;
CREATE POLICY agent_memories_update_own
  ON public.agent_memories
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

COMMIT;
