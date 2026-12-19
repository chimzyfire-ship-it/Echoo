-- Optional purposes start off. Keep the old metadata keys for existing consumers.
alter table public.user_onboarding_profiles add column mobile_choices jsonb
  check (mobile_choices is null or (
    jsonb_typeof(mobile_choices) = 'object' and
    mobile_choices ?& array['ai','weekend','research'] and
    jsonb_typeof(mobile_choices->'ai') = 'boolean' and
    jsonb_typeof(mobile_choices->'research') = 'boolean' and
    jsonb_typeof(mobile_choices->'weekend') = 'boolean'));

create table public.mobile_choice_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  purpose text not null check (purpose in ('ai','research','weekend')),
  allowed boolean not null,
  notice_version text not null,
  changed_at timestamptz not null default now()
);
alter table public.mobile_choice_history enable row level security;
revoke all on public.mobile_choice_history from public, anon, authenticated;
grant select on public.mobile_choice_history to service_role;

create function public.record_mobile_choices() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  purpose text;
  allowed boolean;
  field text;
  previous jsonb;
begin
  if tg_op = 'UPDATE' then previous := old.mobile_choices; end if;
  if new.mobile_choices is null and previous is null then return new; end if;
  foreach purpose in array array['ai','research','weekend'] loop
    allowed := coalesce((new.mobile_choices->>purpose)::boolean, false);
    field := case purpose when 'ai' then 'gemini_consent_at'
      when 'research' then 'city_intel_consent_at' else 'casl_push_consent_at' end;
    if (previous->>purpose)::boolean is distinct from allowed then
      insert into public.mobile_choice_history(user_id,purpose,allowed,notice_version)
        values (new.user_id,purpose,allowed,'2026-12-19');
      new.metadata := new.metadata || jsonb_build_object(field,case when allowed then now() end);
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.record_mobile_choices() from public, anon, authenticated;
create trigger mobile_choices_log before insert or update of mobile_choices on public.user_onboarding_profiles
for each row execute function public.record_mobile_choices();

-- Never return the date of birth to an edge handler. Check the current choice
-- on every request, including older clients and already issued access tokens.
create function public.mobile_privacy_for(p_user uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object(
    'adult', completed_at is not null and date_of_birth >= date '1900-01-01'
      and date_of_birth <= (now() at time zone 'UTC')::date - interval '18 years',
    'ai', mobile_choices->'ai' = 'true'::jsonb,
    'research', mobile_choices->'research' = 'true'::jsonb,
    'weekend', mobile_choices->'weekend' = 'true'::jsonb)
  from public.user_onboarding_profiles where user_id=p_user;
$$;
revoke all on function public.mobile_privacy_for(uuid) from public,anon,authenticated;
grant execute on function public.mobile_privacy_for(uuid) to service_role;

update storage.buckets set public=false where id='profile-photos';
drop policy if exists "users read profile photos" on storage.objects;
create policy "read own profile photo" on storage.objects for select to authenticated
using (bucket_id='profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);
comment on column public.user_onboarding_profiles.profile_photo_url is
  'Private avatar object path. Older public URLs are resolved as owner-only paths by the native app.';
notify pgrst,'reload schema';

-- Report only the reply reference and reason, never a second copy of a conversation.
create table public.mobile_reply_reports (
  user_id uuid not null references auth.users on delete cascade,
  reply_id text not null check(length(reply_id) between 1 and 128),
  reason text not null check(reason in ('unsafe','incorrect','other')),
  reported_at timestamptz not null default now(),
  primary key(user_id,reply_id)
);
alter table public.mobile_reply_reports enable row level security;
revoke all on public.mobile_reply_reports from public,anon,authenticated;
grant insert(user_id,reply_id,reason) on public.mobile_reply_reports to authenticated;
grant select,delete on public.mobile_reply_reports to service_role;
create policy "report own reply" on public.mobile_reply_reports for insert to authenticated
  with check (user_id=auth.uid());
