import { getSupabaseAdmin, readLocationCache, writeLocationCache, sha256Hex } from './location.ts';

type Db = ReturnType<typeof getSupabaseAdmin>;
type Row = Record<string, any>;

export function openPlace(p: Row, distanceMeters?: number) {
  const { fee, hours, phone, website, address, opened } = p.details;
  return {
    id: p.id, title: p.title, source: 'openstreetmap', type: 'place', category: p.kind,
    address, city: p.city, country: p.country, latitude: p.lat, longitude: p.lng, distanceMeters,
    website, phone, weekdayHours: hours ? [hours] : [],
    priceLevel: fee === 'no' ? 'PRICE_LEVEL_FREE' : undefined,
    features: [...p.tags.map((t: string) => 'activity:' + t), ...(fee === 'yes' ? ['paid'] : [])],
    opened, firstSeen: p.first_seen, sourceLink: 'https://www.openstreetmap.org/' + p.ref,
  };
}

export async function publicEvents(db: Db, country: string, lat: number, lng: number,
  from: number, until: number, km: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
  const { data, error } = await db.rpc('discovery_local_events', {
    p_country:country,p_lat:lat,p_lng:lng,p_from:new Date(from).toISOString(),
    p_until:new Date(until).toISOString(),p_km:km
  });
  if (error) console.warn('Public event index unavailable',error.code);
  return ((data || []) as Row[]).map(({item:e,meters})=>({
    id:e.id,type:'event' as const,title:e.title,subtitle:[e.venue,e.city].join(', '),city:e.city,
    startsAt:e.starts,endsAt:e.ends,venueTimeZone:e.zone,category:e.category,source:e.source,
    priceLabel:e.price===0?'Free':e.price!=null?(country==='GB'?'£':'$')+e.price:undefined,
    minPrice:e.price??undefined,actionLabel:'Event details',detailUrl:e.url,distanceMeters:meters,
    latitude:e.lat,longitude:e.lng
  }));
}

// Coarse cells only. Share forecasts until provider expiry, never send precise GPS.
export async function forecast(db: Db, latitude: number, longitude: number) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
  const lat=latitude.toFixed(1),lon=longitude.toFixed(1);
  const key=await sha256Hex('met-v1/'+lat+'/'+lon);
  const prior=await readLocationCache(db,key);
  if(prior) return prior;
  const res=await fetch('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat='+lat+'&lon='+lon,{
    headers:{'User-Agent':'Echoocity/1.0 https://echoocity.com'},signal:AbortSignal.timeout(1300)
  });
  if(!res.ok) return;
  const point=(await res.json()).properties?.timeseries?.[0];
  const temp=point?.data?.instant?.details?.air_temperature;
  const rain=point?.data?.next_1_hours?.details?.precipitation_amount;
  if(!Number.isFinite(temp)||!Number.isFinite(rain)||Math.abs(Date.parse(point.time)-Date.now())>7200000) return;
  const result={temp:Math.round(temp),rain:rain>0,time:point.time};
  const ttl=(Date.parse(res.headers.get('expires')||'')-Date.now())/1000;
  await writeLocationCache(db,key,result,Math.max(600,Math.ceil(ttl)||1800));
  return result;
}

export async function measure(db: Db, country:string, city:string, activity:string, cards:Row[],
  failed:boolean, started:number, duplicates=0, expired=0) {
  const {error}=await db.rpc('discovery_measure',{
    p_country:country,p_city:city,p_activity:activity,p_count:cards.length,p_failed:failed,
    p_photos:cards.filter(c=>c.image?.url||c.imageUrl).length,
    p_priced:cards.filter(c=>c.minPrice!=null||c.features?.includes('paid')||(c.priceLevel&&c.priceLevel!=='PRICE_LEVEL_UNSPECIFIED')).length,
    p_hours:cards.filter(c=>c.weekdayHours?.length||c.startsAt).length,
    p_duplicates:duplicates,p_expired:expired,p_elapsed:Date.now()-started
  });
  if(error) console.warn('Discovery health unavailable',error.code);
}
