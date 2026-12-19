import type { DiscoveryCard, PlaceDetail } from '../models';

export const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export function hasPhoto(place: DiscoveryCard, broken: ReadonlySet<string>) {
  const url = clean(place.image?.url);
  return /^https?:\/\//i.test(url) && !broken.has(url);
}

export function gridColumns(width: number, fontScale: number) {
  const minimum = 98 * Math.max(1, fontScale);
  return Math.max(1, Math.min(6, Math.floor((width - 30) / (minimum + 10))));
}

// Keep the selected municipality ahead of out-of-town recommendations.
// Preserve provider order within each group. Typed searches retain their rank.
export function localFirst(cards: DiscoveryCard[], city: string, broken: ReadonlySet<string>) {
  const key = (name: string) =>
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/^quebec city$/, 'quebec')
      .trim();
  const target = key(city);
  const groups: DiscoveryCard[][] = [[], [], [], []];
  for (const card of cards) {
    const group = key(card.city || '') === target ? 0 : 2;
    groups[group + (hasPhoto(card, broken) ? 0 : 1)].push(card);
  }
  return groups.flat();
}

// Keep search rank intact and give a text-only listing its own line.
export function discoveryRows(cards: DiscoveryCard[], columns: number, broken: ReadonlySet<string>) {
  const rows: DiscoveryCard[][] = [];
  let row: DiscoveryCard[] = [];
  for (const card of cards) {
    if (!hasPhoto(card, broken)) {
      row = [];
      rows.push([card]);
      continue;
    }
    if (row.length === columns) row = [];
    if (!row.length) rows.push(row);
    row.push(card);
  }
  return rows;
}

export function distanceText(meters: number | null, country?: string) {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return '';
  if (country === 'GB' || country === 'US') return meters < 161 ? 'Under 0.1 mi' : (meters / 1609.344).toFixed(1) + ' mi';
  return meters < 1000 ? Math.round(meters) + ' m' : (meters / 1000).toFixed(1) + ' km';
}

export function safeLink(value: unknown) {
  try {
    const link = new URL(clean(value));
    return link.protocol === 'https:' && !link.username && !link.password ? link.href : '';
  } catch {
    return '';
  }
}

function coordinate(value: unknown, max: number) {
  if (typeof value !== 'number' && !clean(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}

export function resolvePlace(id: string, cached: DiscoveryCard | null, detail?: PlaceDetail): DiscoveryCard | null {
  const row = detail?.place ?? {};
  const title = cached?.type === 'event' ? cached.title : clean(row.name) || cached?.title;
  if (!title) return null;
  const lat = coordinate(row.latitude ?? row.lat, 90);
  const lng = coordinate(row.longitude ?? row.lng, 180);
  const located = lat != null && lng != null;
  const photo = detail?.photos.find((p) => safeLink(p.image_url));
  return {
    ...cached,
    id: cached?.id || id,
    canonicalId: cached?.canonicalId || (cached?.source === 'google_places' ? null : id),
    source: cached?.source || 'echoo',
    title,
    type: cached?.type ?? 'place',
    address: clean(row.formatted_address) || clean(row.address) || cached?.address || null,
    category: clean(row.category) || cached?.category || 'Place',
    description: clean(row.description) || cached?.description || '',
    city: clean(row.municipality) || clean(row.city) || cached?.city || '',
    country: cached?.country ?? (row.country_code === 'GB' || row.country_code === 'US' ? row.country_code : 'CA'),
    region: clean(row.admin_area_1) || cached?.region,
    latitude: located ? lat : (cached?.latitude ?? null),
    longitude: located ? lng : (cached?.longitude ?? null),
    distanceMeters: cached?.distanceMeters ?? null,
    startsAt: cached?.startsAt || clean(row.starts_at) || null,
    image:
      cached?.image ??
      (photo && clean(photo.source_name) !== 'Google Maps'
        ? { url: clean(photo.image_url), alt: clean(photo.alt_text) || title }
        : null),
    features: cached?.features ?? [],
    community: cached?.community ?? null,
    placement: cached?.placement ?? null,
  };
}

export function placeLink(card: DiscoveryCard) {
  const query = encodeURIComponent([card.title, card.address || card.city].filter(Boolean).join(', '));
  return (
    'https://www.google.com/maps/search/?api=1&query=' +
    query +
    (card.id.startsWith('google:') ? '&query_place_id=' + encodeURIComponent(card.id.slice(7)) : '')
  );
}

export function upcomingEvents(events: PlaceDetail['relatedEvents'], now: number) {
  return events
    .filter((e) => clean(e.title) && Date.parse(clean(e.starts_at)) > now)
    .sort((a, b) => Date.parse(clean(a.starts_at)) - Date.parse(clean(b.starts_at)));
}

export function visitInfo(card: DiscoveryCard, now: number) {
  if (!card.checkedAt || card.checkedAt > now || now - card.checkedAt >= 300000) return '';
  if (card.openNow === false) return 'Closed';
  if (card.openNow !== true) return '';
  const close = Date.parse(card.closesAt ?? '');
  if (close <= now) return '';
  if (!Number.isFinite(close) || card.utcOffset == null || Math.abs(card.utcOffset) > 840) return 'Open now';
  const time = new Date(close + card.utcOffset * 60000);
  return (
    'Open until ' +
    time.toLocaleTimeString(card.country === 'GB' ? 'en-GB' : card.country === 'US' ? 'en-US' : 'en-CA', {
      timeZone: 'UTC',
      hour: 'numeric',
      minute: '2-digit',
    })
  );
}
