begin;

-- The private library stays private. Only return totals for requested keys.
create index member_place_like_totals on public.member_place_reactions(place_id) where kind='liked';
create function public.place_like_counts(p_ids text[]) returns table(place_id text, like_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or (public.my_mobile_access()->>'active')::boolean is not true then
    raise exception 'Membership required' using errcode='42501';
  end if;
  if cardinality(p_ids) > 50 or octet_length(p_ids::text)>20000 then raise exception 'Batch too large'; end if;
  return query select r.place_id, count(*) from public.member_place_reactions r
    where r.kind='liked' and r.place_id=any(p_ids) group by r.place_id;
end;
$$;
revoke all on function public.place_like_counts(text[]) from public, anon;
grant execute on function public.place_like_counts(text[]) to authenticated;

-- Only the authenticated Edge handler writes these. No GPS samples or routes.
create table public.member_outing_runs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  stops text[] not null check(cardinality(stops) between 1 and 30),
  started_at timestamptz not null default now(),
  results jsonb not null default '{}'
);
alter table public.member_outing_runs enable row level security;
revoke all on public.member_outing_runs from public, anon, authenticated;
grant insert,select,delete on public.member_outing_runs to service_role;
create index member_outing_expiry on public.member_outing_runs(user_id,started_at);

alter table public.outing_verified_visits alter column place_id drop not null,
  add column venue_key text;
update public.outing_verified_visits v set venue_key=coalesce('google:'||nullif(p.google_place_id,''),p.id::text)
  from public.canonical_places p where p.id=v.place_id;
-- Preserve pre-existing awards if duplicate catalogue records were later merged.
with ranked as (
  select id,row_number() over (partition by user_id,venue_key,local_day order by arrived_at,id) as n
  from public.outing_verified_visits
)
update public.outing_verified_visits v set venue_key='legacy:'||v.id::text
  from ranked where ranked.id=v.id and ranked.n>1;
alter table public.outing_verified_visits alter column venue_key set not null,
  add unique(user_id,venue_key,local_day);

-- Retire the pre-session RPC. Only the service can submit a verified result.
revoke execute on function public.verify_outing_arrival(uuid,double precision,double precision,double precision,timestamptz)
  from public,anon,authenticated;

create function public.record_outing_visit(p_user uuid,p_run uuid,p_index integer,p_stop text,
  p_venue text,p_place uuid,p_country text,p_region text,p_city text,p_zone text,p_offset integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  run public.member_outing_runs%rowtype;
  city_key_value text;
  visit_day date;
  visit_id uuid;
  award integer := 0;
  result jsonb;
begin
  select * into strict run from public.member_outing_runs
    where id=p_run and user_id=p_user and started_at>now()-interval '24 hours' for update;
  if p_index is null or p_stop is null or run.stops[p_index+1] is distinct from p_stop then
    raise exception 'Invalid stop';
  end if;
  if run.results ? p_index::text then return run.results->(p_index::text); end if;
  if p_country is null or p_country not in ('CA','GB') or nullif(trim(p_city),'') is null
    or nullif(trim(p_venue),'') is null then raise exception 'Invalid venue'; end if;
  if p_zone is not null then
    visit_day := (now() at time zone p_zone)::date;
  elsif p_offset between -720 and 840 then
    visit_day := ((now() at time zone 'UTC') + make_interval(mins=>p_offset))::date;
  else raise exception 'Invalid venue timezone';
  end if;
  city_key_value := p_country||':'||coalesce(p_region,'')||':'||lower(trim(p_city));
  -- Serialize per venue across devices, including aliases and city label changes.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text||p_venue,0));
  insert into public.outing_city_scores(user_id,city_key,city_name)
    values(p_user,city_key_value,trim(p_city)) on conflict do nothing;
  insert into public.outing_verified_visits(user_id,place_id,venue_key,city_key,local_day)
    values(p_user,p_place,p_venue,city_key_value,visit_day) on conflict do nothing returning id into visit_id;
  if found then
    award := 10;
    update public.outing_city_scores set points=points+award,visit_count=visit_count+1
      where user_id=p_user and city_key=city_key_value;
  else
    select id into strict visit_id from public.outing_verified_visits
      where user_id=p_user and (venue_key=p_venue or place_id=p_place) and local_day=visit_day limit 1;
  end if;
  result := jsonb_build_object('visitId',visit_id,'arrivedAt',now(),'awardedPoints',award,'city',p_city);
  update public.member_outing_runs set results=jsonb_set(results,array[p_index::text],result) where id=p_run;
  return result;
end;
$$;
revoke all on function public.record_outing_visit(uuid,uuid,integer,text,text,uuid,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.record_outing_visit(uuid,uuid,integer,text,text,uuid,text,text,text,text,integer) to service_role;
commit;
