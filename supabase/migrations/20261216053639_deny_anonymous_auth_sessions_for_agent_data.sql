-- Supabase anonymous Auth users share the authenticated database role.
-- Restrict agent memories and reminders to permanent authenticated users.
CREATE POLICY agent_memories_deny_anonymous
  ON public.agent_memories
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING ((SELECT auth.jwt() ->> 'is_anonymous') = 'false')
  WITH CHECK ((SELECT auth.jwt() ->> 'is_anonymous') = 'false');

CREATE POLICY agent_reminders_deny_anonymous
  ON public.agent_reminders
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING ((SELECT auth.jwt() ->> 'is_anonymous') = 'false')
  WITH CHECK ((SELECT auth.jwt() ->> 'is_anonymous') = 'false');
