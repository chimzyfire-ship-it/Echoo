const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');
const path = require('node:path');
function load(name, deps = {}) {
  const out = {};
  const js = ts.transpileModule(readFileSync(path.join(__dirname, name), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', 'require', js)(out, (id) => deps[id]);
  return out;
}
const checks = load('../../supabase/functions/outing-visit/checks.ts');
const stop = {
  name: 'Blue Door',
  category: 'Cafe',
  placeId: 'google:PlaceB',
  latitude: 51.5,
  longitude: -0.1,
  address: 'London',
  budget: 'Budget · £50',
};
const entry = {
  title: 'London walk',
  stops: [stop, { ...stop, name: 'Theatre', placeId: 'google:PlaceC', category: 'Theatre' }],
};
function mock(opts = {}) {
  const disk = opts.disk || new Map(),
    calls = [];
  let user = 'a',
    counter = 0;
  const run = load('../src/services/outing-run.ts', {
    'expo-crypto': { randomUUID: () => String(++counter) },
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: { getItem: async (k) => disk.get(k), setItem: async (k, v) => disk.set(k, v) },
    },
    './supabase': {
      supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: user } } } }) } },
    },
    './device-location': {
      deviceLocation: async (options) => {
        calls.push('location');
        assert.ok(options.precise);
        if (opts.denied) throw new Error('not granted');
        return {
          coords: { latitude: 51.5, longitude: -0.1, accuracy: 10 },
          timestamp: Date.now(),
          mocked: opts.mocked,
        };
      },
    },
    './api': {
      edgeRequest: async (name, { body }) => {
        assert.equal(name, 'outing-visit');
        calls.push(body);
        if (opts.offline) throw Error('offline');
        if (body.action === 'start') return { ok: true };
        if (opts.fail) throw Error('timeout');
        return { visitId: 'receipt', awardedPoints: 10, arrivedAt: new Date().toISOString(), city: 'London' };
      },
    },
  });
  return { ...run, calls, disk, change: () => (user = 'b') };
}
test('start before routing, restart, single foreground check, double taps, automatic private recap', async () => {
  const first = mock();
  const { active } = await first.startRun('a', entry);
  assert.deepEqual(first.calls[0].stops, ['google:PlaceB', 'google:PlaceC']);
  assert.equal(first.calls.length, 1);
  assert.match(first.routeUrl(stop), /destination=51.5,-0.1&destination_place_id=PlaceB/);
  await assert.rejects(first.startRun('a', entry), /current outing/);
  const s = mock({ disk: first.disk });
  assert.equal((await s.readJournal('a')).active.id, active.id);
  const jobs = await Promise.allSettled([
    s.stepRun('a', active.id, 0, 'verify'),
    s.stepRun('a', active.id, 0, 'manual'),
  ]);
  assert.deepEqual(
    jobs.map((j) => j.status),
    ['fulfilled', 'rejected'],
  );
  assert.deepEqual(Object.keys(s.calls[2]).sort(), ['action', 'fix', 'id', 'index', 'owner']);
  assert.deepEqual(Object.keys(s.calls[2].fix).sort(), ['accuracy', 'latitude', 'longitude', 'timestamp']);
  await assert.rejects(s.stepRun('a', active.id, 0, 'skip'), /changed/);
  const done = await s.stepRun('a', active.id, 1, 'manual');
  assert.equal(done.active, undefined);
  assert.equal(done.history[0].budget, 'Budget · £50');
  assert.deepEqual(
    done.history[0].visits.map((v) => v.receipt?.awardedPoints),
    [10, undefined],
  );
  assert.doesNotMatch(JSON.stringify(done), /latitude|longitude|accuracy/);
  assert.deepEqual(await s.readJournal('a'), JSON.parse(JSON.stringify(done)));
  assert.notEqual(s.welcome(stop), s.welcome(entry.stops[1]));
  s.change();
  await assert.rejects(s.readJournal('a'), /Sign in/);
  assert.deepEqual(await s.readJournal('b'), { history: [] });
});
test('denied, mocked, failed or offline verification preserves stop. Manual fallback never earns points', async () => {
  for (const opts of [{ denied: true }, { offline: true }, { mocked: true }, { fail: true }]) {
    const s = mock(opts);
    const { active } = await s.startRun('a', entry);
    await assert.rejects(s.stepRun('a', active.id, 0, 'verify'));
    assert.equal((await s.readJournal('a')).active.visits.length, 0);
    assert.equal(s.calls.filter((c) => c.action === 'verify').length, opts.fail ? 1 : 0);
    const count = s.calls.length;
    await s.stepRun('a', active.id, 0, 'manual');
    const done = await s.stepRun('a', active.id, 1, 'finish');
    assert.equal(s.calls.length, count);
    assert.equal(done.history[0].visits.length, 1);
    assert.equal(done.history[0].visits[0].receipt, undefined);
  }
});
test('legacy coordinates permit directions and skipping but never request GPS or grant credit', async () => {
  const s = mock();
  assert.equal(s.canStart({ stops: [{ ...stop, latitude: 999 }] }), false);
  const { active } = await s.startRun('a', { ...entry, stops: [{ ...stop, placeId: undefined }] });
  await assert.rejects(s.stepRun('a', active.id, 0, 'verify'), /listing/);
  assert.equal(s.calls.includes('location'), false);
  const done = await s.stepRun('a', active.id, 0, 'skip');
  assert.equal(done.history[0].visits[0].status, 'skipped');
});
test('trusted venue bounds, Canadian and UK postal towns, wrong countries, mismatches, accuracy and freshness', () => {
  for (const [country, city, latitude, longitude, offset] of [
    ['CA', 'Edmonton', 53.55, -113.5, -420],
    ['CA', 'Québec', 46.8, -71.2, -300],
    ['GB', 'Belfast', 54.6, -5.93, 0],
    ['US', 'Austin', 30.2672, -97.7431, -300],
    ['GB', 'Cardiff', 51.48, -3.18, 60],
  ]) {
    const place = {
      id: 'abc',
      location: { latitude, longitude },
      utcOffsetMinutes: offset,
      addressComponents: [
        { types: ['country'], shortText: country },
        { types: [country === 'GB' ? 'postal_town' : 'locality'], longText: city },
      ],
    };
    const v = checks.googleVenue('google:abc', place);
    assert.equal(v.city, city);
    assert.equal(v.offset, offset);
    assert.equal(checks.googleVenue('google:def', place), null);
    const now = Date.now(),
      fix = { latitude, longitude, timestamp: now, accuracy: 75 };
    assert.ok(checks.fresh(fix, now - 10000, now));
    for (const invalid of [
      { accuracy: 76 },
      { accuracy: null },
      { longitude: NaN },
      { timestamp: now - 120001 },
      { timestamp: now + 15001 },
      { timestamp: now - 30000 },
    ])
      assert.equal(checks.fresh({ ...fix, ...invalid }, now - 10000, now), false);
    assert.ok(checks.nearby({ ...fix, latitude: latitude + 0.001 }, v));
    assert.equal(checks.nearby({ ...fix, latitude: latitude + 0.002 }, v), false);
    place.addressComponents[0].shortText = 'FR';
    assert.equal(checks.googleVenue('google:abc', place), null);
  }
});
test('counts batch 50 at a time, distinguish empty from offline', async () => {
  const calls = [];
  const { likeCount } = load('../src/services/like-counts.ts', {
    './supabase': {
      supabase: {
        rpc: async (name, { p_ids }) => {
          assert.equal(name, 'place_like_counts');
          calls.push(p_ids);
          return p_ids.includes('offline')
            ? { error: new Error('offline') }
            : { data: [{ place_id: '1', like_count: 4 }] };
        },
      },
    },
  });
  const counts = await Promise.all(Array.from({ length: 51 }, (_, i) => likeCount(String(i))));
  assert.deepEqual(
    calls.map((b) => b.length),
    [50, 1],
  );
  assert.equal(counts[0], 0);
  assert.equal(counts[1], 4);
  await assert.rejects(likeCount('offline'), /offline/);
});

test('Edge verifies only the planned listing and never forwards a device fix to Google or to the award RPC', async () => {
  const owner = '00000000-0000-4000-a000-000000000001',
    id = '00000000-0000-4000-a000-000000000002';
  const now = Date.now(),
    fix = { latitude: 51.5, longitude: -0.1, accuracy: 10, timestamp: now };
  const session = { started_at: new Date(now - 10000).toISOString(), stops: ['google:PlaceB'], results: {} };
  const awards = [],
    requests = [];
  let handler;
  const db = {
    from(table) {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        in() {
          return this;
        },
        maybeSingle: async () => ({ data: table === 'member_outing_runs' ? session : null }),
      };
    },
    rpc: async (name, params) => {
      assert.equal(name, 'record_outing_visit');
      awards.push(params);
      return { data: { awardedPoints: 10 } };
    },
  };
  const code = ts.transpileModule(
    readFileSync(path.join(__dirname, '../../supabase/functions/outing-visit/index.ts'), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    },
  ).outputText;
  new Function('exports', 'require', 'Deno', 'fetch', code)(
    {},
    (name) =>
      name === './checks.ts'
        ? checks
        : {
            mobileDb: () => db,
            mobileUser: async () => ({ id: owner }),
            requireMobileAccess: async () => null,
            mobileJson: (data, status = 200) => ({ data, status }),
          },
    { serve: (fn) => (handler = fn), env: { get: () => 'key' } },
    async (url, options) => {
      requests.push({ url, options });
      return {
        ok: true,
        json: async () => ({
          id: 'PlaceB',
          location: { latitude: 51.5001, longitude: -0.1 },
          utcOffsetMinutes: 0,
          addressComponents: [
            { types: ['country'], shortText: 'GB' },
            { types: ['postal_town'], longText: 'London' },
          ],
        }),
      };
    },
  );
  const call = (patch) =>
    handler({
      method: 'POST',
      json: async () => ({
        id,
        owner,
        index: 0,
        action: 'verify',
        fix,
        city: 'fake',
        points: 999,
        stop: 'google:fake',
        ...patch,
      }),
    });
  assert.equal((await call({ owner: id })).status, 400);
  assert.equal((await call({ index: 1 })).status, 422);
  assert.equal((await call({ fix: { ...fix, accuracy: 100 } })).status, 422);
  assert.equal(requests.length, 0);
  assert.equal((await call({ fix: { ...fix, latitude: 52 } })).status, 422);
  assert.equal(awards.length, 0);
  assert.equal((await call({})).data.awardedPoints, 10);
  assert.equal(awards[0].p_city, 'London');
  assert.equal(awards[0].p_stop, 'google:PlaceB');
  assert.equal(requests[0].url, 'https://places.googleapis.com/v1/places/PlaceB');
  assert.doesNotMatch(JSON.stringify([requests, awards]), /51\.5|999|fake|accuracy/);
  session.results[0] = { awardedPoints: 10 };
  assert.equal((await call({ fix: null })).data.awardedPoints, 10);
  assert.equal(awards.length, 1);
  assert.equal(requests.length, 2);
});
