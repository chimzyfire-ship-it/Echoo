const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');
const path = require('node:path');
function load(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(path.join(__dirname, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', 'require', code)(exports, (name) => imports[name]);
  return exports;
}
const m = load('../src/calendar/model.ts');
const entry = {
  id: 'e',
  title: 'Supper & jazz',
  kind: 'Event',
  location: 'Grove, Toronto',
  start: Date.parse('2026-07-01T23:30:00Z'),
  minutes: 90,
};
test('month, week and local date arithmetic across daylight saving and leap years', () => {
  const old = process.env.TZ;
  try {
    for (const tz of ['America/Toronto', 'Europe/London']) {
      process.env.TZ = tz;
      const month = m.grid(new Date(2026, 2, 22), true);
      assert.equal(month.length, 42);
      assert.equal(month[0].getDay(), 1);
      assert.equal(new Set(month.map(m.dayKey)).size, 42);
      assert.equal(m.dayKey(m.monthStep(new Date(2024, 0, 31), 1)), '2024-02-29');
      assert.equal(m.dayKey(m.shift(new Date(2026, 11, 31), 1)), '2027-01-01');
      assert.equal(m.grid(new Date(2026, 11, 31), false).length, 7);
      assert.equal(m.dayKey(entry.start), tz === 'Europe/London' ? '2026-07-02' : '2026-07-01');
    }
  } finally {
    if (old) process.env.TZ = old;
    else delete process.env.TZ;
  }
});
test('passes respect server times and do not come back after cancellation', () => {
  const pass = { ...entry, id: 'pass-1', kind: 'Ticket' };
  const settings = { ...pass, reminder: 15, start: 0 };
  assert.deepEqual(
    m.mergeEntries([settings, entry], [pass]).map((x) => [x.id, x.start, x.reminder]),
    [['pass-1', entry.start, 15]],
  );
  assert.deepEqual(m.mergeEntries([settings], []), []);
  const flow = { ...entry, id: 'flow-1', kind: 'Flow' };
  assert.equal(m.mergeEntries([{ ...flow, start: 30 }], [], [flow])[0].start, 30);
});
test('exports preserve instants, encode fields and exclude private notes', () => {
  const url = new URL(m.exportUrl({ ...entry, notes: 'private' }, true));
  assert.equal(url.searchParams.get('dates'), '20260701T233000Z/20260702T010000Z');
  assert.equal(url.searchParams.get('text'), entry.title);
  assert.equal(url.href.includes('private'), false);
  assert.equal(new URL(m.exportUrl(entry, false)).searchParams.get('location'), entry.location);
  assert.equal(new URL(m.mapsUrl(['A', 'B & C', 'D'])).searchParams.get('waypoints'), 'B & C');
});
test('calendar reminders can be replaced and cancelled without removing other notifications', async () => {
  const cancelled = [],
    scheduled = [];
  const mock = {
    getAllScheduledNotificationsAsync: async () => [
      { identifier: 'other' },
      { identifier: 'echoo:calendar:alert:old' },
    ],
    cancelScheduledNotificationAsync: async (id) => cancelled.push(id),
    getPermissionsAsync: async () => ({ granted: true }),
    scheduleNotificationAsync: async (r) => scheduled.push(r),
    SchedulableTriggerInputTypes: { DATE: 'date' },
  };
  const storage = load('../src/calendar/storage.ts', {
    'react-native': { Platform: { OS: 'ios' } },
    'expo-notifications': mock,
    './model': m,
  });
  const start = Date.now() + 3600000;
  await storage.reconcileAlerts('a', [
    { ...entry, start, reminder: 15 },
    { ...entry, start: 0, reminder: 0 },
  ]);
  assert.deepEqual(cancelled, ['echoo:calendar:alert:old']);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].trigger.date.getTime(), start - 900000);
  assert.equal(scheduled[0].content.data.path, '/calendar?day=' + m.dayKey(start));
});
test('live city feed checks membership, scopes country and time, filters canceled events and reuses a week', async () => {
  const file = path.join(__dirname, '../../supabase/functions/calendar-events/index.ts');
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let handler,
    allowed = false,
    requests = 0;
  const start = Date.now() + 86400000;
  const sample = { id: 'show', name: 'Jazz', dates: { start: { dateTime: new Date(start).toISOString() } } };
  const fetch = async (url) => {
    requests++;
    assert.equal(url.searchParams.get('countryCode'), 'GB');
    return Response.json({
      _embedded: {
        events: [
          sample,
          sample,
          { ...sample, id: 'other-country', _embedded: { venues: [{ country: { countryCode: 'CA' } }] } },
          { ...sample, id: 'canceled', dates: { ...sample.dates, status: { code: 'canceled' } } },
        ],
      },
    });
  };
  new Function('exports', 'require', 'Deno', 'fetch', code)(
    {},
    () => ({
      mobileJson: (body, status = 200) => Response.json(body, { status }),
      requireMobileAccess: async () => (allowed ? null : new Response(null, { status: 401 })),
    }),
    { serve: (f) => (handler = f), env: { get: key => key === 'TICKETMASTER_DISCOVERY_ENABLED' ? 'true' : 'test' } },
    fetch,
  );
  const call = (country, city = 'London') =>
    handler(
      new Request(
        'https://test.invalid/?' +
          new URLSearchParams({
            city,
            country,
            from: new Date(start - 10000).toISOString(),
            until: new Date(start + 10000).toISOString(),
          }),
      ),
    );
  assert.equal((await call('GB')).status, 401);
  allowed = true;
  assert.equal((await call('FR')).status, 400);
  for (let i = 0; i < 2; i++) {
    const result = await (await call('GB')).json();
    assert.deepEqual(
      result.events.map((e) => e.title),
      ['Jazz'],
    );
  }
  assert.equal(requests, 1);
  for (const city of ['Glasgow', 'Cardiff', 'Belfast']) {
    assert.equal((await (await call('GB', city)).json()).events.length, 1);
  }
  assert.equal(requests, 4);
});
