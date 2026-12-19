import type { getSupabaseAdmin } from '../_shared/location.ts';
import { isUuid } from '../_shared/linkup.ts';

type Point = { latitude: number; longitude: number };
export type Fix = Point & { accuracy: number; timestamp: number };
export const google = /^google:[A-Za-z0-9_-]{1,160}$/;
const point = (p: Point) =>
  Number.isFinite(p?.latitude) &&
  Math.abs(p.latitude) <= 90 &&
  Number.isFinite(p.longitude) &&
  Math.abs(p.longitude) <= 180;
export function fresh(fix: Fix, now: number) {
  return (
    point(fix) &&
    Number.isFinite(fix.timestamp) &&
    fix.timestamp >= now - 90000 &&
    fix.timestamp <= now + 15000 &&
    Number.isFinite(fix.accuracy) &&
    fix.accuracy >= 0 &&
    fix.accuracy <= 75
  );
}
export function nearby(a: Point, b: Point) {
  if (!point(a) || !point(b)) return false;
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.latitude - b.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((a.longitude - b.longitude) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h)) <= 100;
}
export function publicVenue(types: string[]) {
  const list = types.map((t) => t.toLowerCase().replace(/_/g, ' '));
  if (
    list.some((t) =>
      /school|residen|housing|apartment|lodging|hospital|medical|health|shelter|care home|child|worship|cemetery|funeral/.test(
        t,
      ),
    )
  )
    return false;
  return list.some((t) =>
    /(^| )(restaurant|cafe|café|coffee shop|pub|bar|bakery|cinema|theater|theatre|museum|art gallery|comedy club|concert hall|night club|stadium|bowling alley|book store|community center|community centre|food court|market|shopping mall|cultural center|performing arts theater|park|library|live music venue|zoo|aquarium|sports complex|food|nightlife|arts|culture|entertainment)$/.test(
      t,
    ),
  );
}
export async function resolveVenue(db: ReturnType<typeof getSupabaseAdmin>, id: string) {
  if (google.test(id)) {
    const key = Deno.env.get('GOOGLE_PLACES_API_KEY') || Deno.env.get('GOOGLE_MAPS_API_KEY');
    if (!key) throw new Error('Missing provider');
    const r = await fetch('https://places.googleapis.com/v1/places/' + id.slice(7), {
      headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'id,location,addressComponents,types,businessStatus' },
      signal: AbortSignal.timeout(5500),
    });
    if (!r.ok) throw new Error('Venue unavailable');
    const place = await r.json();
    const country = place.addressComponents?.find((a: { types: string[] }) =>
      a.types.includes('country'),
    )?.shortText;
    if (
      'google:' + place.id !== id ||
      !['CA', 'GB', 'US'].includes(country) ||
      !publicVenue(place.types ?? []) ||
      place.businessStatus?.startsWith('CLOSED') ||
      !point(place.location)
    )
      return null;
    return { key: id, canonical: null, location: place.location as Point };
  }
  if (!isUuid(id)) return null;
  const entity = await db
    .from('location_entities')
    .select('place_id')
    .eq('status', 'published')
    .in('country_code', ['CA', 'GB', 'US'])
    .or('id.eq.' + id + ',entity_id.eq.' + id)
    .limit(1)
    .maybeSingle();
  if (entity.error) throw entity.error;
  const { data: p, error } = await db
    .from('canonical_places')
    .select('id,latitude,longitude,category,google_place_id')
    .eq('id', entity.data?.place_id || id)
    .eq('location_status', 'published')
    .in('country_code', ['CA', 'GB', 'US'])
    .maybeSingle();
  if (error) throw error;
  if (!p || !publicVenue([p.category || '']) || !point(p)) return null;
  return { key: p.google_place_id ? 'google:' + p.google_place_id : p.id, canonical: p.id, location: p };
}
