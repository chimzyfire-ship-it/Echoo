const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const path = require('node:path');
test('calendar isolates members, blocks inactive access, filters published events and removes orphan plans', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const a = '00000000-0000-4000-a000-000000000001',
    b = '00000000-0000-4000-a000-000000000002';
  await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid')::uuid $$;
 grant usage on schema auth to authenticated;
 create function public.my_mobile_access() returns jsonb language sql as $$ select jsonb_build_object('active',current_setting('app.active')::boolean) $$;
 create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now();return new;end $$;
 create table ticketed_events(id uuid,title text,venue_name text,city text,starts_at timestamptz,ends_at timestamptz,latitude float8,longitude float8,country_code text,status text);
 create table ticket_orders(event_id uuid,user_id uuid,status text);
 create table location_entities(id uuid,title text,metadata jsonb,city text,starts_at timestamptz,ends_at timestamptz,latitude float8,longitude float8,country_code text,status text,entity_type text);
 insert into ticketed_events values ('${a}','Show','Club','London',now(),null,51,0,'GB','published'),('${b}','Draft','Club','London',now(),null,51,0,'GB','draft');
 insert into ticket_orders values ('${a}','${a}','confirmed');`);
  await db.exec(
    readFileSync(path.join(__dirname, '../../supabase/migrations/202612150001_member_calendar.sql'), 'utf8'),
  );
  const rows = async (sql) => (await db.query(sql)).rows;
  const insert =
    "insert into calendar_entries(id,title,kind,starts_at,minutes) values ('abc','Lunch','Personal',now(),60)";
  await db.exec(`set role authenticated;set app.uid='${a}';set app.active='true';` + insert);
  assert.equal((await rows('select * from calendar_tickets()')).length, 1);
  assert.equal(
    (await rows("select * from calendar_city('london','GB',now()-interval '1 day',now()+interval '1 day')"))
      .length,
    1,
  );
  await db.exec('update calendar_entries set minutes=45');
  await db.exec(`set app.uid='${b}'`);
  assert.equal((await rows('select * from calendar_entries')).length, 0);
  assert.equal((await rows('select * from calendar_tickets()')).length, 0);
  await db.exec('delete from calendar_entries');
  await assert.rejects(
    db.exec(
      `insert into calendar_entries(user_id,id,title,kind,starts_at,minutes) values ('${a}','def','Lunch','Personal',now(),60)`,
    ),
  );
  await db.exec(`set app.uid='${a}';set app.active='false'`);
  assert.equal((await rows('select * from calendar_entries')).length, 0);
  await assert.rejects(db.exec(insert.replace('abc', 'def')));
  await db.exec('set role anon');
  await assert.rejects(db.exec('select * from calendar_entries'));
  await db.exec('reset role');
  assert.equal((await rows('select minutes from calendar_entries'))[0].minutes, 45);
  await db.exec('delete from auth.users');
  assert.equal((await rows('select * from calendar_entries')).length, 0);
});
