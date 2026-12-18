-- Only future first completions get a guided tour. Existing enrolments (even
-- unclaimed ones) retain NULL, and old clients can still use the original RPC.
alter table public.first_use_walkthroughs
  add column guided_chapter smallint check (guided_chapter between 0 and 7),
  add column guided_result text check (guided_result in ('finished', 'cancelled')),
  add column guided_ended_at timestamptz;
alter table public.first_use_walkthroughs alter column guided_chapter set default 0;

-- -1 means no automatic tour. A late checkpoint from another device cannot
-- move a member backwards, reopen a tour, or finish a different user's tour.
create function public.native_walkthrough_progress(
  p_user_id uuid, p_chapter integer default null, p_result text default null
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  chapter integer;
begin
  if auth.uid() is null or auth.uid() is distinct from p_user_id then
    raise insufficient_privilege;
  end if;
  if p_chapter not between 0 and 7 or p_result not in ('finished','cancelled') then
    raise invalid_parameter_value;
  end if;
  update public.first_use_walkthroughs
     set started_at = coalesce(started_at, now()),
         guided_chapter = greatest(guided_chapter, p_chapter),
         guided_result = p_result,
         guided_ended_at = case when p_result is not null then now() end
   where user_id = auth.uid() and guided_chapter is not null and guided_result is null
     and (started_at is null or guided_chapter < p_chapter or p_result is not null);

  select guided_chapter into chapter from public.first_use_walkthroughs
   where user_id = auth.uid() and guided_result is null;
  return coalesce(chapter, -1);
end;
$$;
revoke all on function public.native_walkthrough_progress(uuid,integer,text) from public, anon;
grant execute on function public.native_walkthrough_progress(uuid,integer,text) to authenticated;
