const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function backend(fetch) {
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const exports = {}; cache.set(file, exports);
    let source = readFileSync(file, 'utf8');
    if (file.endsWith('explore-search/index.ts')) source += '\nexport { v2ExploreResponse };';
    const js = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    vm.runInNewContext(js, {exports, fetch, Request, Response, URL, AbortController, setTimeout, clearTimeout, console,
      Deno:{serve(){},env:{get:key=>key==='GOOGLE_PLACES_DIRECTORY_ENABLED' ? 'true':key==='GOOGLE_PLACES_API_KEY' ? 'fixture-key':undefined}},
      require(name) {
        if (name==='../_shared/location.ts'||name==='./location.ts') return {readLocationCache:async()=>null,writeLocationCache:async()=>{},sha256Hex:async()=> 'fixture-cache'};
        return load(path.resolve(path.dirname(file), name));
      },
    });
    return exports;
  }
  return load(path.resolve(__dirname,'../../supabase/functions/explore-search/index.ts'));
}

async function explore(city, fetch) {
  const {v2ExploreResponse} = backend(fetch);
  const rpcCalls = [];
  const result = await v2ExploreResponse({
    req:new Request('https://echoo.test/functions/v1/explore-search'),
    supabase:{rpc:async(name,input)=>{rpcCalls.push({name,input});return {data:[],error:null};}},
    query:'bowling alleys', inventoryQuery:'bowling', intent:{id:'search',label:'Search',providerQuery:'bowling alleys'},
    city:{name:city,coverageLevel:'municipality'},cityFilter:city,limit:20,radiusMeters:25000,
    category:null,cultureSlug:null,featureSlugs:[],preferenceFeatureSlugs:[],cursor:null,includeLiveFallback:true,
  });
  return {result,rpcCalls};
}

test('live activity cards appear in the main results and each selected city reaches both providers', async()=>{
  for (const city of ['Toronto','Ottawa','Hamilton','Mississauga']) {
    let googleQuery;
    const {result,rpcCalls} = await explore(city,async(_url,options)=>{
      googleQuery=JSON.parse(options.body).textQuery;
      return new Response(JSON.stringify({places:[{id:'fixture-bowling',displayName:{text:'Fixture Lanes'},types:['bowling_alley','establishment'],location:{latitude:43,longitude:-79},formattedAddress:`1 Test St, ${city}`,addressComponents:[{types:['country'],shortText:'CA'},{types:['administrative_area_level_1'],shortText:'ON'},{types:['locality'],longText:city}]}]}));
    });
    assert.equal(rpcCalls[0].input.p_city,city);
    assert.equal(rpcCalls[0].input.p_query,'bowling');
    assert.ok(googleQuery.includes(`in ${city}, Ontario`));
    assert.equal(result.all.items.length,1);
    assert.equal(result.all.items[0].title,'Fixture Lanes');
    assert.equal(result.all.items[0].city,city);
    assert.equal(result.all.items[0].community,undefined);
    assert.ok(result.all.items[0].features.includes('bowling alley'));
    assert.equal(result.meta.liveSearch.status,'available');
  }
});

test('provider outage is different from a successful search with no matches', async()=>{
  const failed = await explore('Ottawa',async()=>new Response(JSON.stringify({error:{details:[{reason:'BILLING_DISABLED'}]}}),{status:403}));
  assert.equal(failed.result.all.items.length,0);
  assert.equal(failed.result.meta.liveSearch.reason,'billing_disabled');
  const empty = await explore('Ottawa',async()=>new Response(JSON.stringify({places:[]})));
  assert.equal(empty.result.all.items.length,0);
  assert.equal(empty.result.meta.liveSearch.status,'available');
});

test('UK Culture Lens joins approved country tags with nearby provider results and rejects cross-border cards',async()=>{
  let query;
  const {v2ExploreResponse}=backend(async(_url,options)=>{
    query=JSON.parse(options.body);
    const place={id:'local',displayName:{text:'Suya House'},types:['restaurant'],location:{latitude:53.48,longitude:-2.24}};
    return new Response(JSON.stringify({places:['GB','CA'].map(country=>({...place,id:country,addressComponents:[{types:['country'],shortText:country}]}))}));
  });
  const filters={};
  const db={rpc:async()=>({error:{code:"PGRST202"}}),from(table){
    assert.equal(table,'location_entities');
    return {select(){return this},eq(k,v){filters[k]=v;return this},order(){return this},limit:async()=>({data:[{
      id:'local-venue',city:'Manchester',title:'Community kitchen',latitude:53.48,longitude:-2.24,country_code:'GB',category:'restaurant'
    }]})};
  }};
  const result=await v2ExploreResponse({
    req:new Request('https://echoo.test/functions/v1/explore-search'),supabase:db,
    query:'Nigerian restaurants',inventoryQuery:'nigerian',intent:{id:'discover',label:'Discover'},
    city:{country:'GB',name:'Manchester',lat:53.48,lng:-2.24,liveOnly:true,provinceName:'England',coverageLevel:'municipality'},
    cityFilter:'Manchester',limit:20,radiusMeters:25000,category:null,cultureSlug:'ng',featureSlugs:[],preferenceFeatureSlugs:[],cursor:null,includeLiveFallback:true,
  });
  assert.equal(filters['culture_entity_tags.culture_catalog.slug'],'nigerian');
  assert.equal(filters['culture_entity_tags.review_status'],'approved');
  assert.equal(filters.country_code,'GB');
  assert.equal(query.regionCode,'GB');
  assert.ok(query.textQuery.includes('Manchester, England, United Kingdom'));
  assert.equal(query.strictTypeFiltering,undefined);
  assert.deepEqual(Array.from(result.all.items,c=>c.id),['local-venue','google:GB']);
  assert.ok(result.all.items[0].features.includes('culture:ng'));
});

test('ranked catalogue includes Canadian and UK markets outside Ontario', async () => {
  const {v2ExploreResponse} = backend(async () => Response.json({places:[]}));
  for (const [name,country,lat,lng] of [
    ['Edmonton','CA',53.55,-113.49], ['Quebec City','CA',46.81,-71.21],
    ['Manchester','GB',53.48,-2.24], ['Cardiff','GB',51.48,-3.18],
    ['Glasgow','GB',55.86,-4.25], ['Belfast','GB',54.6,-5.93],
  ]) {
    const result = await v2ExploreResponse({
      req:new Request('https://echoo.test/functions/v1/explore-search'),
      supabase:{rpc:async (rpc,args)=>{
        if (rpc==='discovery_measure') return {error:null};
        if (rpc==='discovery_local_places') {
          assert.equal(args.p_text,'restaurant');
          assert.equal(args.p_country,country);
          assert.equal(args.p_lat,lat);
          return {data:[]};
        }
        assert.equal(rpc,'search_discovery_owned_entities_v3');
        assert.equal(args.p_country,country);
        assert.equal(args.p_city,name);
        assert.equal(args.p_lat,lat);
        return {data:[{id:'local',city:name,entity_type:'place',title:'Local Kitchen',
          category:'restaurant',cover_url:'https://example.com/owned.jpg'}]};
      }},
      query:'restaurants',inventoryQuery:'restaurant',intent:{id:'food',label:'Food'},
      city:{country,name,lat,lng,liveOnly:true,coverageLevel:'municipality'},cityFilter:name,
      limit:20,radiusMeters:25000,category:null,cultureSlug:null,featureSlugs:[],
      preferenceFeatureSlugs:[],cursor:null,includeLiveFallback:true,
    });
    assert.equal(result.all.items[0].country,country);
    assert.equal(result.all.items[0].title,'Local Kitchen');
  }
});

test('area cafés use local records and retain independent map coordinates for a provider duplicate', async () => {
  const lat = 52.2681, lng = -113.8112;
  const venue = { id: 'osm-real-id', title: 'Corner Coffee', lat, lng, country: 'CA',
    city: 'Red Deer', ref: 'node/123', kind: 'cafe', details: {}, tags: ['cafes-specialty-coffee'] };
  const {v2ExploreResponse} = backend(async () => Response.json({ places: [{
    id: 'provider-cafe', displayName: { text: venue.title }, types: ['cafe'],
    location: { latitude: lat, longitude: lng }, addressComponents: [{ types: ['country'], shortText: 'CA' }],
  }] }));
  const reply = await v2ExploreResponse({
    req: new Request('https://echoo.test/functions/v1/explore-search'),
    supabase: { rpc: async (name, args) => {
      if (name === 'discovery_local_places') {
        assert.equal(args.p_text, 'cafe');
        assert.ok(Math.abs(args.p_lat - lat) < 0.00001);
        return { data: [{ item: venue, meters: 0 }, { item: { ...venue, lat: lat + 0.2, id: 'outside' }, meters: 22200 }] };
      }
      return { data: [] };
    } },
    city: { name: 'Red Deer', country: 'CA', lat, lng, coverageLevel: 'municipality' },
    query: 'coffee shops', intent: { id: 'cafes' }, cityFilter: null, limit: 20,
    mapArea: { south: lat - .015, north: lat + .015, west: lng - .02, east: lng + .02 },
    radiusMeters: 2300, featureSlugs: [], preferenceFeatureSlugs: [], includeLiveFallback: true,
  });
  assert.equal(reply.location.scope, 'map_area');
  assert.deepEqual(Array.from(reply.all.items, item => item.id), ['google:provider-cafe']);
  assert.equal(reply.meta.mapAlternates['google:provider-cafe'].source, 'openstreetmap');
});
