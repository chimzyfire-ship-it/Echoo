import type { LatLng, Region } from 'react-native-maps';
import type { DiscoveryCard, EchooLocation, SearchArea } from '../models';
import type { Entry } from '../calendar/model';
import { SELECTABLE_MUNICIPALITIES } from '../services/location';

export type MapItem = LatLng & {
  id: string;
  title: string;
  address: string;
  place?: DiscoveryCard;
  plan?: Entry;
};
export type Cluster = LatLng & { items: MapItem[] };

export function hasPoint(point: { latitude?: number | null; longitude?: number | null }): point is LatLng {
  return (
    typeof point.latitude === 'number' &&
    Math.abs(point.latitude) <= 90 &&
    typeof point.longitude === 'number' &&
    Math.abs(point.longitude) <= 180
  );
}

export function cityRegion(location: EchooLocation): Region {
  const city = SELECTABLE_MUNICIPALITIES.find((item) => item.name === location.city);
  const center =
    location.mode === 'gps' && hasPoint(location)
      ? location
      : location.market
        ? { latitude: location.market.lat, longitude: location.market.lng }
        : city;
  return {
    latitude: center?.latitude ?? 43.6532,
    longitude: center?.longitude ?? -79.3832,
    latitudeDelta: 0.075,
    longitudeDelta: 0.11,
  };
}

export function regionAround(point: LatLng, span = 0.017): Region {
  return { latitude: point.latitude, longitude: point.longitude, latitudeDelta: span, longitudeDelta: span };
}

export function pinRegion(point: LatLng): Region {
  const span = 0.036;
  return {
    ...regionAround(point, span),
    longitudeDelta: span / Math.max(0.15, Math.cos((point.latitude * Math.PI) / 180)),
  };
}

export function sameRegion(a: Region, b: Region, tolerance = 0.002) {
  const lat = Math.max(a.latitudeDelta, b.latitudeDelta) * tolerance;
  const lng = Math.max(a.longitudeDelta, b.longitudeDelta) * tolerance;
  return (
    Math.abs(a.latitude - b.latitude) <= lat &&
    Math.abs(a.longitude - b.longitude) <= lng &&
    Math.abs(a.latitudeDelta - b.latitudeDelta) <= lat &&
    Math.abs(a.longitudeDelta - b.longitudeDelta) <= lng
  );
}

export function metersFrom(origin: LatLng, point: LatLng) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((origin.latitude - point.latitude) * rad) / 2) ** 2 +
    Math.cos(origin.latitude * rad) *
      Math.cos(point.latitude * rad) *
      Math.sin(((origin.longitude - point.longitude) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function bounds(region: Region): SearchArea {
  const { latitude: y, longitude: x, latitudeDelta: h, longitudeDelta: w } = region;
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  return { north: round(y + h / 2), south: round(y - h / 2), east: round(x + w / 2), west: round(x - w / 2) };
}

// Coarse search windows. Country identity still comes from the source record.
export function inMarket(country: string, lat: number, lng: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lng) > 180) return false;
  if (country === 'GB') return lat >= 49.8 && lat <= 61.1 && lng >= -8.8 && lng <= 2;
  if (country === 'CA') return lat >= 41.6 && lat <= 83.2 && lng >= -141.1 && lng <= -52.5;
  return country === 'US' && (
    (lat >= 24 && lat <= 49.5 && lng >= -125 && lng <= -66.8) ||
    (lat >= 51 && lat <= 72 && (lng <= -129.9 || lng >= 172)) ||
    (lat >= 18.8 && lat <= 28.6 && lng >= -179 && lng <= -154.7) ||
    (lat >= 17.5 && lat <= 18.6 && lng >= -68 && lng <= -64.4) ||
    (lat >= 13 && lat <= 20.7 && lng >= 144.5 && lng <= 146.2) ||
    (lat >= -14.6 && lat <= -10.9 && lng >= -171.2 && lng <= -168)
  );
}

export function areaIssue(region: Region, country: 'CA' | 'GB' | 'US') {
  const { latitude: y, longitude: x, latitudeDelta: h, longitudeDelta: w } = region;
  if (!hasPoint(region) || !(h > 0.00001 && h < 0.7 && w > 0.00001 && w < 1.2)) return 'Zoom in to search';
  return inMarket(country, y, x) ? '' : 'Change country';
}

export function inside(point: LatLng, box: SearchArea) {
  return (
    point.latitude >= box.south &&
    point.latitude <= box.north &&
    point.longitude >= box.west &&
    point.longitude <= box.east
  );
}

export function uniquePlaces(cards: DiscoveryCard[], area?: SearchArea): MapItem[] {
  const seen = new Set<string>();
  const items: MapItem[] = [];
  for (const place of cards) {
    const id = place.canonicalId || place.id;
    if (seen.has(id) || !hasPoint(place) || (area && !inside(place, area))) continue;
    seen.add(id);
    items.push({
      id,
      title: place.title,
      address: place.address || place.city,
      place,
      latitude: place.latitude,
      longitude: place.longitude,
    });
  }
  return items;
}

export function planStops(entries: Entry[], region: Region, now: number): MapItem[] {
  // Calendar stops are private and often have no country metadata.
  const local = bounds({ ...region, latitudeDelta: 0.85, longitudeDelta: 1.4 });
  return entries
    .filter((entry) => entry.start + entry.minutes * 60000 > now)
    .sort((a, b) => a.start - b.start)
    .flatMap((plan) =>
      (plan.stops ?? []).flatMap((stop, i) =>
        hasPoint(stop) && inside(stop, local)
          ? [
              {
                id: 'stop:' + plan.id + ':' + i,
                title: stop.name,
                address: stop.address,
                plan,
                latitude: stop.latitude,
                longitude: stop.longitude,
              },
            ]
          : [],
      ),
    );
}

export function fitRegion(points: LatLng[]): Region | null {
  if (!points.length) return null;
  let south = Infinity,
    west = Infinity,
    north = -Infinity,
    east = -Infinity;
  for (const point of points) {
    south = Math.min(south, point.latitude);
    north = Math.max(north, point.latitude);
    west = Math.min(west, point.longitude);
    east = Math.max(east, point.longitude);
  }
  return {
    latitude: (north + south) / 2,
    longitude: (east + west) / 2,
    latitudeDelta: Math.max(0.012, (north - south) * 1.45),
    longitudeDelta: Math.max(0.012, (east - west) * 1.45),
  };
}

export function canPlot(item: MapItem, google: boolean) {
  // Independent open-data coordinates can appear alongside our own places.
  return (
    google ||
    (!item.plan &&
      (!item.place ||
        item.place.source === 'echoo' ||
        item.place.source === 'editorial' ||
        item.place.source === 'openstreetmap' ||
        item.place.source === 'event_feed'))
  );
}

// An Echoo listing can use its own coordinates but have a licensed Google
// photo. Keep the photo available in the list and out of the Apple viewport.
export function plotItems(items: MapItem[], google: boolean): MapItem[] {
  if (google) return items;
  return items
    .filter((item) => canPlot(item, false))
    .map((item) => {
      const p = item.place;
      if (
        !p ||
        (p.image?.source !== 'google_places' && !p.gallery?.some((photo) => photo.source === 'google_places'))
      )
        return item;
      return {
        ...item,
        place: {
          ...p,
          image: p.image?.source === 'google_places' ? null : p.image,
          gallery: p.gallery?.filter((photo) => photo.source !== 'google_places'),
        },
      };
    });
}

// Group only visible items at screen scale. This also handles places sharing
// one entrance. At maximum zoom the UI opens their individual rows.
export function clusters(items: MapItem[], region: Region, width: number, height: number): Cluster[] {
  const visible = bounds(region);
  if (width <= 0 || height <= 0 || region.latitudeDelta <= 0 || region.longitudeDelta <= 0) return [];
  const groups: Cluster[] = [];
  const dx = width / region.longitudeDelta,
    dy = height / region.latitudeDelta;
  const space = Math.max(48, Math.sqrt((width * height) / 65));
  for (const item of items) {
    if (!inside(item, visible)) continue;
    const group = groups.find(
      (g) =>
        Math.hypot(
          (g.longitude - item.longitude) * dx * (g.items.length > 1 ? 0.68 : 1),
          (g.latitude - item.latitude) * dy,
        ) < space,
    );
    if (!group) groups.push({ latitude: item.latitude, longitude: item.longitude, items: [item] });
    else {
      group.items.push(item);
      group.latitude += (item.latitude - group.latitude) / group.items.length;
      group.longitude += (item.longitude - group.longitude) / group.items.length;
    }
  }
  return groups;
}

export function clusterRegion(group: Cluster, current: Region): Region | null {
  const { items, latitude, longitude } = group;
  const latSpan = Math.max(...items.map((i) => Math.abs(i.latitude - latitude))) * 2.6;
  const lngSpan = Math.max(...items.map((i) => Math.abs(i.longitude - longitude))) * 2.6;
  if (Math.max(latSpan, lngSpan) < 0.0002 || current.longitudeDelta < 0.001) return null;
  return {
    latitude,
    longitude,
    latitudeDelta: Math.max(latSpan, current.latitudeDelta / 4),
    longitudeDelta: Math.max(lngSpan, current.longitudeDelta / 4),
  };
}

export function directions(item: MapItem, apple: boolean) {
  const destination = encodeURIComponent(item.latitude + ',' + item.longitude);
  if (apple && item.place?.source !== 'google_places') return 'https://maps.apple.com/?daddr=' + destination;
  const id = item.place?.id;
  return (
    'https://www.google.com/maps/dir/?api=1&destination=' +
    destination +
    (id?.startsWith('google:') ? '&destination_place_id=' + encodeURIComponent(id.slice(7)) : '')
  );
}

export type Filters = { radius?: number; budget?: number; hours?: string; vibe?: string; rated?: boolean };
export function priceBand(place: DiscoveryCard) {
  return ['FREE', 'INEXPENSIVE', 'MODERATE', 'EXPENSIVE', 'VERY_EXPENSIVE'].indexOf(
    place.priceLevel?.replace(/^PRICE_LEVEL_/, '') || '',
  );
}
export function opening(place: DiscoveryCard, now: number) {
  if (
    !place.checkedAt ||
    now < place.checkedAt ||
    now - place.checkedAt >= 300000 ||
    typeof place.openNow !== 'boolean'
  )
    return '';
  if (!place.openNow) return 'Closed';
  const close = Date.parse(place.closesAt || '');
  if (close <= now) return '';
  if (Number.isFinite(close) && place.utcOffset != null) {
    const hour = new Date(close + place.utcOffset * 60000).getUTCHours();
    if (hour >= 22 || hour < 5) return 'Open late';
  }
  return 'Open now';
}

export function passesFilters(item: MapItem, filters: Filters, origin: LatLng, now: number) {
  const place = item.place;
  if (!place) return true;
  if (filters.radius && metersFrom(origin, item) > filters.radius) return false;
  if (filters.budget != null && Math.min(priceBand(place), 3) !== filters.budget) return false;
  if (filters.rated && (place.providerRating ?? place.community?.ratingAverage ?? 0) < 4) return false;
  if (
    filters.hours &&
    !(filters.hours === 'Open late'
      ? opening(place, now) === 'Open late'
      : opening(place, now).startsWith('Open'))
  )
    return false;
  if (filters.vibe) {
    const patterns: Record<string, RegExp> = {
      Family: /family|children|playground|aquarium|zoo|amusement park/,
      Groups: /group|bowling|escape room|karaoke|board game/,
      Solo: /solo|library|museum|cafe|coffee shop|art gallery/,
      'Date night': /romantic|date night|wine bar|cocktail|fine dining|theatre/,
    };
    return !!patterns[filters.vibe]?.test(
      [place.category, ...place.features].join(' ').replace(/[_-]/g, ' ').toLowerCase(),
    );
  }
  return true;
}
