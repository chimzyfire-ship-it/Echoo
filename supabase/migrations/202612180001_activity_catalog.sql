-- One ordered activity list per parent. Admins can replace a bundled parent
-- by id, hide it with enabled=false or publish an entirely new parent.
create table public.discovery_categories (
  id text primary key check (id ~ '^[a-z][a-z0-9-]{0,63}$'),
  label text not null check (length(trim(label)) between 1 and 100),
  position integer not null default 100,
  enabled boolean not null default true,
  activities jsonb not null default '[]' check (jsonb_typeof(activities) = 'array')
);
alter table public.discovery_categories enable row level security;
revoke all on public.discovery_categories from anon, authenticated;
grant select on public.discovery_categories to authenticated;
grant all on public.discovery_categories to service_role;
create policy discovery_catalog_read on public.discovery_categories for select to authenticated using (true);

-- A single published venue may carry multiple verified activity IDs.
create or replace function public.discovery_tagged_nearby(
  p_tag text, p_country text, p_lat double precision, p_lng double precision, p_events boolean
) returns table (
  id uuid, entity_id uuid, title text, category text, description text, city text, country_code text,
  latitude double precision, longitude double precision, distance_meters double precision,
  image_url text, starts_at timestamptz, ends_at timestamptz, metadata jsonb
) language sql stable security invoker set search_path = public, extensions as $$
  with center as (select st_setsrid(st_makepoint(p_lng,p_lat),4326)::geography as point)
  select e.id,e.entity_id,e.title,e.category,e.description,e.city,e.country_code,e.latitude,e.longitude,
         st_distance(e.location,c.point),e.image_url,e.starts_at,e.ends_at,e.metadata
    from public.location_entities e cross join center c
   where e.status='published' and e.country_code=p_country
     and e.entity_type = case when p_events then 'event' else 'place' end
     and ((p_events and p_tag='all-events') or (e.metadata->'activity_ids') ? p_tag)
     and (not p_events or (e.starts_at is not null and coalesce(e.ends_at,e.starts_at)>now()))
     and st_dwithin(e.location,c.point,50000)
   order by case when p_events then e.starts_at end, st_distance(e.location,c.point),e.id
   limit 40;
$$;
revoke all on function public.discovery_tagged_nearby(text,text,double precision,double precision,boolean) from public,anon,authenticated;
grant execute on function public.discovery_tagged_nearby(text,text,double precision,double precision,boolean) to service_role;
