BEGIN;

CREATE TABLE IF NOT EXISTS public.mutation_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL UNIQUE
    CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 160),
  source text NOT NULL DEFAULT 'HOLD'
    CHECK (source IN ('HOLD', 'REBALANCE', 'MANUAL', 'AGENT')),
  from_entity text NOT NULL
    CHECK (from_entity IN ('CV', 'PT', 'BAHAN_BAKU')),
  to_entity text NOT NULL
    CHECK (to_entity IN ('CV', 'PT', 'BAHAN_BAKU')),
  from_code text NOT NULL DEFAULT '' CHECK (char_length(from_code) <= 60),
  to_code text NOT NULL DEFAULT '' CHECK (char_length(to_code) <= 60),
  item_name text NOT NULL CHECK (char_length(btrim(item_name)) BETWEEN 1 AND 180),
  qty numeric NOT NULL CHECK (qty > 0 AND qty <= 1000000),
  unit text NOT NULL DEFAULT 'Pack' CHECK (char_length(unit) BETWEEN 1 AND 40),
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'APPROVED', 'EXECUTED', 'REJECTED', 'EXPIRED')),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 600),
  operator_name text NOT NULL DEFAULT '' CHECK (char_length(operator_name) <= 120),
  client_item_id text NOT NULL DEFAULT '' CHECK (char_length(client_item_id) <= 120),
  stock_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(stock_snapshot) = 'object'),
  executed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mutation_history_distinct_entities CHECK (from_entity <> to_entity)
);

CREATE INDEX IF NOT EXISTS mutation_history_user_created_at_idx
  ON public.mutation_history (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS mutation_history_user_status_idx
  ON public.mutation_history (user_id, status, created_at DESC);

CREATE OR REPLACE FUNCTION public.set_mutation_history_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mutation_history_updated_at ON public.mutation_history;
CREATE TRIGGER mutation_history_updated_at
  BEFORE UPDATE ON public.mutation_history
  FOR EACH ROW
  EXECUTE FUNCTION public.set_mutation_history_updated_at();

ALTER TABLE public.mutation_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mutation_history FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.mutation_history TO authenticated;

DROP POLICY IF EXISTS mutation_history_select_own ON public.mutation_history;
CREATE POLICY mutation_history_select_own
  ON public.mutation_history
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS mutation_history_insert_own ON public.mutation_history;
CREATE POLICY mutation_history_insert_own
  ON public.mutation_history
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS mutation_history_update_own ON public.mutation_history;
CREATE POLICY mutation_history_update_own
  ON public.mutation_history
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS mutation_history_deny_anonymous ON public.mutation_history;
CREATE POLICY mutation_history_deny_anonymous
  ON public.mutation_history
  AS RESTRICTIVE
  FOR ALL TO authenticated
  USING ((SELECT auth.jwt() ->> 'is_anonymous') = 'false')
  WITH CHECK ((SELECT auth.jwt() ->> 'is_anonymous') = 'false');

COMMIT;
