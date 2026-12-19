const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { gzipSync } = require('node:zlib');
const file = name => readFileSync(path.resolve(__dirname, name), 'utf8');
function load(name, imports = {}, globals = {}) {
  const js = ts.transpileModule(file(name), {compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,
  }}).outputText;
  const out = {};
  new Function('exports','require',...Object.keys(globals),js)(out, key => imports[key] ?? {}, ...Object.values(globals));
  return out;
}
const towns = require('../src/content/us-towns.json');
const zips = require('../src/content/us-zip-areas.json');
const loc = load('../src/services/location.ts', { '../content/us-towns.json':towns, '../content/us-zip-areas.json':zips });
const maps = load('../src/maps/model.ts', {'../services/location':loc});
const backend = load('../../supabase/functions/_shared/markets.ts');
const us = load('../../supabase/functions/_shared/us-venues.ts');
const auth = load('../src/services/auth.ts');
const {areaZone} = load('../src/services/browse.ts', {'@photostructure/tz-lookup':require('@photostructure/tz-lookup')});

test('every bundled US town, subdivision and ZIP is in both app and server search windows', () => {
  assert.equal(Object.keys(towns).length,56);
  assert.equal(new Set(loc.searchFeatured('US','').map(m=>m.region)).size,56);
  const check = (lat,lng) => {
    assert.ok(backend.inMarket('US',lat,lng),lat+', '+lng);
    assert.ok(maps.inMarket('US',lat,lng));
  };
  for (const rows of Object.values(towns)) for (const row of rows.split('\n')) {
    const [name,id,y,x] = row.split('|');
    assert.ok(name && /^\d{7,10}$/.test(id));
    check(y/1e4,x/1e4);
  }
  for (const [y,x] of Object.values(zips)) check(y/1e4,x/1e4);
  for (const code of ['PR','AS','GU','VI','MP']) assert.equal(backend.countryForProvider(code),'US');
  for (const [y,x] of [[51.5,-0.12],[19.43,-99.13],[NaN,-93],[40,181]]) assert.equal(backend.inMarket('US',y,x),false);
});
test('manual selection survives duplicated town names, ZIPs with leading zeros and legacy Ontario choices',()=>{
  for (const [query,region] of [['Portland ME','Maine'],['Portland, OR','Oregon'],['Springfield IL','Illinois'],['Bar Harbor, Maine','Maine'],['Hagatna','Guam'],['San Juan PR','Puerto Rico']]) {
    const choice=loc.searchFeatured('US',query)[0];
    assert.equal(choice?.region,region,query);
    assert.deepEqual(loc.manualMunicipalityLocation(loc.marketKey(choice)).market,choice);
  }
  assert.equal(loc.searchFeatured('US','02108-1234')[0].name,'02108');
  assert.equal(loc.manualMunicipalityLocation('London').market,undefined);
  assert.equal(loc.manualMunicipalityLocation('GB:London').market.country,'GB');
  assert.equal(loc.manualMunicipalityLocation('Portland'),null);
  for (const [query,zone] of [['Chicago','America/Chicago'],['Phoenix','America/Phoenix'],['Honolulu','Pacific/Honolulu'],['Anchorage','America/Anchorage'],['Seattle','America/Los_Angeles']])
    assert.equal(areaZone({market:loc.searchFeatured('US',query)[0]}),zone);
});
test('US venue files filter by distance, activity and name, handle the date line and restore saved IDs',async()=>{
  const lat=38.91,lng=-77.02;
  const tile=us.cells(lat,lng,0)[0];
  const venue={country:'US',title:'Sun Cafe',id:'ecc'+tile+'-0a21-5bd0-8700-2537075b09f1',lat,lng,kind:'cafe',tags:['coffee']};
  const bytes=gzipSync(JSON.stringify([venue,{...venue,id:'far',lat:46},{...venue,id:'foreign',country:'CA'}]));
  const db={rpc:async(_,args)=>({data:args.p_tiles.includes(tile)?[{path:tile+'/test.gz',refreshed:'1'}]:[]}),
    storage:{from:()=>({download:async()=>({data:new Blob([bytes])})})}};
  const search={p_lat:lat,p_lng:lng,p_km:25,p_text:'sun',p_tag:'coffee'};
  assert.deepEqual(await us.nearbyUS(db,search),[{item:venue,meters:0}]);
  assert.deepEqual(await us.nearbyUS(db,{...search,p_tag:'food'}),[]);
  assert.deepEqual(await us.usVenue(db,venue.id),venue);
  assert.ok(us.cells(52,-179.99,25).includes(us.cells(52,179.99,0)[0]));
});
test('adults only and optional AI permission are enforced before consuming usage',async()=>{
  const today=new Date('2026-12-19T00:00Z');
  for (const dob of [undefined,'','2008-12-20','2008-02-31','2027-01-01']) assert.equal(auth.adultBirthDate(dob,today),false);
  assert.equal(auth.adultBirthDate('2008-12-19',today),true);
  let privacy=null, count=0;
  const db={auth:{getUser:async()=>({data:{user:{id:'user'}}})},rpc:async name=>{
    if(name==='mobile_privacy_for') return {data:privacy};
    if(name==='mobile_access_for') return {data:{active:true}};
    count++; return {data:true};
  }};
  const service=load('../../supabase/functions/_shared/mobile-access.ts', {'https://esm.sh/@supabase/supabase-js@2':{createClient:()=>db}}, {Deno:{env:{get:()=> 'true'}}});
  const req = new Request('https://test.invalid',{headers:{authorization:'Bearer test'}});
  assert.equal((await service.requireMobileAccess(req)).status,403);
  privacy={adult:true,ai:false};
  assert.equal((await service.requireMobileAccess(req,true)).status,403);
  assert.equal(count,0);
  assert.equal(await service.requireMobileAccess(req),null);
  privacy.ai=true;
  assert.equal(await service.requireMobileAccess(req,true),null);
  privacy.ai=false;
  assert.equal((await service.requireMobileAccess(req,true)).status,403);
  assert.equal(count,2);
});

test('forward migrations preserve market filters, privacy history, storage limits and grants',async()=>{
  const {PGlite}=await import('@electric-sql/pglite');
  const db=new PGlite();
  const sql = name=>file('../../supabase/migrations/'+name+'.sql');
  const user='11111111-1111-4111-8111-111111111111';
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text,updated_at timestamptz,metadata jsonb);
      create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
      insert into storage.buckets(id,public) values('profile-photos',true);
      create table public.user_onboarding_profiles(user_id uuid primary key, metadata jsonb default '{}',
         date_of_birth date,completed_at timestamptz,profile_photo_url text);
      set check_function_bodies=off;`);
    const daily=sql('202612180002_discovery_daily');
    for(const table of ['discovery_open_places','discovery_public_events']){
      const start=daily.indexOf('create table public.'+table);
      await db.exec(daily.slice(start,daily.indexOf(');',start)+2));
    }
    for(const [migration,fn] of [['202612160003_discovery_countries','search_discovery_owned_entities_v3'],['202612160001_native_outings','record_outing_visit'],['202612150001_member_calendar','calendar_city']]){
      const source=sql(migration);
      const start=source.indexOf('create function public.'+fn+'(');
      await db.exec(source.slice(start,source.indexOf('$$;',start)+3));
    }
    await db.exec(sql('202612190001_us_discovery'));
    const {rows}=await db.query("select prosrc from pg_proc where proname in ('search_discovery_owned_entities_v3','record_outing_visit','calendar_city')");
    assert.equal(rows.length,3);
    for(const row of rows) assert.match(row.prosrc,/p_country (not )?in \('CA','GB','US'\)/);
    const add=code=>db.exec(`insert into discovery_open_places(id,ref,country,city,lat,lng,title,kind,tags,details)
       values(gen_random_uuid(),'node/1','${code}','Pago Pago',-14.27,-170.7,'Test','cafe','{}','{}')`);
    await assert.rejects(add('CA'),/check constraint/);
    await assert.rejects(add('FR'),/check constraint/);
    await add('US');
    await db.exec('set check_function_bodies=on;');
    await db.exec(sql('202612190002_mobile_privacy'));
    await db.exec(sql('202612190003_us_venue_files'));
    await db.exec(`insert into auth.users values ('${user}');
      insert into user_onboarding_profiles(user_id,date_of_birth,completed_at,mobile_choices)
      values('${user}','1990-01-02',now(),'{"ai":true,"weekend":false,"research":true}');
      update user_onboarding_profiles set mobile_choices=mobile_choices || '{"ai":false}'::jsonb;`);
    const [check]=(await db.query(`select mobile_privacy_for('${user}') flags,
      (select count(*)::int from mobile_choice_history) total,
      (select public from storage.buckets where id='profile-photos') photos,
      has_function_privilege('anon','mobile_privacy_for(uuid)','execute') leaked,
      discovery_storage_bytes()::int used`)).rows;
    assert.deepEqual(check,{flags:{adult:true,ai:false,weekend:false,research:true},total:4,photos:false,leaked:false,used:0});
  } finally { await db.close(); }
});
