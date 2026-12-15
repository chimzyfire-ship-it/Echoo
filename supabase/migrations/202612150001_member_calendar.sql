-- Calendar items are private to a member, including reminders about Link Up.
create table public.calendar_entries (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null check (length(id) between 1 and 300),
  title text not null check (length(btrim(title)) between 1 and 300),
  kind text not null check (kind in ('Personal','Birthday','Booking','Place','Event','Ticket','Link Up','Flow')),
  location text not null default '' check (length(location)<=1000),
  notes text check (length(notes)<=2000),
  starts_at timestamptz not null check (isfinite(starts_at)),
  minutes integer not null check (minutes between 1 and 10080),
  reminder integer check (reminder in (0,15,30,60,1440)),
  stops jsonb check (jsonb_typeof(stops)='array' and jsonb_array_length(stops)<=30 and octet_length(stops::text)<=24000),
  url text check (url like 'https://%' and length(url)<=4096),
  updated_at timestamptz not null default now(),
  primary key(user_id,id)
);
create index calendar_owner_time on public.calendar_entries(user_id,starts_at);
create trigger calendar_touch before update on public.calendar_entries for each row execute function public.touch_updated_at();
alter table public.calendar_entries enable row level security;
revoke all on table public.calendar_entries from public,anon,authenticated;
grant select,insert,update,delete on table public.calendar_entries to authenticated;
create policy member_calendar on public.calendar_entries for all to authenticated
using (user_id=(select auth.uid()) and (select (public.my_mobile_access()->>'active')::boolean))
with check (user_id=(select auth.uid()) and (select (public.my_mobile_access()->>'active')::boolean));

-- Return just the public event information. No codes, attendee identities or order metadata.
create function public.calendar_tickets() returns table(
  id uuid,title text,venue text,city text,starts_at timestamptz,ends_at timestamptz,latitude float8,longitude float8
) language sql stable security definer set search_path='' as $$
  select e.id,e.title,e.venue_name,e.city,e.starts_at,e.ends_at,e.latitude,e.longitude
  from public.ticketed_events e
  where (select (public.my_mobile_access()->>'active')::boolean)
    and exists (select 1 from public.ticket_orders o where o.event_id=e.id and o.status='confirmed'
      and to_jsonb(o)->>'user_id'=(select auth.uid())::text)
  order by e.starts_at desc limit 500
$$;
revoke all on function public.calendar_tickets() from public,anon,authenticated;
grant execute on function public.calendar_tickets() to authenticated;

create function public.calendar_city(p_city text,p_country text,p_from timestamptz,p_until timestamptz)
returns table(id uuid,title text,venue text,city text,starts_at timestamptz,ends_at timestamptz,latitude float8,longitude float8)
language sql stable security definer set search_path='' as $$
  with events as (
    select l.id,l.title,l.metadata->>'venue_name' as venue,l.city,l.starts_at,l.ends_at,l.latitude,l.longitude
    from public.location_entities l where l.entity_type='event' and l.status='published'
      and l.country_code=p_country and lower(l.city)=lower(btrim(p_city))
      and l.starts_at>=p_from and l.starts_at<p_until
    union all
    select e.id,e.title,e.venue_name,e.city,e.starts_at,e.ends_at,e.latitude,e.longitude
    from public.ticketed_events e where e.status='published' and e.country_code=p_country
      and lower(e.city)=lower(btrim(p_city)) and e.starts_at>=p_from and e.starts_at<p_until
  )
  select * from events where p_country in ('CA','GB') and length(p_city) between 1 and 120
    and p_until-p_from<=interval '44 days' and (select (public.my_mobile_access()->>'active')::boolean)
  order by starts_at,id limit 1000
$$;
revoke all on function public.calendar_city(text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.calendar_city(text,text,timestamptz,timestamptz) to authenticated;
notify pgrst,'reload schema';
