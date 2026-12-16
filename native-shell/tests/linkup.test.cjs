const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const read = (f) => readFileSync(path.join(__dirname, f), 'utf8');
function load(name) {
  const out = {};
  const code = ts.transpileModule(read(name), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', 'require', code)(out, () => ({}));
  return out;
}
test('venue checks require fresh precise proximity and public categories', () => {
  const v = load('../../supabase/functions/linkup-presence/venue.ts'),
    now = Date.now();
  const fix = { latitude: 53.5, longitude: -113.5, timestamp: now, accuracy: 10 };
  assert.ok(v.fresh(fix, now) && v.nearby(fix, fix));
  assert.ok(!v.nearby(fix, { ...fix, latitude: 53.502 }));
  for (const change of [{ timestamp: now - 100000 }, { accuracy: null }, { accuracy: 80 }, { longitude: 181 }])
    assert.ok(!v.fresh({ ...fix, ...change }, now));
  assert.ok(v.publicVenue(['coffee_shop']));
  assert.ok(!v.publicVenue(['restaurant', 'hospital']));
  assert.ok(!v.publicVenue(['residential_building']));
});
test('native venue picker, birthday boundaries and expiry', () => {
  const u = load('../src/services/linkup.ts'),
    now = Date.parse('2026-01-01');
  const p = { id: 'google:abc', type: 'place' };
  assert.deepEqual(
    u.venues([
      {
        all: { items: [p] },
        nearby: { items: [p] },
        recommended: { items: [{ ...p, type: 'event', id: 'google:xyz' }] },
      },
    ]),
    [p],
  );
  assert.ok(u.adult('2008-01-01', new Date(now)));
  assert.ok(!u.adult('2008-01-02', new Date(now)));
  const live = { expiresAt: '2026-01-02' },
    dead = { expiresAt: '2026-01-01' };
  const state = u.current(
    {
      mode: 'active',
      presence: dead,
      items: [live, { ...live, conversationId: 'ok' }, { ...dead, conversationId: 'old' }],
    },
    now,
  );
  assert.equal(state.intros.length, 0);
  assert.equal(state.chats.length, 1);
  assert.equal(state.presence, null);
});
test('mutual chat, leave, blocked pair isolation, expiry, RLS and rematch suppression', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const dir = path.join(__dirname, '../../supabase/migrations');
  const migration = (id) =>
    readFileSync(
      path.join(
        dir,
        readdirSync(dir).find((f) => f.startsWith(id)),
      ),
      'utf8',
    );
  const rows = async (s) => (await db.query(s)).rows;
  const [a, b, c, d] = [1, 2, 3, 4].map((n) => '00000000-0000-4000-a000-00000000000' + n);
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'),('${b}'),('${c}'),('${d}');
 create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid')::uuid $$;
 grant usage on schema auth to authenticated;
 create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now();return new;end $$;
 create function public.mobile_access_for(uuid) returns jsonb language sql as $$ select '{"active":true}'::jsonb $$;
 create function public.my_mobile_access() returns jsonb language sql as $$ select public.mobile_access_for(auth.uid()) $$;
 create table canonical_places(id uuid primary key,name text);
 create table user_onboarding_profiles(user_id uuid primary key,display_name text,username text,linkup_status text,date_of_birth date,completed_at timestamptz,bio text,profile_photo_url text);
 insert into user_onboarding_profiles select id,'Member','user','active','1996-01-02',now(),'bio','photo' from auth.users;
 create function public.linkup_peer_profile(uuid) returns text language sql as $$select 'member'$$;`);
  for (const i of [
    '202608070001',
    '202608070002',
    '202608070003',
    '202608070004',
    '202608070005',
    '202608120001',
    '202612160002',
  ])
    await db.exec(migration(i).split('alter table public.linkup_matches replica identity')[0]);
  const call = async (expr) => (await rows('select ' + expr + ' as value'))[0].value;
  const session = async (u) => (await call(`linkup_session('${u}','google:abc',null,60)`)).id;
  const [x, y, z, w] = await Promise.all([a, b, c, d].map(session));
  assert.equal(await session(a), x);
  await assert.rejects(call(`linkup_session('${a}','google:def',null,60)`), /Leave/);
  const pair = async (id) => call(`linkup_introduce('${x}','${id}',60,array['shared_style'])`);
  const inbox = async (user) => call(`linkup_inbox('${user}')`);
  const decide = (u, m, r = 'accepted') => call(`linkup_decide('${u}','${m}','${r}')`);
  for (const [id, user] of [
    [y, b],
    [z, c],
  ]) {
    assert.ok(await pair(id));
    assert.equal(await pair(id), false);
    const mid = (await inbox(user)).items[0].matchId;
    await assert.rejects(decide(d, mid));
    assert.equal(await decide(a, mid), 'pending');
    assert.equal(await decide(user, mid), 'accepted');
    assert.equal(await decide(user, mid), 'accepted');
  }
  const chat = (await inbox(b)).items[0].conversationId;
  await db.exec(`set role authenticated;set app.uid='${a}';`);
  const send = `insert into linkup_messages(conversation_id,sender_id,body) values ('${chat}','${a}','hi')`;
  await db.exec(send);
  assert.equal((await rows('select * from linkup_messages')).length, 1);
  await db.exec(`set app.uid='${c}'`);
  assert.equal((await rows('select * from linkup_messages')).length, 0);
  await assert.rejects(inbox(a), /permission denied/);
  await db.exec(`reset role;insert into linkup_blocks(user_a,user_b) values ('${a}','${b}');`);
  assert.equal((await inbox(a)).items.length, 1);
  assert.equal((await inbox(b)).items.length, 0);
  await db.exec(`set role authenticated;set app.uid='${a}';`);
  await assert.rejects(db.exec(send));
  await db.exec('reset role');
  assert.ok(await pair(w));
  await call(`linkup_session('${a}',null,null,null)`);
  assert.equal((await inbox(d)).items.length, 0);
  assert.equal((await inbox(a)).items.length, 1);
  await db.exec(
    "update linkup_conversations set created_at=now()-interval '2 days',expires_at=now()-interval '1 day'",
  );
  assert.equal((await inbox(a)).items.length, 0);
});

test('snapshot refresh retries transient failures only and keeps server details private', () => {
  const { refreshFailure } = load('../src/services/linkup.ts');
  for (const status of [401, 402, 403, 429]) {
    assert.equal(refreshFailure({ status }).retry, false);
  }
  const unavailable = refreshFailure({ status: 503, message: 'private detail' });
  assert.equal(unavailable.retry, true);
  assert.match(unavailable.message, /503/);
  assert.doesNotMatch(unavailable.message, /private detail/);
  assert.equal(refreshFailure({ name: 'RequestTimeoutError' }).retry, true);
  assert.equal(refreshFailure({ name: 'OfflineError' }).retry, false);
  assert.equal(refreshFailure({ name: 'InvalidInbox' }).retry, false);
});
