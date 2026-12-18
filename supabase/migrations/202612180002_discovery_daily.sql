-- Open data stays independent from member records and licensed search results.
create table public.discovery_open_places (
 id uuid primary key, ref text not null unique check(ref ~ '^(node|way)/[0-9]+$'),
 country text not null check(country in ('CA','GB')), city text not null,
 lat double precision not null check(lat between 41 and 84),
 lng double precision not null check(lng between -142 and 3),
 title text not null, kind text not null, tags text[] not null,
 details jsonb not null, first_seen timestamptz not null default now(),
 refreshed timestamptz not null default now()
);
comment on table public.discovery_open_places is '© OpenStreetMap contributors, ODbL 1.0. Adapted from Geofabrik and BBBike extracts.';
create index discovery_open_geo on public.discovery_open_places using gist
 ((extensions.st_setsrid(extensions.st_makepoint(lng,lat),4326)::extensions.geography));
create index discovery_open_tags on public.discovery_open_places using gin(tags);
alter table public.discovery_open_places enable row level security;
revoke all on public.discovery_open_places from public, anon, authenticated;
grant select on public.discovery_open_places to anon, authenticated;
create policy open_data_download on public.discovery_open_places for select to anon,authenticated using (true);
grant all on public.discovery_open_places to service_role;

create table public.discovery_public_events (
 id text primary key, source text not null, title text not null, venue text not null,
 country text not null check(country in ('CA','GB')), city text not null, zone text not null,
 lat double precision not null check(lat between 41 and 84),
 lng double precision not null check(lng between -142 and 3),
 starts timestamptz not null, ends timestamptz check(ends > starts),
 category text not null, price numeric check(price>=0),
 url text not null check(url ~ '^https://'), refreshed timestamptz not null default now()
);
create index discovery_events_area on public.discovery_public_events(country,starts);
alter table public.discovery_public_events enable row level security;
revoke all on public.discovery_public_events from public, anon, authenticated;
grant all on public.discovery_public_events to service_role;

create function public.discovery_local_places(p_country text, p_lat float8, p_lng float8, p_tag text,
 p_text text, p_km integer) returns table(item jsonb, meters float8)
 language sql stable set search_path = pg_catalog,extensions,public as $$
 with anchor as (select st_setsrid(st_makepoint(p_lng,p_lat),4326)::geography as origin),
 candidates as (
 select p, st_distance(origin, st_setsrid(st_makepoint(p.lng,p.lat),4326)::geography) d
 from public.discovery_open_places p cross join anchor
 where p.country=p_country and refreshed>now()-interval '35 days'
 and st_dwithin(st_setsrid(st_makepoint(p.lng,p.lat),4326)::geography,origin,1000*least(80,p_km))
 and (p_tag is null or p.tags @> array[p_tag])
 and (p_text is null or strpos(lower(p.title||' '||p.kind),lower(p_text))>0)
 )
 select to_jsonb(p),d from candidates order by d,(p).id limit 30
$$;
create function public.discovery_local_events(p_country text, p_lat float8, p_lng float8,
 p_from timestamptz, p_until timestamptz, p_km integer)
 returns table(item jsonb, meters float8) language sql stable set search_path = pg_catalog,extensions,public as $$
 with candidates as (
 select e,st_distance(st_setsrid(st_makepoint(p_lng,p_lat),4326)::geography,
 st_setsrid(st_makepoint(e.lng,e.lat),4326)::geography) d
 from public.discovery_public_events e where country=p_country
 and refreshed>now()-interval '36 hours' and starts>=p_from and starts<p_until
 and coalesce(ends,starts)>now())
 select to_jsonb(e),d from candidates where d<=least(p_km,120)*1000 order by (e).starts,d limit 200
$$;

-- Aggregate only. A single member cannot create a trending badge by liking and saving.
create function public.discovery_trends(p_places text[]) returns table(place_id text, recent bigint, previous bigint)
language sql stable set search_path = pg_catalog as $$
 select place_id,count(distinct user_id) filter(where created_at>=now()-interval '7 days'),
 count(distinct user_id) filter(where created_at<now()-interval '7 days')
 from public.member_place_reactions where place_id=any(p_places[1:100]) and created_at>=now()-interval '14 days'
 group by place_id having count(distinct user_id) filter(where created_at>=now()-interval '7 days')>=3
$$;

create table public.discovery_health (
 day date not null default current_date, country text not null, city text not null, activity text not null,
 calls integer not null default 1, empty integer not null, thin integer not null, failures integer not null,
 total integer not null, photos integer not null, priced integer not null, hours integer not null,
 duplicates integer not null, expired integer not null, elapsed bigint not null,
 primary key(day,country,city,activity)
);
create table public.discovery_reports (
 country text not null, city text not null, activity text not null, place_id text not null,
 reason text not null check(reason in ('closed','unrelated','incorrect')), reported timestamptz default now(),
 primary key(country,city,activity,place_id,reason)
);
alter table public.discovery_health enable row level security;
alter table public.discovery_reports enable row level security;
revoke all on public.discovery_health,public.discovery_reports from public, anon,authenticated;
grant all on public.discovery_health,public.discovery_reports to service_role;
create function public.discovery_measure(p_country text,p_city text,p_activity text,p_count int,
 p_failed boolean,p_photos int,p_priced int,p_hours int,p_duplicates int,p_expired int,p_elapsed int)
 returns void language sql set search_path = pg_catalog as $$
 insert into public.discovery_health as h(country,city,activity,empty,thin,failures,total,photos,priced,hours,duplicates,expired,elapsed)
 values(p_country,left(p_city,100),left(p_activity,90),(p_count=0)::int,(p_count between 1 and 3)::int,
 p_failed::int,p_count,p_photos,p_priced,p_hours,p_duplicates,p_expired,p_elapsed)
 on conflict(day,country,city,activity) do update set
 calls=h.calls+1, empty=h.empty+excluded.empty, thin=h.thin+excluded.thin,
 failures=h.failures+excluded.failures,total=h.total+excluded.total,photos=h.photos+excluded.photos,
 priced=h.priced+excluded.priced,hours=h.hours+excluded.hours,duplicates=h.duplicates+excluded.duplicates,
 expired=h.expired+excluded.expired,elapsed=h.elapsed+excluded.elapsed
$$;
revoke all on function public.discovery_local_places,public.discovery_local_events,public.discovery_trends,public.discovery_measure from public,anon,authenticated;
grant execute on function public.discovery_local_places,public.discovery_local_events,public.discovery_trends,public.discovery_measure to service_role;
