-- The ODbL download contains only public US venue data. No member information.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('us-open-places','us-open-places',true,5242880,array['application/gzip'])
on conflict(id) do nothing;

create function public.discovery_us_files(p_tiles text[] default null)
returns table(path text, refreshed timestamptz, bytes bigint)
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select name,updated_at,(metadata->>'size')::bigint from storage.objects
  where bucket_id='us-open-places' and updated_at>now()-interval '35 days'
    and (p_tiles is null or split_part(name,'/',1) = any(p_tiles))
  order by name
$$;
revoke all on function public.discovery_us_files(text[]) from public;
grant execute on function public.discovery_us_files(text[]) to anon,authenticated,service_role;

create function public.discovery_storage_bytes() returns bigint
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select coalesce(sum((metadata->>'size')::bigint),0)::bigint from storage.objects
$$;
revoke all on function public.discovery_storage_bytes() from public,anon,authenticated;
grant execute on function public.discovery_storage_bytes() to service_role;
notify pgrst,'reload schema';
