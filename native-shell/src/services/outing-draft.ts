import type { DiscoveryCard, EchooLocation } from '../models';
import type { Entry } from '../calendar/model';
import { SELECTABLE_MUNICIPALITIES } from './location';

export const stopId = (card: DiscoveryCard) => card.canonicalId || card.id;

export function supportsCompanion(location: EchooLocation) {
  const market = location.market;
  return (
    (!market || (market.country === 'CA' && ['Ontario', 'ON'].includes(market.region))) &&
    SELECTABLE_MUNICIPALITIES.some((city) => city.name === location.city)
  );
}

export function addStop(stops: DiscoveryCard[], card: DiscoveryCard) {
  if (stops.length >= 3 || stops.some((s) => stopId(s) === stopId(card))) return stops;
  if (stops.length && (stops[0].country ?? 'CA') !== (card.country ?? 'CA')) return stops;
  return [...stops, card];
}

export function earlier(stops: DiscoveryCard[], i: number) {
  if (i <= 0 || i >= stops.length) return stops;
  const next = [...stops];
  [next[i - 1], next[i]] = [next[i], next[i - 1]];
  return next;
}

export function schedule(stops: DiscoveryCard[], city: string): Entry {
  const first = stops[0];
  return {
    id: '',
    kind: stops.length > 1 ? 'Flow' : first?.type === 'event' ? 'Event' : 'Place',
    title: (stops.length === 1 ? first.title : 'Outing in ' + city).slice(0, 300),
    location: (stops.length === 1 ? first.address || first.title : stops.map((s) => s.title).join(' → ')).slice(
      0,
      1000,
    ),
    start: Date.parse(first?.startsAt ?? ''),
    minutes: Math.max(1, stops.length) * 60,
    stops: stops.flatMap((s) =>
      typeof s.latitude === 'number' &&
      typeof s.longitude === 'number' &&
      Math.abs(s.latitude) <= 90 &&
      Math.abs(s.longitude) <= 180
        ? [
            {
              name: s.title,
              placeId: stopId(s), category: s.category,
              address: s.address || s.city,
              latitude: s.latitude,
              longitude: s.longitude,
            },
          ]
        : [],
    ),
  };
}

// Build a short route from the current search. No extra provider requests.
// Each leg stays within 3 km as the crow flies, with a preference for variety.
export function suggestStops(stops: DiscoveryCard[], cards: DiscoveryCard[]) {
  const result = [...stops];
  const valid = (p: DiscoveryCard) =>
    p.latitude != null && p.longitude != null && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180;
  const candidates = cards.filter(valid);
  if (!result.length && candidates.length) result.push(candidates[0]);
  while (result.length && result.length < 3) {
    const last = result[result.length - 1];
    if (!valid(last)) break;
    let best: DiscoveryCard | undefined;
    let lowest = Infinity;
    for (const card of candidates) {
      if (
        (last.country ?? 'CA') !== (card.country ?? 'CA') ||
        result.some(
          (stop) => stopId(stop) === stopId(card) || (stop.title === card.title && stop.address === card.address),
        )
      )
        continue;
      const dx = (card.longitude! - last.longitude!) * Math.cos((last.latitude! * Math.PI) / 180);
      const dy = card.latitude! - last.latitude!;
      const meters = 111200 * Math.hypot(dx, dy);
      if (meters > 3000) continue;
      const score = meters + (result.some((stop) => stop.category === card.category) ? 800 : 0);
      if (score < lowest) {
        lowest = score;
        best = card;
      }
    }
    if (!best) break;
    result.push(best);
  }
  return result;
}
