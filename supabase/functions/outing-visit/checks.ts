export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const google = /^google:[a-zA-Z0-9_-]{1,160}$/;
export type Fix = { latitude: number; longitude: number; accuracy: number; timestamp: number };
export type Venue = {
  latitude: number;
  longitude: number;
  country: string;
  region: string;
  city: string;
  zone?: string;
  offset?: number;
  key: string;
  canonical?: string;
};
function validPoint(p: Pick<Fix, 'latitude' | 'longitude'>) {
  return (
    Number.isFinite(p?.latitude) &&
    Math.abs(p.latitude) <= 90 &&
    Number.isFinite(p.longitude) &&
    Math.abs(p.longitude) <= 180
  );
}
export function fresh(fix: Fix, started: number, now: number) {
  return (
    validPoint(fix) &&
    Number.isFinite(fix.accuracy) &&
    fix.accuracy >= 0 &&
    fix.accuracy <= 75 &&
    Number.isFinite(fix.timestamp) &&
    fix.timestamp >= Math.max(started - 15000, now - 120000) &&
    fix.timestamp <= now + 15000
  );
}
export function nearby(fix: Fix, venue: Venue) {
  if (!validPoint(venue) || !['CA', 'GB', 'US'].includes(venue.country) || !venue.city?.trim()) return false;
  const rad = Math.PI / 180;
  const h =
    Math.sin(((fix.latitude - venue.latitude) * rad) / 2) ** 2 +
    Math.cos(fix.latitude * rad) *
      Math.cos(venue.latitude * rad) *
      Math.sin(((fix.longitude - venue.longitude) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h)) <= 150;
}
type Place = {
  id: string;
  utcOffsetMinutes: number;
  location: { latitude: number; longitude: number };
  addressComponents: { types: string[]; shortText: string; longText: string }[];
};
export function googleVenue(key: string, p: Place): Venue | null {
  const component = (name: string) => p.addressComponents?.find((c) => c.types.includes(name));
  const country = component('country')?.shortText;
  const city =
    component('postal_town')?.longText ||
    component('locality')?.longText ||
    component('administrative_area_level_3')?.longText ||
    component('administrative_area_level_2')?.longText;
  if (
    !country ||
    !['CA', 'GB', 'US'].includes(country) ||
    !city ||
    !p.location ||
    'google:' + p.id !== key ||
    !Number.isInteger(p.utcOffsetMinutes)
  )
    return null;
  return {
    key,
    country,
    city,
    region: component('administrative_area_level_1')?.shortText || '',
    ...p.location,
    offset: p.utcOffsetMinutes,
  };
}
