-- Add the reminder store used by src/data/agentReminders.js and the Worker.
-- Every reminder belongs to exactly one authenticated Supabase user.
CREATE TABLE IF NOT EXISTS public.agent_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT agent_reminders_completion_consistent CHECK (
    (status = 'pending' AND completed_at IS NULL)
    OR (status = 'completed' AND completed_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS agent_reminders_user_due_idx
  ON public.agent_reminders (user_id, due_at ASC);

ALTER TABLE public.agent_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.agent_reminders FROM anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.agent_reminders TO authenticated;
GRANT INSERT (user_id, title, due_at) ON TABLE public.agent_reminders TO authenticated;
GRANT UPDATE (status, completed_at) ON TABLE public.agent_reminders TO authenticated;

DROP POLICY IF EXISTS agent_reminders_select_own ON public.agent_reminders;
CREATE POLICY agent_reminders_select_own
  ON public.agent_reminders FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS agent_reminders_insert_own ON public.agent_reminders;
CREATE POLICY agent_reminders_insert_own
  ON public.agent_reminders FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS agent_reminders_update_own ON public.agent_reminders;
CREATE POLICY agent_reminders_update_own
  ON public.agent_reminders FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS agent_reminders_delete_own ON public.agent_reminders;
CREATE POLICY agent_reminders_delete_own
  ON public.agent_reminders FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- Memories are only used by signed-in users; remove unnecessary anon table grants.
REVOKE ALL ON TABLE public.agent_memories FROM anon;
