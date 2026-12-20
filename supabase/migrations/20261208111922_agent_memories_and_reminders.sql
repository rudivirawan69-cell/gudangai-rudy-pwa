BEGIN;

CREATE TABLE IF NOT EXISTS public.agent_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 2400),
  kind text NOT NULL DEFAULT 'idea' CHECK (kind IN ('idea', 'decision', 'learning', 'follow_up')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_memories ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.agent_memories TO authenticated;

CREATE POLICY agent_memories_select_own
  ON public.agent_memories FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY agent_memories_insert_own
  ON public.agent_memories FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY agent_memories_delete_own
  ON public.agent_memories FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.agent_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

ALTER TABLE public.agent_reminders ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_reminders TO authenticated;

CREATE POLICY agent_reminders_select_own
  ON public.agent_reminders FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY agent_reminders_insert_own
  ON public.agent_reminders FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY agent_reminders_update_own
  ON public.agent_reminders FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY agent_reminders_delete_own
  ON public.agent_reminders FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.agent_memories FROM anon;

COMMIT;
