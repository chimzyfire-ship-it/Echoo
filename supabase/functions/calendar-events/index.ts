import { eventArea } from '../_shared/event-area.ts';
import { mobileJson, requireMobileAccess } from '../_shared/mobile-access.ts';

type Show = {
  id?: string;
  name?: string;
  url?: string;
  dates?: { start?: { dateTime?: string }; end?: { dateTime?: string }; status?: { code?: string } };
  _embedded?: {
    venues?: {
      name?: string;
      city?: { name?: string };
      country?: { countryCode?: string };
      location?: { latitude?: string; longitude?: string };
    }[];
  };
};
const cache = new Map<string, { expires: number; events: unknown[] }>();
const stamp = (ms: number) => new Date(ms).toISOString().slice(0, 19) + 'Z';
Deno.serve(async (req) => {
  try {
    const blocked = await requireMobileAccess(req);
    if (blocked) return blocked;
    const params = new URL(req.url).searchParams;
    const city = (params.get('city') || '').trim(),
      country = params.get('country') || '';
    const from = Date.parse(params.get('from') || ''),
      until = Date.parse(params.get('until') || '');
    if (
      !city ||
      city.length > 120 ||
      !['GB', 'CA'].includes(country) ||
      !Number.isFinite(from) ||
      !Number.isFinite(until) ||
      until <= from ||
      until - from > 8 * 86400000
    )
      return mobileJson({ error: 'Invalid city or week.' }, 400);
    if (until < Date.now()) return mobileJson({ events: [] });
    const lat = Number(params.get('lat') ?? NaN), lng = Number(params.get('lng') ?? NaN);
    const area = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? eventArea(lat, lng) : { city };
    const key = JSON.stringify([country, area, from, until]);
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return mobileJson({ events: hit.events });
    const apiKey = Deno.env.get('TICKETMASTER_API_KEY');
    if (!apiKey) throw new Error();
    const url = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
    url.search = new URLSearchParams({
      apikey: apiKey,
      ...area,
      countryCode: country,
      sort: 'date,asc',
      size: '200',
      startDateTime: stamp(from),
      endDateTime: stamp(until - 1000),
    }).toString();
    async function listings(): Promise<Show[]> {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error();
      return (await response.json())._embedded?.events || [];
    }
    const shows = await listings();
    if (shows.length < 5 && 'geoPoint' in area) {
      url.searchParams.set('radius','80');
      shows.push(...await listings().catch(() => []));
    }
    const seen = new Set<string>();
    const events = shows.flatMap((show) => {
      const start = Date.parse(show.dates?.start?.dateTime || '');
      const end = Date.parse(show.dates?.end?.dateTime || '');
      if (
        !show.id ||
        seen.has(show.id) ||
        !show.name ||
        !Number.isFinite(start) ||
        start < from ||
        start >= until ||
        ['cancelled', 'canceled', 'postponed'].includes(show.dates?.status?.code || '')
      )
        return [];
      const venue = show._embedded?.venues?.[0];
      if (venue?.country?.countryCode && venue.country.countryCode !== country) return [];
      seen.add(show.id);
      const latitude = Number(venue?.location?.latitude),
        longitude = Number(venue?.location?.longitude);
      const location = [venue?.name, venue?.city?.name || city].filter(Boolean).join(', ');
      return [
        {
          id: 'event-' + show.id,
          title: show.name,
          kind: 'Event',
          start,
          minutes: end > start ? Math.ceil((end-start)/60000) : 90,
          location,
          url: show.url?.startsWith('https://') ? show.url : undefined,
          stops:
            Number.isFinite(latitude) && Number.isFinite(longitude)
              ? [{ name: venue?.name || show.name, address: location, latitude, longitude }]
              : undefined,
        },
      ];
    });
    if (cache.size >= 32) cache.delete(cache.keys().next().value!);
    cache.set(key, { events, expires: Date.now() + 600000 });
    return mobileJson({ events });
  } catch {
    return mobileJson({ error: 'Live listings are temporarily unavailable.' }, 503);
  }
});
