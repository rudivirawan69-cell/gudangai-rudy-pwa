-- Supabase production migration: create_agent_mutation_drafts
-- Drafts are review records only. This table does not write warehouse transactions.
create table public.agent_mutation_drafts (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique check (char_length(btrim(idempotency_key)) between 8 and 160),
  created_by uuid not null references auth.users(id) on delete restrict,
  source_entity text not null check (source_entity in ('CV','PT')),
  target_entity text not null check (target_entity in ('CV','PT') and target_entity <> source_entity),
  sku text not null check (char_length(btrim(sku)) between 1 and 80),
  item_name text not null check (char_length(btrim(item_name)) between 1 and 180),
  quantity numeric(18,3) not null check (quantity > 0),
  unit text not null check (char_length(btrim(unit)) between 1 and 32),
  source_balance numeric(18,3) not null check (source_balance >= 0),
  source_minimum numeric(18,3) not null check (source_minimum >= 0),
  target_balance numeric(18,3) not null check (target_balance >= 0),
  target_minimum numeric(18,3) not null check (target_minimum >= 0),
  recommendation_reason text not null check (char_length(btrim(recommendation_reason)) between 1 and 1000),
  stock_read_at timestamptz not null,
  stock_snapshot jsonb not null check (jsonb_typeof(stock_snapshot) = 'object'),
  status text not null default 'PENDING_APPROVAL'
    check (status in ('PENDING_APPROVAL','APPROVED','REJECTED','EXPIRED')),
  resolved_by uuid references auth.users(id) on delete restrict,
  resolved_at timestamptz,
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 1000),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'PENDING_APPROVAL' and resolved_by is null and resolved_at is null)
    or (status in ('APPROVED','REJECTED') and resolved_by is not null and resolved_at is not null)
    or status = 'EXPIRED'
  )
);

create index agent_mutation_drafts_status_created_idx
  on public.agent_mutation_drafts (status, created_at desc);
create index agent_mutation_drafts_sku_created_idx
  on public.agent_mutation_drafts (sku, created_at desc);

alter table public.agent_mutation_drafts enable row level security;
revoke all on public.agent_mutation_drafts from anon, authenticated;
grant select on public.agent_mutation_drafts to authenticated;
grant insert (
  idempotency_key, created_by, source_entity, target_entity, sku, item_name,
  quantity, unit, source_balance, source_minimum, target_balance, target_minimum,
  recommendation_reason, stock_read_at, stock_snapshot, expires_at
) on public.agent_mutation_drafts to authenticated;
grant update (status, resolved_by, resolved_at, resolution_note, updated_at)
  on public.agent_mutation_drafts to authenticated;

create policy agent_mutation_drafts_select_authorized
  on public.agent_mutation_drafts for select to authenticated
  using (
    (select auth.uid()) is not null
    and (select auth.jwt() -> 'app_metadata' ->> 'gudangai_access') = 'true'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') in ('owner','operator','spv')
  );

create policy agent_mutation_drafts_insert_authorized
  on public.agent_mutation_drafts for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and (select auth.jwt() -> 'app_metadata' ->> 'gudangai_access') = 'true'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') in ('owner','operator','spv')
    and status = 'PENDING_APPROVAL'
    and resolved_by is null
    and resolved_at is null
  );

create policy agent_mutation_drafts_resolve_authorized
  on public.agent_mutation_drafts for update to authenticated
  using (
    status = 'PENDING_APPROVAL'
    and (select auth.uid()) is not null
    and (select auth.jwt() -> 'app_metadata' ->> 'gudangai_access') = 'true'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') in ('owner','operator','spv')
  )
  with check (
    status in ('APPROVED','REJECTED')
    and resolved_by = (select auth.uid())
    and resolved_at is not null
    and (select auth.jwt() -> 'app_metadata' ->> 'gudangai_access') = 'true'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') in ('owner','operator','spv')
  );

create or replace function public.set_agent_mutation_draft_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_agent_mutation_draft_updated_at
  before update on public.agent_mutation_drafts
  for each row execute function public.set_agent_mutation_draft_updated_at();

comment on table public.agent_mutation_drafts is
  'Operator-controlled CV/PT stock transfer drafts only. Approval never writes warehouse transactions.';
