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
  vm.runInNewContext(compiled, { exports, require: (name) => modules[name] ?? (name.endsWith('/request') ? require('./load-request.cjs')(globals) : {}), ...globals });
  return exports;
}

test('discovery API forwards cursor and filters and maps lane pagination', async () => {
  let body;
  const { getDiscovery } = load('../src/services/api.ts', {
    '@/src/services/supabase': {
      echooConfig: { supabaseUrl: 'https://example.invalid', supabaseAnonKey: 'test' },
      supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
    },
  }, {
    URL,
    fetch: async (_url, options) => {
      body = JSON.parse(options.body);
      return { ok: true, json: async () => ({ all: { items: [], pagination: { nextCursor: 'next', hasMore: true } }, nearby: { items: [], pagination: { nextCursor: null, hasMore: false } }, recommended: { items: [], pagination: { nextCursor: null, hasMore: false } } }) };
    },
  });
  const feed = await getDiscovery({ intent: 'cafes', query: 'coffee', cultureSlug: 'culture', cursor: 'current', location: { city: 'Toronto', label: 'Toronto', mode: 'gps', latitude: 43, longitude: -79 } });
  assert.equal(body.cursor, 'current');
  assert.equal(body.intent, 'cafes');
  assert.equal(body.query, 'coffee');
  assert.equal(body.cultureSlug, 'culture');
  assert.equal(body.city, 'Toronto');
  assert.equal(body.lat, 43);
  assert.equal(body.lng, -79);
  assert.equal(feed.all.nextCursor, 'next');
  assert.equal(feed.all.hasMore, true);
});

test('Discover forwards page cursors and stops on exhausted or repeated cursors', async () => {
  let options, request;
  const stop = new Error('capture query options');
  const screen = load('../app/(tabs)/discover.tsx', {
    react: { useRef: () => ({current: null}), useState: (value) => [value, () => {}], useDeferredValue: (value) => value, useEffect: () => {} },
    'expo-router': { useRouter: () => ({}), useLocalSearchParams: () => ({}), useIsFocused: () => true },
    '@/src/components/activity-browser': { useCatalog: () => [] },
    'react-native': { StyleSheet: { create: (value) => value } },
    '@tanstack/react-query': { useInfiniteQuery: (value) => { options = value; throw stop; } },
    '@/src/providers/location-provider': { useEchooLocation: () => ({ location: { city: 'Toronto' } }) },
    '@/src/providers/culture-provider': { useCulture: () => ({ active: { slug: 'culture' } }) },
    '@/src/services/discover-categories': load('../src/services/discover-categories.ts', {}),
    '@/src/services/discovery-query': load('../src/services/discovery-query.ts', {
      './discover-categories': load('../src/services/discover-categories.ts', {}),
      './culture': { cultureQueryForIntent: () => 'culture query' },
      './api': { getDiscovery: async (value) => { request = value; } },
    }),
    '@/src/theme/tokens': { Colors: {}, Fonts: {}, Spacing: {} },
  });
  assert.throws(() => screen.default(), (error) => error === stop);
  await options.queryFn({ pageParam: 'cursor', signal: undefined });
  assert.equal(request.cursor, 'cursor');
  assert.equal(request.cultureSlug, 'culture');
  assert.equal(request.query, 'culture query');
  assert.equal(options.getNextPageParam({ all: { hasMore: true, nextCursor: 'next' } }, [], undefined, [undefined]), 'next');
  assert.equal(options.getNextPageParam({ all: { hasMore: true, nextCursor: 'next' } }, [], 'next', [undefined, 'next']), undefined);
  assert.equal(options.getNextPageParam({ all: { hasMore: false, nextCursor: null } }, [], undefined, [undefined]), undefined);
});

test('activity pills use specific search requests and typed searches take priority', () => {
  const { DISCOVER_CATEGORIES, discoveryCategoryRequest } = load('../src/services/discover-categories.ts', {});
  const activities = DISCOVER_CATEGORIES.filter((category) => category.query);
  assert.equal(activities.length, 24);
  assert.equal(new Set(DISCOVER_CATEGORIES.map((category) => category.key)).size, DISCOVER_CATEGORIES.length);
  for (const category of activities) {
    const request = discoveryCategoryRequest(category.key);
    assert.equal(request.intent, 'search');
    assert.equal(request.query, category.query);
    assert.equal(discoveryCategoryRequest(category.key, '  sushi  ').query, 'sushi');
  }
  assert.equal(discoveryCategoryRequest('food').intent, 'food');
  assert.equal(discoveryCategoryRequest('unknown').intent, 'discover');
});

test('activity matching rejects unrelated cards and accepts provider category evidence', () => {
  const { DISCOVER_CATEGORIES, matchesDiscoveryCategory } = load('../src/services/discover-categories.ts', {});
  const card = { title: 'Local spot', category: 'restaurant', description: 'Dinner downtown', features: [] };
  for (const category of DISCOVER_CATEGORIES.filter((item) => item.query)) {
    assert.equal(matchesDiscoveryCategory(card, category.key), false, category.key);
    assert.equal(matchesDiscoveryCategory({ ...card, category: category.query.replaceAll(' ', '_') }, category.key), true, category.key);
  }
  assert.equal(matchesDiscoveryCategory({ ...card, title: 'Boulder House' }, 'climbing'), true);
  assert.equal(matchesDiscoveryCategory({ ...card, features: ['ice_skating'] }, 'skating'), true);
});


test('activity matching does not confuse similar words with activities', () => {
  const { matchesDiscoveryCategory } = load('../src/services/discover-categories.ts', {});
  const card = { title: 'Local spot', category: 'restaurant', description: '', features: [] };
  assert.equal(matchesDiscoveryCategory({ ...card, title: 'Spacious dining' }, 'wellness'), false);
  assert.equal(matchesDiscoveryCategory({ ...card, title: 'Skin care' }, 'skiing'), false);
  assert.equal(matchesDiscoveryCategory({ ...card, title: 'Parking garage' }, 'parks'), false);
});

test('a UK selection rejects legacy London Ontario responses and accepts UK places', async () => {
  const market = { country: 'GB', name: 'London', region: 'England', lat: 51.5074, lng: -0.1278 };
  let country;
  const { getDiscovery } = load('../src/services/api.ts', {
    '@/src/services/supabase': {
      echooConfig: { supabaseUrl: 'https://example.invalid', supabaseAnonKey: 'test' },
      supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
    },
  }, {
    URL,
    fetch: async (_url, options) => {
      const body = JSON.parse(options.body);
      assert.deepEqual(body.market, market);
      assert.equal(body.lat, undefined);
      return { ok: true, json: async () => ({
        location: { city: 'London', country }, nearby: {}, recommended: {},
        all: { items: [{ id: 'google:sample', title: 'Sample', country, image: { url: 'https://example.invalid/photo' } }] },
      }) };
    },
  });
  const input = { intent: 'discover', query: '', location: { mode: 'manual', city: 'London', market } };
  await assert.rejects(getDiscovery(input), /could not verify/);
  country = 'CA';
  await assert.rejects(getDiscovery(input), /could not verify/);
  country = 'GB';
  const feed = await getDiscovery(input);
  assert.equal(feed.all.items[0].country, 'GB');
  assert.equal(feed.all.items[0].image.url, 'https://example.invalid/photo');
});

test('viewport request omits GPS data and refuses stale city responses', async () => {
  let scope, body;
  const market = { country: 'GB', name: 'London', region: 'England', lat: 51.5074, lng: -0.1278 };
  const { getDiscovery } = load('../src/services/api.ts', {
    '@/src/services/supabase': {
      echooConfig: { supabaseUrl: 'https://example.invalid', supabaseAnonKey: 'test' },
      supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
    },
  }, {
    URL,
    fetch: async (_url, options) => {
      body = JSON.parse(options.body);
      return { ok: true, json: async () => ({
        location: { city: market.name, country: market.country, scope }, nearby: {}, recommended: {}, all: {},
      }) };
    },
  });
  const mapArea = { north: 51.6, south: 51.4, east: -0.2, west: -0.3 };
  const input = { intent: 'food', query: 'restaurant', mapArea, location: {
    mode: 'gps', city: market.name, market, latitude: market.lat, longitude: market.lng,
  } };
  await assert.rejects(getDiscovery(input), /Area search is unavailable/);
  scope = 'map_area';
  await getDiscovery(input);
  assert.deepEqual(body.mapArea, mapArea);
  assert.equal(body.lat, undefined);
  assert.equal(body.lng, undefined);
  assert.equal(body.radiusMeters, undefined);
  assert.equal(body.market.lat, 51.5);
  assert.equal(body.market.lng, -0.25);
});

const geo = load('../src/maps/model.ts', {
  '../services/location': load('../src/services/location.ts', {}),
});
const london = { latitude: 51.5, longitude: -0.12, latitudeDelta: 0.05, longitudeDelta: 0.05 };
const place = { id: 'abc', title: 'A', source: 'echoo', latitude: 51.5, longitude: -0.12 };

test('Maps prioritizes GPS and national markets over duplicate city names', () => {
  const location = { mode: 'manual', city: 'London' };
  assert.ok(geo.cityRegion(location).longitude < -80);
  const market = { country: 'GB', lat: 51.507, lng: -0.127 };
  assert.equal(geo.cityRegion({ ...location, market }).longitude, -0.127);
  assert.equal(geo.cityRegion({ ...location, market, mode: 'gps', ...london }).latitude, 51.5);
  assert.equal(geo.areaIssue(london, 'GB'), '');
  assert.equal(geo.areaIssue(london, 'CA'), 'Change country');
  assert.equal(geo.areaIssue({ ...london, latitudeDelta: 1 }, 'GB'), 'Zoom in to search');
});

test('Maps discards invalid, duplicate and out-of-area markers without forging zero coordinates', () => {
  const cards = [place, place, { ...place, id: 'b', latitude: null }, { ...place, id: 'c', longitude: Infinity },
    { ...place, id: 'd', latitude: 91 }, { ...place, id: 'e', longitude: 0.12 }];
  const items = geo.uniquePlaces(cards, geo.bounds(london));
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'abc');
  assert.equal(geo.hasPoint({ longitude: 0, latitude: 51.4 }), true);
});

test('clusters split with zoom and shared entrances resolve to rows', () => {
  const other = { ...place, id: 'b', latitude: 51.501 };
  const group = geo.clusters([place, other], london, 375, 440);
  assert.equal(group.length, 1);
  const closer = geo.clusterRegion(group[0], london);
  assert.ok(closer.latitudeDelta < london.latitudeDelta);
  assert.equal(geo.clusters([place, other], { ...closer, latitudeDelta: 0.004 }, 375, 440).length, 2);
  const same = geo.clusters([place, { ...place, id: 'other' }], london, 375, 440);
  assert.equal(geo.clusterRegion(same[0], london), null);
  assert.equal(same[0].items.length, 2);
});

test('Apple map excludes provider content and directions retain Google place identity', () => {
  const [regular, google, photo] = geo.uniquePlaces([place,
    { ...place, id: 'google:x#y', source: 'google_places' },
    { ...place, id: 'photo', image: { source: 'google_places' } }]);
  assert.equal(geo.canPlot(regular, false), true);
  assert.equal(geo.canPlot(google, false), false);
  const pins = geo.plotItems([regular, google, photo], false);
  assert.equal(pins.length, 2);
  assert.equal(pins[1].place.image, null);
  assert.equal(photo.place.image.source, 'google_places');
  assert.equal(geo.canPlot(google, true), true);
  assert.equal(new URL(geo.directions(regular, true)).hostname, 'maps.apple.com');
  assert.equal(new URL(geo.directions(google, true)).searchParams.get('destination_place_id'), 'x#y');
});

test('calendar map only shows current or upcoming local stops with valid coordinates', () => {
  const entry = { id: '1', start: 1000, minutes: 5, stops: [place, { ...place, longitude: -79 }, { latitude: null }] };
  const stops = geo.planStops([entry, { ...entry, id: '2', start: -1000000 }], london, 2000);
  assert.equal(stops.length, 1);
  assert.equal(stops[0].id, 'stop:1:0');
});

test('fit results includes every pin with room for labels and handles empty and single results', () => {
  const points = [place, { latitude: 51.7, longitude: 0.08 }, { latitude: 51.45, longitude: -0.1 }];
  const fit = geo.fitRegion(points);
  assert.equal(geo.fitRegion([]), null);
  assert.ok(geo.fitRegion([place]).latitudeDelta > 0);
  assert.ok(points.every(point => geo.inside(point, geo.bounds(fit))));
  assert.ok(fit.latitudeDelta > 0.25);
});

test('focused activities require evidence in every lane and intersect with culture', () => {
  const { filteredPlaces, matchesDiscoveryCategory } = load('../src/services/discover-categories.ts', {});
  const lens = { slug: 'ng', aliases: ['Nigeria','Nigerian','Naija'] };
  const food = {id:'a', source:'google_places',title:'Naija Kitchen',category:'restaurant',description:'Park Street',features:[]};
  const venue = {...food,id:'b',title:'Theatre Royal',category:'performing arts theater'};
  const wrong = {...food,id:'c',title:'London Kitchen',description:'Nigeria Road'};
  const tagged = {...wrong,id:'d',source:'echoo',description:'',features:['culture:ng']};
  assert.deepEqual([...filteredPlaces([food,venue,food,wrong,tagged],'food',lens)].map(p=>p.id),['a','d']);
  assert.equal(matchesDiscoveryCategory(food,'parks'),false);
  assert.equal(matchesDiscoveryCategory(venue,'theatre'),true);
  assert.equal(matchesDiscoveryCategory(venue,'events'),false);
  assert.equal(matchesDiscoveryCategory({...venue,type:'event'},'events'),true);
  for (const key of ['music','sports','cafes','nightlife','comedy','cocktails','art','markets','late-night','tourism']) {
    assert.equal(matchesDiscoveryCategory(food,key),false,key);
  }
});
test('map filters handle missing data, free venues and stale opening hours',()=>{
  const item={...place,place:{priceLevel:'PRICE_LEVEL_FREE',openNow:true,checkedAt:1000}};
  assert.ok(geo.passesFilters(item,{budget:0,hours:'Open now'},london,2000));
  assert.equal(geo.passesFilters(item,{hours:'Open now'},london,400000),false);
  assert.equal(geo.passesFilters(item,{rated:true},london,2000),false);
});
test('queued edits preserve independent likes and saves and compact repeated toggles',()=>{
  const {applyEdit}=load('../src/services/place-reactions.ts',{});
  let data={rows:[],pending:[],offline:false};
  const edit={kind:'liked',place_id:'google:abc',collection:'',remove:false};
  data=applyEdit(data,edit);
  data=applyEdit(data,{...edit,kind:'saved',collection:'London'});
  data=applyEdit(data,{...edit,remove:true});
  assert.equal(data.rows.length,1);
  assert.equal(data.rows[0].collection,'London');
  assert.equal(data.pending.length,2);
  assert.equal(data.pending[1].remove,true);
});
test('search puts exact names first, ignores accents and keeps distinct branches',()=>{
  const {rankSearch}=load('../src/services/discover-categories.ts',{});
  const a={title:'Café Élan',category:'cafe',features:[],id:'a',address:'1 Street'};
  const matches=rankSearch([{...a,id:'b',title:'Café Élan North'},a,{...a,id:'dup'},{...a,id:'c',address:'2 Street'}],'cafe elan');
  assert.deepEqual([...matches].map(c=>c.id),['a','c','b']);
});

test('UK and Canadian activity searches use focused terms, regional alternatives and venue evidence',()=>{
  const {matchesDiscoveryCategory:matches,matchesCulture}=load('../src/services/discover-categories.ts',{});
  const {countryFor,cultureQueryFor,alternateQuery}=load('../src/services/culture.ts',{});
  const card={source:'google_places',title:'Local spot',category:'restaurant',features:[],description:'Nigeria Street'};
  const ng=countryFor('ng');
  assert.equal(cultureQueryFor('food',ng),'Nigerian restaurants');
  assert.equal(cultureQueryFor('music',null),'live music venues');
  assert.equal(alternateQuery('discover',ng,'England'),'Nigerian cultural centre');
  assert.equal(alternateQuery('bowling',null,'Québec'),'salons de quilles');
  assert.equal(alternateQuery('discover',null,'Scotland'),'');
  assert.equal(matchesCulture({...card,title:'Suya House'},ng),true);
  assert.equal(matchesCulture({...card,title:'West African Cuisine'},ng),false);
  assert.equal(matchesCulture({...card,title:'Jollof Kitchen'},ng),false);
  assert.equal(matchesCulture({...card,category:'thai_restaurant'},countryFor('th')),true);
  assert.equal(matchesCulture({...card,category:'sushi_restaurant'},countryFor('jp')),true);
  for(const [key,title] of [['bowling','Salle de quilles'],['art','Musée du Québec'],['skating','Patinoire'],['climbing','Escalade'],['breweries','Microbrasserie'],['walks','Sentier du fleuve'],['football','Town AFC'],['tea','The Teahouse'],['theatre','Théâtre royal']]){
    assert.ok(matches({...card,title,category:'place'},key),title);
  }
  assert.equal(matches({...card,weekdayHours:['Thursday: 5:00 PM – 1:00 AM']},'late-night'),true);
  assert.equal(matches({...card,weekdayHours:['Thursday: 5:00 AM – 11:00 AM']},'late-night'),false);
  assert.equal(matches({...card,title:'Poke Bowl'},'bowling'),false);
});

test('ticket rail intersects the selected activity and culture without matching addresses',()=>{
  const {ticketFitsLens}=load('../src/services/discover-categories.ts',{});
  const lens={slug:'ng',aliases:['Nigerian','Nigeria']};
  const show={title:'Nigerian Comedy Night',category:'Comedy',subtitle:'England'};
  assert.equal(ticketFitsLens(show,'comedy',lens),true);
  assert.equal(ticketFitsLens(show,'sports',lens),false);
  assert.equal(ticketFitsLens({...show,title:'Open mic',subtitle:'Nigeria Street'},'comedy',lens),false);
});

test('merge duplicate listings without hiding other branches', () => {
  const {filteredPlaces} = load('../src/services/discover-categories.ts',{});
  const card = {type:'place',id:'1',title:'Cafe',city:'London',country:'GB',address:'1 High Street'};
  const results = filteredPlaces([card,{...card,id:'2',title:'CAFE'},{...card,id:'3',address:'2 High Street'}],'discover');
  assert.equal(results.map(c=>c.id).join(','),'1,3');
});

const mapActivities = load('../src/services/activities.ts', {});
const bubbles = load('../src/maps/bubbles.ts', {
  './model': geo,
  '../services/activities': mapActivities,
  '../services/browse': load('../src/services/browse.ts', {}),
  '../services/surprise': load('../src/services/surprise.ts', {}),
});
const moment = Date.parse('2026-12-18T19:00:00Z');
const zone = 'Europe/London';
const itemFor = (p) => geo.uniquePlaces([{ ...place, type: 'place', category: 'cafe', features: [], ...p }])[0];
test('map badges distinguish actual trends, saved places, free admission and a matching interest', () => {
  const reason = (p, profile) => bubbles.highlight(itemFor(p), moment, zone, new Set(), profile);
  assert.equal(reason({ popular: true, providerRating: 5 }), undefined);
  assert.equal(reason({ trending: true }), 'trending');
  assert.equal(reason({ trending: true, placement: { sponsored: true } }), undefined);
  assert.equal(reason({ minPrice: 0, maxPrice: 50 }), undefined);
  assert.equal(reason({ features: ['free_entry'] }), 'free');
  assert.equal(reason({}, { interests: [] }), undefined);
  assert.equal(reason({}, { interests: ['coffee'] }), 'personal');
  assert.equal(bubbles.highlight(itemFor({}), moment, zone, new Set([place.id])), 'saved');
});
test('map events use the selected local evening and require confirmed start and end times for live status', () => {
  const event = { type: 'event', startsAt: '2026-12-18T20:00:00Z' };
  const reason = (p, z = zone) => bubbles.highlight(itemFor(p), moment, z, new Set());
  assert.equal(reason(event), 'tonight');
  assert.equal(reason(event, 'America/Vancouver'), undefined);
  assert.equal(reason({ ...event, startsAt: '2026-12-19T02:00:00Z' }, 'America/Vancouver'), 'tonight');
  const live = { ...event, startsAt: '2026-12-18T18:00:00Z', endsAt: event.startsAt };
  assert.equal(reason(live), 'live');
  assert.equal(reason({ ...live, endsAt: undefined }), undefined);
  assert.equal(reason({ ...live, startsAt: '2026-12-18' }), undefined);
  assert.equal(mapActivities.activeEvent(live, Date.parse(live.endsAt), zone), false);
});
test('dense areas have a bounded photo budget, prioritise trends and preserve clusters', () => {
  const size = { width: 1000, height: 1000 };
  const items = Array.from({ length: 36 }, (_, i) => itemFor({ id: String(i),
    latitude: 51.48 + Math.floor(i / 6) * .008, longitude: -.14 + (i % 6) * .008,
    image: { url: 'https://example.invalid/' + i }, trending: i === 35 }));
  const groups = geo.clusters(items, london, size.width, size.height);
  const result = bubbles.mapBubbles(groups, london, size, '34', moment, zone, new Set());
  assert.equal(result.size, 8);
  assert.equal(result.get('35').reason, 'trending');
  assert.ok(result.has('34'));
  const clustered = geo.clusters([items[0], { ...items[0], id: 'duplicate' }], london, 400, 380);
  assert.equal(bubbles.mapBubbles(clustered, london, size, '0', moment, zone, new Set()).size, 0);
  assert.equal(bubbles.mapBubbles(groups, london, { width: 0, height: 0 }, '0', moment, zone, new Set()).size, 0);
});
test('bubbles protect contributor credits and Apple previews cannot pick a Google fallback image', () => {
  const photo = { source: 'google_places', url: 'https://example.invalid/photo', authors: [{displayName:'Credit'}] };
  const item = itemFor({ image: photo, gallery: [photo], trending: true });
  const fromMap = (google, id) => bubbles.mapBubbles(geo.clusters(geo.plotItems([item],google), london, 400, 440),
    london, { width: 400, height: 440 }, id, moment, zone, new Set()).get(item.id);
  assert.equal(fromMap(true).photo, undefined);
  assert.equal(fromMap(true,item.id).photo, photo.url);
  assert.equal(fromMap(false,item.id).photo, undefined);
  assert.equal(geo.plotItems([item],false)[0].place.gallery.length, 0);
  assert.equal(geo.canPlot(itemFor({source:'openstreetmap'}), false), true);
  assert.equal(geo.canPlot(itemFor({source:'google_places'}), false), false);
});
test('10,000 coordinates resolve to bounded tap targets without losing places', () => {
  const items = Array.from({length:10000}, (_,i) => itemFor({ id:String(i), trending:true,
    latitude:51.48+Math.floor(i/100)*.0004, longitude:-.14+(i%100)*.0004 }));
  const groups = geo.clusters(items,london,390,420);
  assert.equal(groups.reduce((n,g) => n+g.items.length,0),10000);
  assert.ok(groups.length < 100);
  assert.equal(bubbles.mapBubbles(groups,london,{width:390,height:420},undefined,moment,zone,new Set()).size,0);
});
test('map gestures collapse controls, a tap restores them, and Back always exits immersive mode', () => {
  const { displayAfter } = load('../src/maps/display.ts', {});
  assert.equal(displayAfter('browse','pan'),'browse');
  assert.equal(displayAfter('browse','expand'),'full');
  assert.equal(displayAfter('full','pan'),'quiet');
  assert.equal(displayAfter('quiet','tap'),'full');
  assert.equal(displayAfter('quiet','select'),'full');
  assert.equal(displayAfter('full','search'),'search');
  assert.equal(displayAfter('search','back'),'full');
  for (const mode of ['full','quiet']) assert.equal(displayAfter(mode,'back'),'browse');
  for (const mode of ['full','quiet','search']) assert.equal(displayAfter(mode,'exit'),'browse');
});
const moodMap = load('../src/maps/moods.ts', {'../services/activities': mapActivities, './model':geo});
test('all map moods check venue evidence and never infer free or open from a search term', () => {
  const match = (key, data) => moodMap.matchesMood(itemFor(data).place, key, moment);
  const eligible = {romantic:'wine_bar',adventure:'rock_climbing',hungry:'restaurant',peaceful:'botanical_garden',
    social:'live_music_venue',rain:'musée',friends:'karaoke',family:'playground',solo:'librairie'};
  for (const [key, category] of Object.entries(eligible)) {
    assert.ok(match(key,{category}),key);
    assert.equal(match(key,{category:'shop',address:category,description:category}),false,key);
  }
  assert.equal(moodMap.moods.length,12);
  assert.equal(match('budget',{}),false);
  assert.ok(match('budget',{priceLevel:'PRICE_LEVEL_FREE'}));
  assert.equal(match('peaceful',{category:'car_park'}),false);
  assert.equal(match('rain',{category:'outdoor_cinema'}),false);
  const open = { openNow:true,checkedAt:moment,closesAt:'2026-12-18T23:00:00Z',utcOffset:0 };
  assert.ok(match('late',open));
  assert.equal(match('late',{...open,utcOffset:-480}),false);
  assert.equal(match('spontaneous',{...open,checkedAt:moment-360000}),false);
  assert.equal(moodMap.suggestedMood(14,true),'rain');
  assert.equal(moodMap.suggestedMood(23,false),'late');
});

const flows = load('../src/maps/flow.ts', {
  './model':geo, '../services/outing-draft':load('../src/services/outing-draft.ts',{}),
});
test('map Flow keeps tap order, toggles a stop, rejects cross-border, fourth and event stops and builds a calendar entry', () => {
  const make = (id, extra={}) => itemFor({id,country:'GB',latitude:51.5+id*.001,...extra});
  const stops = [make(1),make(2),make(3)].reduce(flows.toggleStop,[]);
  assert.equal(flows.toggleStop(stops,make(4)),stops);
  const two = flows.toggleStop(stops,make(2));
  assert.equal(flows.toggleStop(two,make(4,{type:'event'})),two);
  assert.equal(flows.toggleStop(two,make(4,{country:'CA'})),two);
  const entry = flows.flowEntry(two, 'London');
  assert.equal(entry.kind, 'Flow');
  assert.equal(entry.stops.map(s => s.placeId).join(','),'1,3');
  assert.ok(entry.minutes > 120);
  assert.match(flows.leg(two[0],two[1]).distance, / mi$/);
  assert.equal(flows.leg(two[0],make(100)).walk,0);
  assert.match(flows.leg(make(1,{country:'CA'}),two[1]).distance, / km$/);
  const uber = new URL(flows.uberUrl(make(1, {title:'Tea & Cake'})));
  assert.equal(uber.searchParams.get('dropoff[nickname]'),'Tea & Cake');
  assert.equal(uber.searchParams.get('dropoff[longitude]'),String(london.longitude));
});

const mapPicks = load('../src/maps/picks.ts', { './model':geo });
test('event pins require actual venue coordinates in the selected country and a secure ticket link', () => {
  const show={id:'abc',title:'Show',startsAt:'2026-12-19T02:00:00Z',detailUrl:'https://example.invalid/tickets',latitude:51.5,longitude:-.12};
  assert.equal(mapPicks.eventPins([show], 'GB').length,1);
  assert.equal(mapPicks.eventPins([show], 'CA').length,0);
  assert.equal(mapPicks.eventPins([{...show, latitude:49.28,longitude:-123.1}], 'CA').length,1);
  assert.equal(mapPicks.eventPins([{...show,latitude:null},{...show,detailUrl:'javascript:bad'}],'GB').length,0);
});
test('area popularity counts only verified organic trends and surprise respects closures and selection', () => {
  const picks=[itemFor({id:'a',trending:true}),itemFor({id:'b',trending:true}),itemFor({id:'c',popular:true,openNow:false,checkedAt:moment}),
    itemFor({id:'d',trending:true,placement:{sponsored:true}})];
  assert.equal(mapPicks.trendingCount({items:picks}),2);
  assert.equal(mapPicks.surprisePool(picks,moment,'a').map(i=>i.id).join(','),'b');
});

test('a search pin covers a neighbourhood consistently in Alberta and the UK', () => {
  for (const [point, country] of [[london, 'GB'], [{ latitude: 52.2681, longitude: -113.8112 }, 'CA']]) {
    const region = geo.pinRegion(point);
    assert.equal(geo.areaIssue(region, country), '');
    assert.ok(geo.inside(point, geo.bounds(region)));
    assert.ok(geo.metersFrom(point, { ...point, longitude: point.longitude + region.longitudeDelta / 2 }) > 1900);
    assert.ok(geo.sameRegion(region, { ...region, latitude: region.latitude + 0.00001 }));
    assert.ok(!geo.sameRegion(region, { ...region, latitude: region.latitude + 0.001 }));
  }
});
