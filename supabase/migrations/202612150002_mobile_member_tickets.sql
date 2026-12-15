-- Never assign legacy tickets to accounts based solely on an unverified buyer email.
alter table public.ticket_orders add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists ticket_orders_user_idx on public.ticket_orders(user_id,created_at desc);

-- One stable, bounded counter per server-selected identity. No client table access.
create table if not exists public.security_request_limits (
  bucket text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0
);
alter table public.security_request_limits enable row level security;
revoke all on public.security_request_limits from public,anon,authenticated;
grant all on public.security_request_limits to service_role;
create or replace function public.consume_security_limit(p_bucket text,p_limit integer,p_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_allowed boolean;
begin
  if p_limit < 1 or p_seconds < 1 or length(p_bucket) > 200 then return false; end if;
  insert into public.security_request_limits as limits(bucket,attempts) values(p_bucket,1)
  on conflict(bucket) do update set
    attempts=case when limits.window_started_at <= now()-make_interval(secs=>p_seconds) then 1 else limits.attempts+1 end,
    window_started_at=case when limits.window_started_at <= now()-make_interval(secs=>p_seconds) then now() else limits.window_started_at end
  where limits.window_started_at <= now()-make_interval(secs=>p_seconds) or limits.attempts < p_limit
  returning true into v_allowed;
  return coalesce(v_allowed,false);
end;
$$;
revoke all on function public.consume_security_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.consume_security_limit(text,integer,integer) to service_role;

create or replace function public.reserve_member_ticket_order(p_user_id uuid,p_event_id uuid,p_tier_id uuid,p_quantity integer,p_buyer_name text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_email text; v_result jsonb; v_existing integer;
begin
  select email into v_email from auth.users where id=p_user_id and email_confirmed_at is not null;
  if v_email is null then raise exception 'A verified account is required.'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 10 or length(coalesce(p_buyer_name,'')) > 120 then
    raise exception 'Invalid reservation.';
  end if;
  -- Serializes concurrent reservations for this member across all events.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  select coalesce(sum(o.quantity),0) into v_existing from public.ticket_orders o
  left join public.ticket_holds h on h.id=o.hold_id
  where o.user_id=p_user_id and o.event_id=p_event_id
    and (o.status='confirmed' or (o.status='pending' and h.status='active' and h.expires_at > now()));
  if v_existing + p_quantity > 10 then raise exception 'Ticket limit reached for this event.'; end if;
  v_result := public.reserve_ticket_order(p_event_id,p_tier_id,p_quantity,v_email,p_buyer_name,null,'manual');
  update public.ticket_orders set user_id=p_user_id where id=(v_result->'order'->>'id')::uuid;
  if (v_result->'order'->>'total_cents')::integer=0 then
    v_result := v_result || jsonb_build_object('confirmed',public.confirm_ticket_order((v_result->'order'->>'id')::uuid,false));
  end if;
  return v_result;
end;
$$;
revoke all on function public.reserve_member_ticket_order(uuid,uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.reserve_member_ticket_order(uuid,uuid,uuid,integer,text) to service_role;

-- Reservations and confirmations are performed by authenticated Edge handlers.
revoke all on public.ticket_orders,public.ticket_items,public.ticket_holds,
 public.payment_attempts,public.ticket_checkin_logs from public,anon,authenticated;
grant all on public.ticket_orders,public.ticket_items,public.ticket_holds,
 public.payment_attempts,public.ticket_checkin_logs to service_role;
revoke all on function public.confirm_ticket_order(uuid,boolean),
 public.reserve_ticket_order(uuid,uuid,integer,text,text,text,text),
 public.release_expired_ticket_holds() from public,anon,authenticated;
grant execute on function public.confirm_ticket_order(uuid,boolean),
 public.reserve_ticket_order(uuid,uuid,integer,text,text,text,text),
 public.release_expired_ticket_holds() to service_role;
