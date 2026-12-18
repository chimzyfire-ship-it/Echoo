const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(relativePath, modules, globals = {}) {
  const filename = path.join(__dirname, relativePath);
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => modules[name] ?? (name.endsWith('/request') ? require('./load-request.cjs')(globals) : {}),
    ...globals,
  });
  return exports;
}

const ui = load('../src/services/place-presentation.ts', {}, { URL });
const draft = load('../src/services/outing-draft.ts', { './location': load('../src/services/location.ts', {}) });
const card = (id, city = 'Oshawa', image = true) => ({
  id,
  title: id,
  city,
  country: 'CA',
  latitude: 43.89,
  longitude: -78.86,
  category: 'gallery',
  image: image ? { url: 'https://img.example/' + id } : null,
});

test('Discover uses the current theme for both photo and text-only results', () => {
  for (const isDark of [false, true]) {
    const theme = load('../src/theme/tokens.ts', { './appearance': { isDark } });
    const { EditorialPlaceCard } = load('../src/components/editorial-place-card.tsx', {
      react: { useEffect() {} },
      'react/jsx-runtime': require('react/jsx-runtime'),
      'react-native': { StyleSheet: { create: (styles) => styles }, View: 'View', Text: 'Text', Pressable: 'Pressable', Image: 'Image' },
      './use-discovery-image': { useDiscoveryImage: (place) => place },
      '../services/browse': { priceHint: () => '' },
      '../services/place-presentation': ui,
      '@/src/theme/tokens': theme,
    });
    for (const discoveryLayout of ['row', 'spotlight']) {
      for (const image of [true, false]) {
        const result = EditorialPlaceCard({ place: card('Gallery', 'Montréal', image), discoveryLayout });
        const style = Object.assign({}, ...[result.props.style].flat());
        assert.equal(style.backgroundColor, theme.Colors.cardSolid);
      }
    }
  }
});

test('Provider captions only group the source and preserve author links', () => {
  const theme = load('../src/theme/tokens.ts', { './appearance': { isDark: false } });
  const { PlaceCredit } = load('../src/components/place-credit.tsx', {
    'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { StyleSheet: { create: styles => styles }, View: 'View', Text: 'Text' },
    '../services/place-presentation': ui,
    '../theme/tokens': theme,
    '../theme/appearance': { isDark: false },
  });
  const lines = props => [PlaceCredit(props)?.props.children].flat(3).filter(Boolean);
  assert.equal(lines({ source: 'echoo' }).length, 0);
  assert.equal(lines({ source: 'openstreetmap' })[0].props.accessibilityRole, 'link');
  assert.equal(lines({ source: 'google_places' })[0].props.children, 'Google Maps');
  assert.equal(lines({ source: 'google_places', grouped: true }).length, 0);
  const author = { displayName: 'Echoo', uri: 'https://echoocity.com' };
  const image = { source: 'google_places', authors: [author, author] };
  assert.equal(lines({ image, source: 'google_places' }).length, 2);
  const grouped = lines({ image, grouped: true });
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].props.accessibilityLabel, 'Photo by Echoo');
  assert.equal(grouped[0].props.accessibilityRole, 'link');
});

test('Discover puts Oshawa ahead of Toronto and uses three columns on standard phones', () => {
  const broken = new Set(['https://img.example/failed']);
  const cards = [
    card('remote', 'Toronto'),
    card('a'),
    card('failed'),
    card('b'),
    card('c'),
    card('text', 'Oshawa', false),
    card('d'),
  ];
  const ordered = ui.localFirst(cards, 'Oshawa', broken);
  assert.equal(ui.gridColumns(390, 1), 3);
  assert.equal(ui.gridColumns(320, 1), 2);
  assert.equal(ui.gridColumns(390, 1.4), 2);
  assert.equal(ui.gridColumns(390, 2), 1);
  const rows = ui.discoveryRows(ordered, 3, broken);
  assert.equal(rows.map((row) => row.map((c) => c.id).join('')).join('|'), 'abc|d|failed|text|remote');
  assert.equal(ui.localFirst([card('remote'), card('qc', 'Québec')], 'Quebec City', broken)[0].id, 'qc');
  assert.equal(
    ui
      .discoveryRows(cards, 3, broken)
      .flat()
      .map((c) => c.id)
      .join(),
    cards.map((c) => c.id).join(),
  );
});

test('a deep link never fabricates a map location, stale hours or an unsafe link', () => {
  const details = { place: { name: 'Café', latitude: 51, longitude: ' ' }, photos: [] };
  const item = ui.resolvePlace('place', null, details);
  assert.equal(item.title, 'Café');
  assert.equal(item.latitude, null);
  assert.equal(item.longitude, null);
  assert.equal(ui.safeLink('javascript:alert(1)'), '');
  assert.equal(ui.safeLink('https://user:pass@example.com/'), '');
  assert.equal(ui.safeLink('https://example.com/'), 'https://example.com/');
  const now = Date.parse('2026-07-01T10:00:00Z');
  const place = {
    ...card('google:id'),
    country: 'GB',
    openNow: true,
    checkedAt: now,
    utcOffset: 60,
    closesAt: '2026-07-01T21:00:00Z',
  };
  assert.match(ui.visitInfo(place, now), /22:00/);
  assert.equal(ui.visitInfo(place, now + 300000), '');
  assert.match(ui.placeLink(place), /query_place_id=id/);
  assert.equal(ui.distanceText(1609, 'GB'), '1.0 mi');
});

test('suggestions stay nearby, skip duplicate and foreign stops and follow calendar order', () => {
  const a = card('a'),
    b = { ...card('b'), category: 'park', latitude: 43.891 },
    c = { ...card('c'), latitude: 43.892 };
  const stops = draft.suggestStops(
    [a],
    [a, { ...c, id: 'far', latitude: 44 }, { ...c, id: 'foreign', country: 'GB' }, c, b],
  );
  assert.equal(stops.map((c) => c.id).join(), 'a,b,c');
  assert.equal(draft.addStop(stops, card('d')), stops);
  const reordered = draft.earlier(stops, 1);
  assert.equal(
    draft
      .schedule(reordered, 'Oshawa')
      .stops.map((s) => s.name)
      .join(),
    'b,a,c',
  );
  assert.equal(stops[0], a);
  assert.equal(
    draft.suggestStops(
      [],
      [
        { ...a, country: 'GB' },
        { ...b, country: 'GB' },
      ],
    ).length,
    2,
  );
  assert.equal(draft.supportsCompanion({ market: { country: 'GB', region: 'England' }, city: 'London' }), false);
});

const browse = load('../src/services/browse.ts', {
  './discover-categories': load('../src/services/discover-categories.ts', {}),
  './place-presentation': ui,
});
const now = Date.parse('2026-12-16T20:00:00Z');
const zone = 'America/Toronto';
test('free things this week uses price evidence and local dates, including end-of-week boundaries', () => {
  const spec = browse.readSearch('Free things to do this week');
  assert.equal(spec.provider, 'free things to do');
  assert.equal(spec.when, 'this week');
  const ticket = { title: 'Skating', priceLabel: 'Free admission', startsAt: '2026-12-21T01:00:00Z' };
  assert.equal(browse.matchesTicket(ticket, spec, now, zone), true);
  assert.equal(browse.matchesTicket(ticket, spec, now, 'Europe/London'), false);
  for (const priceLabel of ['Selling now', 'CAD 0-90', 'Free with purchase', '']) {
    assert.equal(browse.matchesTicket({ ...ticket, priceLabel }, spec, now, zone), false);
  }
  assert.equal(browse.matchesPlace({ priceLevel: 'PRICE_LEVEL_FREE' }, spec, now, zone), true);
  assert.equal(browse.matchesPlace({ priceLevel: 'PRICE_LEVEL_UNSPECIFIED' }, spec, now, zone), false);
  assert.equal(browse.matchesPlace({ priceLevel: 'PRICE_LEVEL_FREE', type: 'event' }, spec, now, zone), false);
});

test('natural search keeps neighbourhoods and names, checks recent opening evidence and rating', () => {
  const spec = browse.readSearch('Show me top-rated coffee shops in Soho open now');
  assert.equal(spec.provider, 'coffee shops in Soho');
  const place = { providerRating: 4.7, openNow: true, checkedAt: now - 10000 };
  assert.equal(browse.matchesPlace(place, spec, now, zone), true);
  assert.equal(browse.matchesPlace({ ...place, checkedAt: now - 300000 }, spec, now, zone), false);
  assert.equal(browse.matchesPlace({ ...place, providerRating: 4 }, spec, now, zone), false);
  assert.equal(browse.readSearch('Free People').provider, 'Free People');
  assert.equal(browse.readSearch("Friday's Coffee").provider, "Friday's Coffee");
  assert.equal(browse.readSearch('gluten-free restaurants').free, false);
  assert.equal(browse.readSearch('Find me inexpensive sushi nearby').term, 'sushi');
});

test('events honour weekend, evening and timezone boundaries', () => {
  const spec = browse.readSearch('Live music this weekend');
  const music = { category: 'Music', title: 'Quartet', startsAt: '2026-12-19T22:30:00Z' };
  assert.equal(browse.matchesTicket(music, spec, now, zone), true);
  assert.equal(browse.matchesTicket({ ...music, category: 'Sport' }, spec, now, zone), false);
  assert.equal(browse.dateMatch('2026-12-16T22:30:00Z', 'tonight', now, zone), true);
  assert.equal(browse.dateMatch('2026-12-16T22:30:00Z', 'tonight', now, 'America/Vancouver'), false);
  assert.equal(browse.dateMatch('2026-12-16', 'tonight', now, zone), false);
  assert.equal(browse.dateMatch('2026-12-17', 'thursday', now, zone), true);
  assert.equal(browse.dateMatch('2026-12-17', 'tomorrow', now, zone), true);
  assert.equal(browse.areaZone({ market: { country: 'GB' } }), 'Europe/London');
  assert.equal(browse.areaZone({ market: { country: 'CA', region: 'Alberta' } }), 'America/Edmonton');
});

test('Home uses distinct photos, rotates eligible venues and never promotes a sponsor as an organic pick', () => {
  const pool = ['concert hall', 'restaurant', 'pub', 'park', 'restaurant', 'concert hall', 'pub', 'park'].map(
    (category, i) => ({
      ...card('place' + i),
      features: [],
      category,
    }),
  );
  const first = browse.moodPhotos(pool, 0);
  const second = browse.moodPhotos(pool, 1);
  assert.equal(first.show.category, 'concert hall');
  assert.equal(first.out.category, 'pub');
  assert.equal(first.eat.category, 'restaurant');
  assert.equal(new Set(Object.values(first).map((c) => c.id)).size, 4);
  for (const key of Object.keys(first)) assert.notEqual(first[key].id, second[key].id);
  assert.equal(
    browse.moodPhotos(
      [
        { ...pool[0], placement: { sponsored: true } },
        { ...pool[1], image: null },
      ],
      0,
    ).surprise,
    undefined,
  );
});
