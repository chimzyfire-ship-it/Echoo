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
