const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
function load(file, modules = {}, globals = {}) {
  const js = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, file), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', ...Object.keys(globals), js)(
    exports,
    (k) => modules[k],
    ...Object.values(globals),
  );
  return exports;
}
const api = load('../src/services/activities.ts', {
  './activity-catalog.json': require('../src/services/activity-catalog.json'),
});
const catalog = api.catalog();
const tag = (id) => catalog.flatMap((g) => g.activities).find((a) => a.id === id);
test('11 parents contain 165 core entries plus 12 extras, without duplicate tags in a parent', () => {
  assert.equal(catalog.length, 11);
  assert.equal(catalog.flatMap((g) => g.activities).length, 177);
  for (const group of catalog) {
    assert.ok(group.activities.length >= 15);
    assert.equal(new Set(group.activities.map((a) => a.id)).size, group.activities.length);
    for (const a of group.activities) {
      assert.ok(a.terms.length && a.query && a.label);
      assert.match(a.id, /^[a-z0-9-]+$/);
      if (a.eventsOnly) assert.ok(a.topic);
    }
  }
  assert.equal(api.searchActivities(catalog[1], 'sweet treats')[0].label, 'Dessert Experiences');
  assert.equal(api.searchActivities(catalog[1], 'cafe')[0].id, 'cafes-specialty-coffee');
  assert.equal(api.searchActivities(catalog[4], 'football')[0].id, 'football');
  assert.equal(api.searchActivities(catalog[2], 'football').length, 0);
});
test('backend can publish, edit and hide categories and activities', () => {
  const group = { ...catalog[1], enabled: true, position: 0, label: 'Eat', activities: [tag('poutine')] };
  const groups = api.catalog([{ id: 'games', enabled: false }, group, { ...group, id: 'new', position: 12 }]);
  assert.equal(groups[0].label, 'Eat');
  assert.deepEqual(groups[0].activities, [tag('poutine')]);
  assert.equal(groups.at(-1).id, 'new');
  assert.equal(
    groups.find((g) => g.id === 'games'),
    undefined,
  );
});
test('matches services, including overlap and French names, never an address or generic venue alone', () => {
  const venue = {
    features: ['bowling_alley', 'karaoke'],
    title: 'Club',
    category: 'entertainment',
    source: 'google_places',
    address: '1 Poutine St',
    description: '1 Poutine St',
  };
  assert.ok(api.matchesActivity(tag('bowling'), venue));
  assert.ok(api.matchesActivity(tag('karaoke-rooms'), venue));
  assert.ok(!api.matchesActivity(tag('poutine'), venue));
  assert.ok(!api.matchesActivity(tag('couples-spa-experiences'), { ...venue, title: 'Day Spa' }));
  assert.ok(
    api.matchesActivity(tag('couples-spa-experiences'), {
      ...venue,
      features: ['activity:couples-spa-experiences'],
    }),
  );
  assert.ok(api.matchesActivity(tag('farmers-markets'), { ...venue, title: 'Marché public' }));
  assert.ok(api.matchesActivity(tag('comedy-shows'), { title: 'Live', category: 'Arts · Comedy' }));
  assert.ok(!api.matchesActivity(tag('comedy-shows'), { title: 'Live', category: 'Music' }));
});
test('price filters exclude unknowns, keep zero and respect boundaries', () => {
  const fits = api.fitsBudget;
  assert.ok(!fits({ features: [] }, 'Free'));
  assert.ok(!fits({ features: [] }, 'Paid'));
  assert.ok(fits({ features: [], priceLevel: 'PRICE_LEVEL_MODERATE' }, 'Paid'));
  assert.ok(!fits({ features: [], priceLevel: 'PRICE_LEVEL_MODERATE' }, 'Under 25'));
  assert.ok(fits({ minPrice: 0 }, 'Free'));
  assert.ok(fits({ minPrice: 25 }, '25–50'));
  assert.ok(!fits({ minPrice: 50 }, '25–50'));
  assert.ok(fits({ minPrice: 50 }, '50+'));
});
test('ongoing events expire at the end and date-only listings use the local day', () => {
  const now = Date.parse('2026-12-19T03:00:00Z');
  const event = { startsAt: '2026-12-19T02:00:00Z', endsAt: '2026-12-19T04:00:00Z' };
  assert.ok(api.activeEvent(event, now, 'Europe/London'));
  assert.ok(!api.activeEvent(event, now + 3600000, 'Europe/London'));
  assert.ok(api.activeEvent({ startsAt: '2026-12-18' }, now, 'America/Toronto'));
  assert.ok(!api.activeEvent({ startsAt: '2026-12-18' }, now, 'Europe/London'));
});
test('Football only returns local places and never requests a match feed', () => {
  const football = tag('football');
  const venue = { title: 'City Football Centre', category: 'soccer field', features: [], type: 'place' };
  assert.equal(football.topic, undefined);
  assert.ok(api.matchesActivity(football, venue));
  assert.ok(!api.matchesActivity(football, { ...venue, type: 'event' }));
  assert.ok(!api.matchesActivity(football, { title: 'Football match', category: 'Sports' }));
  assert.equal(load('../src/services/discover-categories.ts').showsTicketRail('football'), false);
});

const area = load('../../supabase/functions/_shared/event-area.ts');
test('UK and Canadian event searches expand sparse areas, preserve country, deduplicate and remove ended shows', async () => {
  assert.equal(area.eventArea(42.6, -5.6).geoPoint.slice(0, 5), 'ezs42');
  for (const country of ['CA', 'GB', 'US']) {
    let handler;
    const requests = [];
    const market =
      country === 'GB'
        ? { name: 'Leeds', region: 'England', country, lat: 53.8, lng: -1.55 }
        : country === 'US' ? { name: 'Memphis', region: 'Tennessee', country, lat: 35.15, lng: -90.05 }
        : { name: 'Calgary', region: 'Alberta', country, lat: 51.05, lng: -114.07 };
    const show = {
      id: '1',
      name: 'Concert',
      url: 'https://tickets.example/1',
      dates: { start: { dateTime: '2099-01-01T00:00:00Z' } },
      _embedded: { venues: [{ name: 'Hall', location: {latitude: String(market.lat), longitude: String(market.lng)}, country: { countryCode: country } }] },
      priceRanges: [{ min: 25, max: 40 }],
    };
    load(
      '../../supabase/functions/discover-feed/index.ts',
      {
        '../_shared/event-area.ts': area,
        '../_shared/discovery-daily.ts': load('../../supabase/functions/_shared/discovery-daily.ts'),
        '../_shared/mobile-access.ts': { requireMobileAccess: async () => null },
        '../_shared/location.ts': {
          clampLimit: () => 12,
          discoveryMarket: (m) => m,
          getSupabaseAdmin: () => ({ rpc: async () => ({ data: [] }) }),
          jsonResponse: (b, status) => Response.json(b, { status }),
        },
      },
      {
        Deno: { serve: (f) => (handler = f), env: { get: key => key === 'TICKETMASTER_DISCOVERY_ENABLED' ? 'true' : 'mock' } },
        fetch: async (url) => {
          requests.push(url.searchParams);
          return Response.json({
            _embedded: {
              events: [
                show,
                show,
                { ...show, id: 'old', dates: { ...show.dates, end: { dateTime: '2000-01-01' } } },
                {
                  ...show,
                  id: 'foreign',
                  _embedded: { venues: [{ country: { countryCode: country === 'GB' ? 'CA' : 'GB' } }] },
                },
              ],
            },
          });
        },
      },
    );
    const response = await handler(
      new Request('https://test.invalid', {
        method: 'POST',
        body: JSON.stringify({ market, topic: '@Music', activity: 'concerts' }),
      }),
    );
    const payload = await response.json();
    assert.equal(response.status, 200, JSON.stringify(payload));
    assert.deepEqual(
      requests.map((r) => r.get('radius')),
      ['35', '120'],
    );
    assert.ok(
      requests.every(
        (r) =>
          r.get('countryCode') === country &&
          r.get('classificationName') === 'Music' &&
          r.get('geoPoint') === area.eventArea(market.lat, market.lng).geoPoint,
      ),
    );
    const cards = payload.data.lanes[0].cards;
    assert.equal(cards.length, 1);
    assert.equal(cards[0].minPrice, 25);
    assert.equal(cards[0].latitude, market.lat);
    assert.equal(cards[0].longitude, market.lng);
    const repeat = await handler(new Request('https://test.invalid', {
      method: 'POST', body: JSON.stringify({ market, topic: '@Music', activity: 'concerts' }),
    }));
    assert.equal(repeat.status, 200);
    assert.equal(requests.length, 2, 'nearby requests are shared for the same area and topic');
  }
});
