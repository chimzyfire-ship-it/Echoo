import { usVenue } from '../_shared/us-venues.ts';
import tzLookup from 'npm:@photostructure/tz-lookup@11.8.0';
import { mobileDb, mobileJson, mobileUser, requireMobileAccess } from '../_shared/mobile-access.ts';
import { fresh, nearby, googleVenue, google, uuid, type Venue } from './checks.ts';

async function resolve(db: ReturnType<typeof mobileDb>, id: string): Promise<Venue | null> {
  const places = () =>
    db
      .from('canonical_places')
      .select('id,latitude,longitude,country_code,admin_area_1,municipality,city,timezone,google_place_id')
      .eq('location_status', 'published')
      .in('country_code', ['CA', 'GB', 'US']);
  let canonical = id;
  if (uuid.test(id)) {
    const { data, error } = await db
      .from('location_entities')
      .select('place_id')
      .eq('status', 'published')
      .in('country_code', ['CA', 'GB', 'US'])
      .or('id.eq.' + id + ',entity_id.eq.' + id)
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      const us = await usVenue(db, id);
      if (us?.city) return { key: us.id, latitude: us.lat, longitude: us.lng, country: 'US',
        city: us.city, region: us.details.region || '', zone: tzLookup(us.lat, us.lng) };
      const { data: open, error: openError } = await db.from('discovery_open_places')
        .select('id,country,city,lat,lng,details').eq('id', id)
        .gte('refreshed', new Date(Date.now() - 35 * 86400000).toISOString()).maybeSingle();
      if (openError) throw openError;
      if (open?.city) return {
        key: open.id, latitude: open.lat, longitude: open.lng, country: open.country,
        city: open.city, region: open.details?.region || '', zone: tzLookup(open.lat, open.lng),
      };
    }
    canonical = data?.place_id || id;
  }
  const { data: p, error } = await (
    google.test(id) ? places().eq('google_place_id', id.slice(7)) : places().eq('id', canonical)
  ).maybeSingle();
  if (error) throw error;
  const key = p?.google_place_id ? 'google:' + p.google_place_id : id;
  if (p?.timezone && (p.municipality || p.city)) {
    return {
      key: p.google_place_id ? key : p.id,
      canonical: p.id,
      latitude: p.latitude,
      longitude: p.longitude,
      country: p.country_code,
      region: p.admin_area_1 || '',
      city: p.municipality || p.city,
      zone: p.timezone,
    };
  }
  const apiKey = Deno.env.get('GOOGLE_PLACES_API_KEY') || Deno.env.get('GOOGLE_MAPS_API_KEY');
  if (!google.test(key) || !apiKey) return null;
  const response = await fetch('https://places.googleapis.com/v1/places/' + key.slice(7), {
    headers: { 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'id,location,addressComponents,utcOffsetMinutes' },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;
  const venue = googleVenue(key, await response.json());
  return venue && { ...venue, canonical: p?.id };
}

Deno.serve(async (req) => {
  try {
    const denied = await requireMobileAccess(req);
    if (denied) return denied;
    const user = await mobileUser(req);
    if (!user) return mobileJson({ error: 'Sign in to verify.' }, 401);
    const db = mobileDb();
    const body = await req.json().catch(() => null);
    if (req.method !== 'POST' || typeof body?.id !== 'string' || !uuid.test(body.id) || body.owner !== user.id)
      return mobileJson({ error: 'Invalid outing.' }, 400);
    const { id, index, fix, stops } = body;
    if (body.action === 'start') {
      if (
        !Array.isArray(stops) ||
        !stops.length ||
        stops.length > 30 ||
        !stops.every((s) => s === null || (typeof s === 'string' && (uuid.test(s) || google.test(s))))
      )
        return mobileJson({ error: 'Invalid stops.' }, 400);
      const { error } = await db
        .from('member_outing_runs')
        .upsert({ id, user_id: user.id, stops }, { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw error;
      await db
        .from('member_outing_runs')
        .delete()
        .eq('user_id', user.id)
        .lt('started_at', new Date(Date.now() - 86400000).toISOString());
      return mobileJson({ ok: true });
    }
    if (body.action !== 'verify') return mobileJson({ error: 'Invalid action.' }, 400);
    const { data: run, error } = await db
      .from('member_outing_runs')
      .select('started_at,stops,results')
      .eq('user_id', user.id)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!run || Date.now() - Date.parse(run.started_at) >= 86400000)
      return mobileJson(
        { error: 'This outing is unavailable for verification. You can still log visits manually.' },
        409,
      );
    if (!Number.isInteger(index) || index < 0 || index >= run.stops.length || !run.stops[index])
      return mobileJson({ error: 'This stop has no verified listing.' }, 422);
    if (run.results[index]) return mobileJson(run.results[index]);
    if (!fresh(fix, Date.parse(run.started_at), Date.now()))
      return mobileJson({ error: 'Try again with a fresh, precise location.' }, 422);
    const stop = run.stops[index];
    const venue = await resolve(db, stop);
    if (!venue) return mobileJson({ error: 'We could not confirm this venue. Try again or log it manually.' }, 422);
    if (!nearby(fix, venue))
      return mobileJson({ error: 'Move within 150 metres of the venue and try again.' }, 422);
    const result = await db.rpc('record_outing_visit', {
      p_user: user.id,
      p_run: id,
      p_index: index,
      p_stop: stop,
      p_venue: venue.key,
      p_place: venue.canonical ?? null,
      p_country: venue.country,
      p_region: venue.region,
      p_city: venue.city,
      p_zone: venue.zone ?? null,
      p_offset: venue.offset ?? null,
    });
    if (result.error) throw result.error;
    return mobileJson(result.data);
  } catch {
    return mobileJson({ error: 'Could not confirm arrival. Retry to check your points.' }, 503);
  }
});
