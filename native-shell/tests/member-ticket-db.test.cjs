const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
let db;
const A='11111111-1111-4111-8111-111111111111', B='22222222-2222-4222-8222-222222222222';
const EVENT='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', TIER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const sql = name => readFileSync(path.join(__dirname,'../../supabase/migrations',name),'utf8');
const role = async name => db.exec(`reset role; set role ${name}`);
before(async()=> {
 const { PGlite }=await import('@electric-sql/pglite'); db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; grant usage on schema public,auth to anon,authenticated,service_role;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 insert into auth.users values('${A}','a@example.invalid',now()),('${B}','b@example.invalid',now());
 create table public.location_entities(id uuid primary key);
 create table public.user_onboarding_profiles(user_id uuid,username text,email text);
 insert into public.user_onboarding_profiles values('${A}','alice','forged@example.invalid');
 create function public.touch_updated_at() returns trigger language plpgsql as $$ begin return new; end $$;
 `);
 await db.exec(sql('202606210001_ticketing_platform.sql'));
 await db.exec(sql('202606210004_ticket_operations.sql'));
 await db.exec(sql('202606260004_verification_hardening.sql').slice(sql('202606260004_verification_hardening.sql').indexOf('create or replace function public.confirm_ticket_order')));
 await db.exec('grant all on all tables in schema public to anon,authenticated,service_role; grant execute on all functions in schema public to anon,authenticated,service_role');
 await db.exec(sql('202612150002_mobile_member_tickets.sql'));
 await db.exec(`insert into public.ticketed_events(id,title,venue_name,city,province,latitude,longitude,starts_at,status) values('${EVENT}','Test','Test','Toronto','ON',43,-79,now(),'published');
 insert into public.ticket_tiers(id,event_id,name,capacity,remaining_quantity) values('${TIER}','${EVENT}','Free',100,100);
`);
});
after(async()=>db?.close());
test('only the service can access ticket orders or invoke ticket functions', async () => {
 for (const name of ['anon', 'authenticated']) {
  await role(name);
  await assert.rejects(db.query('select * from public.ticket_orders'), /permission denied/);
  for (const fn of ['confirm_ticket_order(uuid,boolean)', 'reserve_ticket_order(uuid,uuid,integer,text,text,text,text)',
    'consume_security_limit(text,integer,integer)', 'reserve_member_ticket_order(uuid,uuid,uuid,integer,text)']) {
   const result = await db.query("select has_function_privilege(current_user,$1,'EXECUTE') ok", [fn]);
   assert.equal(result.rows[0].ok, false);
  }
 }
});
test('service reservation assigns immutable account identity, confirms free tickets, and caps inventory per account',async()=>{
 await role('service_role');
 const reserve=async quantity=>(await db.query('select public.reserve_member_ticket_order($1,$2,$3,$4,$5) result',[A,EVENT,TIER,quantity,'<img src=x onerror=alert(1)>'])).rows[0].result;
 const result=await reserve(7);
 assert.equal(result.confirmed.tickets.length,7);
 assert.equal(result.confirmed.order.user_id,A);
 assert.equal(result.confirmed.order.buyer_email,'a@example.invalid');
 await assert.rejects(reserve(4),/Ticket limit reached/);
 await reserve(3);
 await assert.rejects(reserve(1),/Ticket limit reached/);
 const remaining=(await db.query('select remaining_quantity from public.ticket_tiers where id=$1',[TIER])).rows[0].remaining_quantity;
 assert.equal(remaining,90);
});
test('paid ticket confirmation requires force on server; rate counters reject overflow and recover after expiry',async()=>{
 await role('service_role');
 await db.query('update public.ticket_tiers set price_cents=500 where id=$1',[TIER]);
 const result=(await db.query('select public.reserve_member_ticket_order($1,$2,$3,1,null) result',[B,EVENT,TIER])).rows[0].result;
 assert.equal(result.confirmed,undefined);
 await assert.rejects(db.query('select public.confirm_ticket_order($1,false)',[result.order.id]),/Paid orders require/);
 const use=async()=>(await db.query("select public.consume_security_limit('test',2,60) ok")).rows[0].ok;
 assert.equal(await use(),true);assert.equal(await use(),true);assert.equal(await use(),false);
 await db.query("update public.security_request_limits set window_started_at=now()-interval '2 minutes' where bucket='test'");
 assert.equal(await use(),true);
});
