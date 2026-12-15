-- Preserve both entity-specific item identities for a CV ↔ PT draft.
-- Existing rows remain readable; new draft writes validate target_sku in the client.
ALTER TABLE public.agent_mutation_drafts
  ADD COLUMN IF NOT EXISTS target_sku text;

COMMENT ON COLUMN public.agent_mutation_drafts.target_sku IS
  'SKU identity in target_entity; may differ from source sku for paired warehouse transactions.';

GRANT INSERT (target_sku) ON public.agent_mutation_drafts TO authenticated;
