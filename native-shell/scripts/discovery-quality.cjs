// Run with a short-lived member token. Never print tokens, search text or venue data.
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = name => readFileSync(path.join(__dirname,'../src/services/'+name+'.ts'),'utf8');
function load(name, deps={}) {
  const exports = {};
  const {outputText} = ts.transpileModule(source(name),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  });
  new Function('exports','require',outputText)(exports,id=>deps[id]||{});
  return exports;
}
const {FEATURED_MARKETS} = load('location');
const culture = load('culture');
const categories = load('discover-categories');
const config = source('supabase');
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || config.match(/SUPABASE_URL \?\? '([^']+)'/)[1];
const apikey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || config.match(/SUPABASE_ANON_KEY \?\? '([^']+)'/)[1];
const token = process.env.ECHOO_MEMBER_TOKEN;
const prices = Number(process.env.ECHOO_SEARCH_COST_USD);
const markets = ['Edmonton','Quebec City','Vancouver','Manchester','Cardiff','Belfast','Glasgow','London'];
const cases = ['food','music','cafes','art','discover:ng','food:jm','hiking','theatre'];
async function run(){
  const report=[];
  for (const [i,name] of markets.entries()){
    const market=FEATURED_MARKETS.find(m=>m.name===name);
    const [key,slug]=cases[i].split(':');
    const lens=slug?culture.countryFor(slug):null;
    const req=categories.discoveryCategoryRequest(key);
    const started=Date.now();
    const row={city:name,activity:cases[i],requests:0,status:'ok'};
    const cards=[];
    async function search(query,expandNearby=false){
      row.requests++;
      const res=await fetch(url+'/functions/v1/explore-search',{
        method:'POST',signal:AbortSignal.timeout(15000),
        headers:{apikey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
        body:JSON.stringify({version:2,market,city:name,query,intent:expandNearby?'search':req.intent,
          limit:20,includeLiveFallback:true,cultureSlug:slug,expandNearby})
      });
      if(!res.ok)throw Error('HTTP '+res.status);
      const result=await res.json();
      if(!result.supported||result.location?.country!==market.country||result.location?.city!==name)throw Error('market mismatch');
      for(const lane of [result.all,result.nearby,result.recommended]){
        for(const card of lane.items){
          if(card.country&&card.country!==market.country)throw Error('country mismatch');
          cards.push(card);
        }
      }
      if(result.meta?.liveSearch?.status==='unavailable')row.status='provider unavailable';
      if(result.meta?.catalogueFailure)row.status='catalogue unavailable';
      return categories.filteredPlaces(cards,key,lens);
    }
    try{
      let matches=await search(culture.cultureQueryFor(req.query||req.intent,lens));
      const alt=culture.alternateQuery(key,lens,market.region);
      if(matches.length<4&&alt&&row.status==='ok')matches=await search(alt,true);
      row.results=matches.length;
      row.photos=matches.filter(c=>c.image?.url).length;
      if(!matches.length&&row.status==='ok')row.status='empty';
    }catch(e){row.status=/^(HTTP \d+|market mismatch|country mismatch)$/.test(e.message)?e.message:'request failed';}
    row.ms=Date.now()-started;
    report.push(row);
    if(/^HTTP (401|402|403|429)$/.test(row.status))break;
  }
  console.table(report);
  const sum=k=>report.reduce((n,r)=>n+(r[k]||0),0);
  console.log({empty:report.filter(r=>r.status==='empty').length,failures:report.filter(r=>!['empty','ok'].includes(r.status)).length,
    averageMs:Math.round(sum('ms')/report.length),photoCoverage:sum('results')?Math.round(100*sum('photos')/sum('results'))+'%':'n/a',
    requests:sum('requests'),estimatedSearchCostUSD:Number.isFinite(prices)&&token?prices*sum('requests'):'unpriced'});
  if(report.some(r=>r.status!=='ok'))process.exitCode=1;
}
run().catch(()=>{console.error('Quality run failed');process.exitCode=1;});
