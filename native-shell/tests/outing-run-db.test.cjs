const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const sql = (name) => readFileSync(path.join(__dirname, '../../supabase/migrations/' + name + '.sql'), 'utf8');
test('outings enforce stop ownership, local-day uniqueness and idempotent receipts. Likes expose only totals', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const user = '00000000-0000-4000-a000-000000000001',
    other = '00000000-0000-4000-a000-000000000002';
  const rows = async (s) => (await db.query(s)).rows;
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${user}'),('${other}');
    create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid')::uuid $$;
    grant usage on schema auth to authenticated;
    create function public.my_mobile_access() returns jsonb language sql as $$ select jsonb_build_object('active',current_setting('app.active')::boolean) $$;
    create table canonical_places(id uuid primary key,google_place_id text);
    insert into canonical_places values ('${user}','PlaceA');`);
  await db.exec(sql('202609080001_outing_city_scores'));
  await db.exec(sql('202612150003_native_place_reactions'));
  await db.exec(`insert into outing_city_scores(user_id,city_key,city_name,points,visit_count) values ('${user}','CA:ON:toronto','Toronto',10,1);
    insert into outing_verified_visits(user_id,place_id,city_key,local_day) values ('${user}','${user}','CA:ON:toronto',(now() at time zone 'America/Toronto')::date);`);
  await db.exec(sql('202612160001_native_outings'));
  await db.exec(`insert into member_outing_runs(id,user_id,stops) values ('${user}','${user}',array['google:PlaceA','google:PlaceB']),('${other}','${user}',array['google:PlaceB']);
    insert into member_place_reactions(user_id,kind,place_id) values ('${user}','liked','a'),('${other}','liked','a'),('${other}','saved','a'),('${user}','saved','b');`);
  const visit = (id, index) =>
    `select record_outing_visit('${user}','${id}',${index},'google:PlaceB','google:PlaceB',null,'GB','England','London',null,60) as receipt`;
  await db.exec(`set role authenticated;set app.uid='${user}';set app.active='true';`);
  await assert.rejects(rows(visit(user, 1)), /permission denied/);
  await assert.rejects(rows('select * from member_outing_runs'), /permission denied/);
  await assert.rejects(rows('select verify_outing_arrival(null,null,null,null,null)'), /permission denied/);
  assert.equal((await rows('select * from member_place_reactions')).length, 2);
  assert.deepEqual(await rows("select * from place_like_counts(array['a','a','b'])"), [
    { place_id: 'a', like_count: 2 },
  ]);
  await db.exec("delete from member_place_reactions where kind='liked'");
  assert.equal((await rows("select * from place_like_counts(array['a'])"))[0].like_count, 1);
  await db.exec("set app.active='false'");
  await assert.rejects(rows("select * from place_like_counts(array['a'])"), /Membership required/);
  await db.exec('reset role;set role service_role');
  await assert.rejects(rows(visit(user, 0)), /Invalid stop/);
  await assert.rejects(rows(visit(user, 1).replace(user, other)), /no rows/);
  const prior = await rows(
    `select record_outing_visit('${user}','${user}',0,'google:PlaceA','google:PlaceA',null,'CA','ON','Toronto','America/Toronto',null) as receipt`,
  );
  assert.equal(prior[0].receipt.awardedPoints, 0);
  const first = await rows(visit(user, 1));
  assert.equal(first[0].receipt.awardedPoints, 10);
  assert.deepEqual(first, await rows(visit(user, 1)));
  assert.equal((await rows(visit(other, 0)))[0].receipt.awardedPoints, 0);
  await db.exec('reset role');
  assert.deepEqual(await rows("select points,visit_count from outing_city_scores where city_name='London'"), [
    { points: 10, visit_count: 1 },
  ]);
  assert.equal(
    (
      await rows(
        "select local_day=((now() at time zone 'UTC')+interval '1 hour')::date as ok from outing_verified_visits where venue_key='google:PlaceB'",
      )
    )[0].ok,
    true,
  );
});
