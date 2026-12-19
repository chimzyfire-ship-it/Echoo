const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const credits = readFileSync(path.join(__dirname, '../assets/PHOTOGRAPHY.md'), 'utf8');
function load(file, modules = {}) {
  const filename = path.resolve(__dirname, '..', file);
  const js = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', js)(exports, (name) => {
    if (!name.endsWith('.jpg')) return modules[name] ?? {};
    const photo = path.resolve(path.dirname(filename), name);
    assert.equal(readFileSync(photo).readUInt16BE(0), 0xffd8, photo);
    assert.ok(credits.includes('`' + path.basename(photo) + '`'), name);
    return photo;
  });
  return exports;
}

const location = load('src/services/location.ts');
const venues = load('src/services/featured-venues.ts', {
  './location': location,
  'react-native': { Image: { resolveAssetSource: (asset) => ({ uri: 'file://' + asset }) } },
});

test('Home skips unillustrated, sponsored, duplicate, event and wrong-country cards while accepting galleries', () => {
  const venue = { id: 'a', country: 'US', type: 'place', image: { url: 'https://example.org/venue.jpg' } };
  const gallery = { ...venue, id: 'b', image: null, gallery: [venue.image] };
  const choices = venues.photoVenues(
    [
      { ...venue, image: null },
      { ...venue, image: { url: '  ' } },
      { ...venue, placement: { sponsored: true } },
      { ...venue, country: 'GB' },
      { ...venue, type: 'event' },
      venue,
      { ...venue, id: 'other', canonicalId: 'a' },
      gallery,
    ],
    'US',
  );
  assert.deepEqual(choices, [venue, gallery]);
});

test('Every launch country has distinct offline venue photos, with details that still open after restart', () => {
  const cache = load('src/services/place-cache.ts', { './featured-venues': venues });
  const seen = new Set();
  for (const country of ['CA', 'GB', 'US']) {
    const picks = venues.featuredVenues({ market: { country } });
    assert.ok(picks.length >= 3);
    for (const place of picks) {
      assert.equal(place.country, country);
      assert.equal(place.type, 'place');
      assert.ok(place.title && place.city && place.image.asset);
      assert.ok(place.image.asset.includes('/features/'));
      assert.equal(seen.has(place.image.asset), false);
      seen.add(place.image.asset);
      assert.deepEqual(cache.getCachedPlace(place.id), place);
    }
  }
  assert.equal(cache.getCachedPlace('unknown'), null);
});

test('Home favours the selected city or the closest available destination and keeps its real city', () => {
  for (const [country, city, lat, lng, expected] of [
    ['CA', 'Richmond', 49.16, -123.14, 'Vancouver'],
    ['GB', 'Glasgow', 55.86, -4.25, 'Edinburgh'],
    ['US', 'Miami', 25.76, -80.19, 'Miami Beach'],
    ['US', 'Oakland', 37.8, -122.27, 'San Francisco'],
    ['US', 'New York', 40.71, -74, 'New York'],
  ]) {
    assert.equal(venues.featuredVenues({ city, market: { country, lat, lng } })[0].city, expected);
  }
  assert.equal(venues.featuredVenues(location.DEFAULT_LOCATION)[0].city, 'Toronto');
});

test('Landing has two separate, credited wallpapers per country and theme and never reuses a venue image', () => {
  const seen = new Set();
  for (const isDark of [false, true]) {
    const jsx = (type, props) => props;
    const { CountryWallpaper } = load('src/components/country-wallpaper.tsx', {
      '../theme/appearance': { isDark },
      'react-native': { StyleSheet: {} },
      'react/jsx-runtime': { jsx, jsxs: jsx },
      react: {
        useEffect() {},
        useRef: (current) => ({ current }),
        useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
      },
    });
    for (const country of ['CA', 'US', 'GB']) {
      for (const random of [0, 0.99]) {
        const original = Math.random;
        try {
          Math.random = () => random;
          const layer = CountryWallpaper({ country, city: 'City' }).children[0].layer;
          assert.ok(!layer.source.includes('/features/'));
          assert.equal(seen.has(layer.source), false);
          seen.add(layer.source);
        } finally {
          Math.random = original;
        }
      }
    }
  }
  assert.equal(seen.size, 12);
});

test('Discover keeps a photo pick in Miami and London and prefers working live photos', () => {
  const daily = load('src/services/discovery-daily.ts', {
    './place-presentation': load('src/services/place-presentation.ts'),
    './activities': { cost: () => 'Unknown' },
    './outing-draft': { stopId: place => place.id },
  });
  const context = daily.localContext(Date.now(), 'UTC');
  for (const [country, city, lat, lng] of [['US', 'Miami', 25.76, -80.19], ['GB', 'London', 51.51, -0.12]]) {
    const backups = venues.featuredVenues({ city, market: { country, lat, lng } });
    const pick = (cards, hidden = [], broken = []) => daily.selections(
      cards, context, { ...daily.emptyPreferences, hidden }, new Set(), new Set(), null,
      new Set(broken), 0, new Set(), backups,
    );
    const live = { id: 'live', title: 'Live', city, category: 'Park', type: 'place', features: [],
      image: { url: 'https://example.org/live.jpg' } };
    assert.equal(pick([]).hero, backups[0]);
    assert.equal(pick([live]).hero, live);
    assert.equal(pick([live], [], [live.image.url]).hero, backups[0]);
    assert.equal(pick([], [backups[0].id]).hero, backups[1]);
    const noPhoto = pick([{ ...live, image: null }]);
    assert.equal(noPhoto.hero, backups[0]);
    assert.deepEqual(noPhoto.remaining.map(item => item.id), ['live']);
  }
});
