CREATE TABLE IF NOT EXISTS public.agent_mutation_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL UNIQUE REFERENCES public.agent_mutation_drafts(id) ON DELETE RESTRICT,
  approved_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  approved_at timestamptz NOT NULL DEFAULT now(),
  transaction_date date NOT NULL,
  source_client_item_id text NOT NULL UNIQUE,
  target_client_item_id text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'APPROVED'
    CHECK (status IN ('APPROVED','QUEUED','PARTIAL','COMPLETED','NEEDS_RECONCILIATION')),
  source_status text NOT NULL DEFAULT 'PENDING'
    CHECK (source_status IN ('PENDING','APPLIED','PENDING_VERIFY','FAILED')),
  target_status text NOT NULL DEFAULT 'PENDING'
    CHECK (target_status IN ('PENDING','APPLIED','PENDING_VERIFY','FAILED')),
  source_readback jsonb,
  target_readback jsonb,
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 1000),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'COMPLETED' AND source_status = 'APPLIED' AND target_status = 'APPLIED' AND completed_at IS NOT NULL) OR status <> 'COMPLETED')
);
CREATE INDEX IF NOT EXISTS agent_mutation_executions_status_updated_idx
  ON public.agent_mutation_executions (status, updated_at DESC);
ALTER TABLE public.agent_mutation_executions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agent_mutation_executions FROM anon, authenticated;
GRANT SELECT ON public.agent_mutation_executions TO authenticated;
GRANT INSERT (draft_id, approved_by, transaction_date, source_client_item_id, target_client_item_id)
  ON public.agent_mutation_executions TO authenticated;
GRANT UPDATE (status, source_status, target_status, source_readback, target_readback, last_error, completed_at, updated_at)
  ON public.agent_mutation_executions TO authenticated;
CREATE POLICY agent_mutation_executions_select_authorized
  ON public.agent_mutation_executions FOR SELECT TO authenticated
  USING (
    (select auth.uid()) IS NOT NULL
    AND (select auth.jwt() -> 'app_metadata' ->> 'gudangai_access') = 'true'
    AND (select auth.jwt() -> 'app_metadata' ->> 'role') IN ('owner','operator','spv')
  );
CREATE POLICY agent_mutation_executions_insert_authorized
  ON public.agent_mutation_executions FOR INSERT TO authenticated
  WITH CHECK (
    approved_by = (select auth.uid())
    AND (select auth.jwt() -> 'app_metadata' ->> 'gudangai_access') = 'true'
    AND (select auth.jwt() -> 'app_metadata' ->> 'role') IN ('owner','operator','spv')
  );
CREATE POLICY agent_mutation_executions_update_authorized
  ON public.agent_mutation_executions FOR UPDATE TO authenticated
  USING (
    status <> 'COMPLETED'
    AND (select auth.uid()) IS NOT NULL
    AND (select auth.jwt() -> 'app_metadata' ->> 'gudangai_access') = 'true'
    AND (select auth.jwt() -> 'app_metadata' ->> 'role') IN ('owner','operator','spv')
  )
  WITH CHECK (
    (select auth.jwt() -> 'app_metadata' ->> 'gudangai_access') = 'true'
    AND (select auth.jwt() -> 'app_metadata' ->> 'role') IN ('owner','operator','spv')
  );
CREATE OR REPLACE FUNCTION public.set_agent_mutation_execution_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS set_agent_mutation_execution_updated_at ON public.agent_mutation_executions;
CREATE TRIGGER set_agent_mutation_execution_updated_at
  BEFORE UPDATE ON public.agent_mutation_executions
  FOR EACH ROW EXECUTE FUNCTION public.set_agent_mutation_execution_updated_at();
COMMENT ON TABLE public.agent_mutation_executions IS
  'Durable paired CV/PT mutation execution ledger. COMPLETED requires both source and target sides APPLIED.';