-- Hardening Supabase mutation execution ledger column grants and agent memory RLS.
-- Keep status constraints aligned with src/data/mutationDrafts.js:
-- parent: APPROVED, QUEUED, PARTIAL, COMPLETED, NEEDS_RECONCILIATION
-- sides: PENDING, APPLIED, PENDING_VERIFY, FAILED
-- COMPLETED continues to require both sides APPLIED and completed_at IS NOT NULL.

BEGIN;

-- Remove table-wide UPDATE and reset all column-level UPDATE grants.
REVOKE UPDATE ON TABLE public.agent_mutation_executions FROM authenticated;
REVOKE UPDATE (
  id,
  draft_id,
  approved_by,
  approved_at,
  transaction_date,
  source_client_item_id,
  target_client_item_id,
  status,
  source_status,
  target_status,
  source_readback,
  target_readback,
  last_error,
  completed_at,
  created_at,
  updated_at
) ON TABLE public.agent_mutation_executions FROM authenticated;

-- Match the exact fields written by src/data/mutationDrafts.js.
GRANT UPDATE (
  status,
  source_status,
  target_status,
  source_readback,
  target_readback,
  last_error,
  completed_at,
  updated_at
) ON TABLE public.agent_mutation_executions TO authenticated;

-- Scope personal memory policies to authenticated users and init-plan auth.uid().
ALTER TABLE public.agent_memories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS agent_memories_select_own ON public.agent_memories;
CREATE POLICY agent_memories_select_own
  ON public.agent_memories
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS agent_memories_insert_own ON public.agent_memories;
CREATE POLICY agent_memories_insert_own
  ON public.agent_memories
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS agent_memories_delete_own ON public.agent_memories;
CREATE POLICY agent_memories_delete_own
  ON public.agent_memories
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

COMMIT;
