import {getSupabaseAdmin, CORS_HEADERS,jsonResponse} from '../_shared/location.ts';
import {requireMobileAccess} from '../_shared/mobile-access.ts';

function authorized(req: Request, key:string, header:string) {
  const expected=Deno.env.get(key);
  return !!expected && req.headers.get(header)===expected;
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS') return new Response(null,{headers:CORS_HEADERS});
  if(req.method!=='POST') return jsonResponse({error:'POST required'},405);
  try {
    const db=getSupabaseAdmin();
    if(authorized(req,'LOCATION_ADMIN_TOKEN','x-admin-token')){
      const [health,reports]=await Promise.all([
        db.from('discovery_health').select('*').gte('day',new Date(Date.now()-7*86400000).toISOString().slice(0,10)).order('day',{ascending:false}).limit(1000),
        db.from('discovery_reports').select('*').order('reported',{ascending:false}).limit(250)
      ]);
      if(health.error||reports.error) throw new Error();
      return jsonResponse({health:health.data,reports:reports.data});
    }
    if(authorized(req,'ONTARIO_INGESTION_SECRET','x-ingestion-secret')){
      const {kind,rows,source,began,path,content}=await req.json();
      if (kind === 'us-tile') {
        if (typeof path !== 'string' || !/^[0-9a-f]{5}\/[a-z-]+-\d+\.json\.gz$/.test(path) ||
            typeof content !== 'string' || content.length > 6990508) return jsonResponse({error:'Invalid file'},400);
        const bytes = Uint8Array.from(atob(content), c => c.charCodeAt(0));
        if (bytes[0] !== 31 || bytes[1] !== 139) return jsonResponse({error:'Expected gzip'},400);
        const { data: used, error } = await db.rpc('discovery_storage_bytes');
        // Leave room for profile photos and concurrent workers. Never auto-upgrade.
        if (error || used == null || !Number.isFinite(Number(used))) throw new Error();
        if (Number(used) + bytes.length > 800000000) return jsonResponse({error:'File storage limit'},409);
        const result = await db.storage.from('us-open-places').upload(path, bytes, {
          contentType: 'application/gzip', cacheControl: '300', upsert: true,
        });
        if (result.error) throw result.error;
        return jsonResponse({bytes:bytes.length});
      }
      const places=kind==='places';
      if(kind==='finish' && ['GoodGym','City of Toronto','City of Red Deer'].includes(source)
        && Date.parse(began)>Date.now()-3600000 && Date.parse(began)<=Date.now()){
        const {error}=await db.from('discovery_public_events').delete().eq('source',source).lt('refreshed',began);
        if(error) throw new Error();
        return jsonResponse({ok:true});
      }
      if((!places && kind!=='events')||!Array.isArray(rows)||!rows.length||rows.length>500)
        return jsonResponse({error:'Invalid batch'},400);
      const refreshed=new Date().toISOString();
      const fields=places?'id ref country city lat lng title kind tags details':'id source title venue country city zone lat lng starts ends category price url';
      const items=rows.map(row=>Object.fromEntries([...fields.split(' ').map(k=>[k,row[k]]),['refreshed',refreshed]]));
      const {error}=await db.from(places?'discovery_open_places':'discovery_public_events').upsert(items,{onConflict:'id'});
      if(error) throw new Error();
      return jsonResponse({count:items.length});
    }
    const blocked=await requireMobileAccess(req);
    if(blocked) return blocked;
    const {country,city,activity,place,reason}=await req.json();
    if(!['CA','GB','US'].includes(country)||typeof city!=='string'||!city||city.length>100||
      !/^[a-z0-9-]{1,80}$/.test(activity)||!/^([a-f0-9-]{36}|google:[\w-]{1,160})$/.test(place)
      ||!['closed','incorrect','unrelated'].includes(reason)) return jsonResponse({error:'Invalid report'},400);
    const {error}=await db.from('discovery_reports').upsert({country,city,activity,place_id:place,reason,reported:new Date().toISOString()});
    if(error) throw new Error();
    return jsonResponse({ok:true});
  } catch {return jsonResponse({error:'Discovery update failed'},503);}
});
