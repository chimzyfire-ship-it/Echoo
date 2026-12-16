begin;

-- Provider-only listings have no canonical UUID. Keep the stable identifier,
-- never a device fix, in the same namespace for both sides of an introduction.
alter table public.linkup_presence alter column place_id drop not null, add column venue_key text;
alter table public.linkup_matches alter column place_id drop not null, add column venue_key text;
update public.linkup_presence set venue_key=place_id::text;
update public.linkup_matches set venue_key=place_id::text;
alter table public.linkup_presence alter column venue_key set not null;
alter table public.linkup_matches alter column venue_key set not null;
-- Legacy check-ins had no proximity validation. Require fresh consent at cutover.
update public.linkup_presence set status='ended' where status='active';
update public.linkup_matches set status='expired',ended_at=now() where status='pending';
create unique index linkup_one_active_session on public.linkup_presence(user_id) where status='active';
create index linkup_here on public.linkup_presence(venue_key,arrived_at) where status='active';

-- Service-only operations. The Edge handlers authenticate and check entitlement.
create function public.linkup_session(p_user uuid,p_venue text,p_place uuid,p_minutes int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  s public.linkup_presence%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,1));
  select * into s from public.linkup_presence where user_id=p_user and status='active' for update;
  if p_venue is not null and s.expires_at>now() then
    if s.venue_key=p_venue then return jsonb_build_object('id',s.id,'expiresAt',s.expires_at); end if;
    raise exception 'Leave your current venue first';
  end if;
  update public.linkup_presence set status='ended' where id=s.id;
  update public.linkup_matches m set status='ended',ended_at=now()
    where m.status='pending' and exists(select 1 from public.linkup_match_members x where x.match_id=m.id and x.user_id=p_user);
  if p_venue is null then return '{}'::jsonb; end if;
  if p_minutes is null or p_minutes not in (30,60,120) then raise exception 'Invalid duration'; end if;
  insert into public.linkup_presence(user_id,place_id,venue_key,expires_at)
    values(p_user,p_place,p_venue,now()+make_interval(mins=>p_minutes)) returning * into s;
  return jsonb_build_object('id',s.id,'expiresAt',s.expires_at);
end $$;

create function public.linkup_introduce(p_first uuid,p_second uuid,p_affinity int,p_tags text[])
returns boolean language plpgsql security definer set search_path='' as $$
declare
  a public.linkup_presence%rowtype;
  b public.linkup_presence%rowtype;
  mid uuid;
begin
  -- Stable lock order prevents concurrent check-ins creating two proposals.
  perform 1 from public.linkup_presence where id in (p_first,p_second) order by id for update;
  select * into a from public.linkup_presence where id=p_first and status='active' and expires_at>now();
  select * into b from public.linkup_presence where id=p_second and status='active' and expires_at>now();
  if a.id is null or b.id is null or a.user_id=b.user_id or a.venue_key<>b.venue_key then return false; end if;
  if exists(select 1 from public.linkup_blocks where user_a=least(a.user_id,b.user_id) and user_b=greatest(a.user_id,b.user_id))
    or exists(select 1 from public.linkup_match_members x join public.linkup_match_members y using(match_id)
      where x.user_id=a.user_id and y.user_id=b.user_id and x.created_at>now()-interval '7 days')
    or (select count(*) from public.user_onboarding_profiles p where p.user_id in (a.user_id,b.user_id)
      and p.linkup_status='active' and p.completed_at is not null and p.date_of_birth<=current_date-interval '18 years'
      and nullif(trim(p.bio),'') is not null and nullif(trim(p.profile_photo_url),'') is not null
      and (public.mobile_access_for(p.user_id)->>'active')::boolean)<>2 then return false; end if;
  insert into public.linkup_matches(venue_key,place_id,affinity,reason_tags,expires_at)
    values(a.venue_key,a.place_id,p_affinity,p_tags,least(a.expires_at,b.expires_at,now()+interval '10 minutes'))
    returning id into mid;
  insert into public.linkup_match_members(match_id,user_id) values(mid,a.user_id),(mid,b.user_id);
  return true;
end $$;

create function public.linkup_decide(p_user uuid,p_match uuid,p_choice text)
returns text language plpgsql security definer set search_path='' as $$
declare m public.linkup_matches%rowtype; peer uuid;
begin
  select * into strict m from public.linkup_matches where id=p_match for update;
  select y.user_id into strict peer from public.linkup_match_members x join public.linkup_match_members y using(match_id)
    where x.match_id=p_match and x.user_id=p_user and y.user_id<>p_user;
  if p_choice='end' and m.status in ('accepted','pending') then
    update public.linkup_matches set status='ended',ended_at=now() where id=p_match;
    return 'ended';
  end if;
  if m.status<>'pending' then return m.status::text; end if;
  if p_choice='declined' then
    update public.linkup_match_members set response='declined',responded_at=now() where match_id=p_match and user_id=p_user;
    update public.linkup_matches set status='declined',ended_at=now() where id=p_match;
    return 'declined';
  end if;
  if p_choice is distinct from 'accepted' then raise exception 'Invalid response'; end if;
  if m.expires_at<=now() or exists(select 1 from public.linkup_blocks where user_a=least(p_user,peer) and user_b=greatest(p_user,peer))
    or (select count(*) from public.linkup_presence s join public.user_onboarding_profiles p using(user_id)
      where s.user_id in (p_user,peer) and s.venue_key=m.venue_key and s.status='active' and s.expires_at>now()
      and p.linkup_status='active' and p.date_of_birth<=current_date-interval '18 years'
      and (public.mobile_access_for(p.user_id)->>'active')::boolean)<>2 then
    update public.linkup_matches set status='expired',ended_at=now() where id=p_match;
    return 'expired';
  end if;
  update public.linkup_match_members set response='accepted',responded_at=now() where match_id=p_match and user_id=p_user;
  if (select count(*) from public.linkup_match_members where match_id=p_match and response='accepted')=2 then
    update public.linkup_matches set status='accepted' where id=p_match;
    insert into public.linkup_conversations(match_id,expires_at) values(p_match,now()+interval '24 hours');
    return 'accepted';
  end if;
  return 'pending';
end $$;

-- Blocking must never close the caller's unrelated conversations.
create function public.linkup_close_pair() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.linkup_matches m set status='ended',ended_at=now()
  where m.status in ('pending','accepted') and exists(
    select 1 from public.linkup_match_members x join public.linkup_match_members y using(match_id)
    where x.match_id=m.id and x.user_id=new.user_a and y.user_id=new.user_b);
  return new;
end $$;
create trigger linkup_close_pair after insert or update on public.linkup_blocks for each row execute function public.linkup_close_pair();

-- A single bounded snapshot replaces a sequence of network calls per peer.
create function public.linkup_inbox(p_user uuid) returns jsonb language sql stable security definer set search_path='' as $$
  with visible as (
    select m.id, m.status, m.reason_tags, mine.response, c.id as conversation_id,
      case when m.status='accepted' then c.expires_at else m.expires_at end as deadline,
      p.user_id,coalesce(nullif(p.display_name,''),p.username,'Member') as label,p.profile_photo_url,p.bio
    from public.linkup_match_members mine
    join public.linkup_matches m on m.id=mine.match_id
    join public.linkup_match_members other on other.match_id=m.id and other.user_id<>mine.user_id
    join public.user_onboarding_profiles p on p.user_id=other.user_id
    left join public.linkup_conversations c on c.match_id=m.id
    where mine.user_id=p_user and ((m.status='pending' and m.expires_at>now() and p.linkup_status='active')
      or (m.status='accepted' and c.expires_at>now()))
      and not exists(select 1 from public.linkup_blocks where user_a=least(mine.user_id,other.user_id)
        and user_b=greatest(mine.user_id,other.user_id))
    order by m.created_at desc limit 100
  )
  select jsonb_build_object(
    'mode',(select linkup_status from public.user_onboarding_profiles where user_id=p_user),
    'presence',(select jsonb_build_object('id',s.id,'placeId',s.venue_key,'placeName',p.name,'expiresAt',s.expires_at)
      from public.linkup_presence s left join public.canonical_places p on p.id=s.place_id
      where s.user_id=p_user and s.status='active' and s.expires_at>now()),
    'items',coalesce((select jsonb_agg(jsonb_build_object('matchId',id,'conversationId',conversation_id,
      'expiresAt',deadline,'waiting',response='accepted','reasonTags',reason_tags,
      'peer',jsonb_build_object('userId',user_id,'displayName',label,'photoUrl',profile_photo_url,'bio',bio)))
      from visible),'[]'::jsonb))
$$;

revoke all on function public.linkup_close_pair(),public.linkup_session(uuid,text,uuid,int),
 public.linkup_introduce(uuid,uuid,int,text[]),public.linkup_decide(uuid,uuid,text),public.linkup_inbox(uuid)
 from public,anon,authenticated;
grant execute on function public.linkup_session(uuid,text,uuid,int),public.linkup_introduce(uuid,uuid,int,text[]),
 public.linkup_decide(uuid,uuid,text),public.linkup_inbox(uuid) to service_role;

-- Resolve membership without recursively reading the same table under RLS.
create function public.linkup_visible(mid uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.linkup_match_members x join public.linkup_matches m on m.id=x.match_id
    join public.linkup_match_members y on y.match_id=m.id and y.user_id<>x.user_id
    left join public.linkup_conversations c on c.match_id=m.id
    where x.match_id=mid and x.user_id=auth.uid()
      and ((m.status='pending' and m.expires_at>now()) or (m.status='accepted' and c.expires_at>now()))
      and not exists(select 1 from public.linkup_blocks where user_a=least(x.user_id,y.user_id) and user_b=greatest(x.user_id,y.user_id))
      and (public.my_mobile_access()->>'active')::boolean)
$$;
revoke all on function public.linkup_visible(uuid) from public,anon;
grant execute on function public.linkup_visible(uuid) to authenticated;
drop policy if exists "members read own linkup match members" on public.linkup_match_members;
create policy "members read own linkup match members" on public.linkup_match_members for select to authenticated
using(public.linkup_visible(match_id));

create or replace function public.user_is_linkup_conversation_member(conv_id uuid,member uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
  select member=auth.uid() and exists(select 1 from public.linkup_conversations c
    join public.linkup_matches m on m.id=c.match_id where c.id=conv_id and m.status='accepted'
    and c.expires_at>now() and public.linkup_visible(c.match_id))
$$;
revoke all on function public.user_is_linkup_conversation_member(uuid,uuid) from public,anon;
grant execute on function public.user_is_linkup_conversation_member(uuid,uuid) to authenticated;
-- The native inbox already supplies the permitted profile fields.
revoke execute on function public.linkup_peer_profile(uuid) from public,anon,authenticated;
grant select on public.linkup_conversations,public.linkup_messages to authenticated;
grant insert on public.linkup_messages to authenticated;
notify pgrst,'reload schema';
commit;
