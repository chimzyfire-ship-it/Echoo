-- Private references only. A like is independent of a bookmark or review.
create table public.member_place_reactions (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('saved','liked')),
  place_id text not null check (length(place_id) between 1 and 300),
  collection text not null default '' check (length(collection)<=60 and (kind='saved' or collection='')),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, place_id)
);
alter table public.member_place_reactions enable row level security;
revoke all on public.member_place_reactions from public, anon, authenticated;
grant select, insert, update, delete on public.member_place_reactions to authenticated;
grant select on public.member_place_reactions to service_role;
create policy own_place_reactions on public.member_place_reactions for all to authenticated
using (user_id=(select auth.uid()) and (select (public.my_mobile_access()->>'active')::boolean))
with check (user_id=(select auth.uid()) and (select (public.my_mobile_access()->>'active')::boolean));
