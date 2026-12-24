-- Re:Forge: cloud save. Run by the owner in the Supabase SQL Editor. Safe to run again.
-- The project is shared: this file touches public.reforge_saves and nothing else.

create table if not exists public.reforge_saves (
  id uuid primary key references auth.users on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.reforge_saves enable row level security;

revoke all on public.reforge_saves from anon;
revoke all on public.reforge_saves from authenticated;
grant select, insert, update on public.reforge_saves to authenticated;

drop policy if exists "reforge_saves select own" on public.reforge_saves;
create policy "reforge_saves select own" on public.reforge_saves
  for select to authenticated using ((select auth.uid()) = id);

drop policy if exists "reforge_saves insert own" on public.reforge_saves;
create policy "reforge_saves insert own" on public.reforge_saves
  for insert to authenticated with check ((select auth.uid()) = id);

drop policy if exists "reforge_saves update own" on public.reforge_saves;
create policy "reforge_saves update own" on public.reforge_saves
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
