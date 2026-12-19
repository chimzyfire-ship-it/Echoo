import type { MapItem } from './model';
import { hasPoint } from './model';
import { schedule } from '../services/outing-draft';

export function toggleStop(route: MapItem[], item: MapItem) {
  if (route.some((stop) => stop.id === item.id)) return route.filter((s) => s.id !== item.id);
  if (
    !item.place ||
    item.place.type !== 'place' ||
    !hasPoint(item) ||
    route.length >= 3 ||
    (route.length && route[0].place?.country !== item.place.country)
  )
    return route;
  return [...route, item];
}

export function leg(a: MapItem, b: MapItem) {
  // Same walking pace as Daily Flow. This is a straight-line estimate,
  // never a claim that a pedestrian route exists between the points.
  const km =
    111.2 *
    Math.hypot(
      b.latitude - a.latitude,
      (b.longitude - a.longitude) * Math.cos(((a.latitude + b.latitude) * Math.PI) / 360),
    );
  const walk = km <= 3 && km > 0.025 ? Math.ceil(km * 16) : 0;
  const distance = a.place?.country === 'GB' || a.place?.country === 'US' ? (km / 1.609344).toFixed(1) + ' mi' : km.toFixed(1) + ' km';
  return { walk, distance };
}

export function flowEntry(route: MapItem[], city: string) {
  const entry = schedule(
    route.flatMap((s) => (s.place ? [s.place] : [])),
    city,
  );
  entry.minutes += route.slice(1).reduce((sum, stop, index) => sum + leg(route[index], stop).walk, 0);
  return entry;
}
export const uberUrl = (item: MapItem) =>
  'https://m.uber.com/ul/?action=setPickup&dropoff[latitude]=' +
  item.latitude +
  '&dropoff[longitude]=' +
  item.longitude +
  '&dropoff[nickname]=' +
  encodeURIComponent(item.title);
