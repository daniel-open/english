begin;
create table public.learning_progress (
  owner_id uuid not null references auth.users(id) on delete cascade,
  course text not null check (course in ('kk','words')),
  version integer not null check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 800000),
  primary key (owner_id, course)
);
alter table public.learning_progress enable row level security;
revoke all on public.learning_progress from public, anon, authenticated;
grant select, insert on public.learning_progress to authenticated;
grant update (version, payload) on public.learning_progress to authenticated;
create policy own_github_progress on public.learning_progress for all to authenticated
  using (owner_id = (select auth.uid()) and (select auth.jwt() -> 'app_metadata' ->> 'provider') = 'github')
  with check (owner_id = (select auth.uid()) and (select auth.jwt() -> 'app_metadata' ->> 'provider') = 'github');
commit;
