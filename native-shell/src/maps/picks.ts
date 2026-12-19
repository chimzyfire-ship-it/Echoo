import type { DiscoveryCard, TicketSaleItem } from '../models';
import { areaIssue, hasPoint, opening, type Cluster, type MapItem } from './model';

export function eventPins(events: TicketSaleItem[], country: 'CA' | 'GB' | 'US'): DiscoveryCard[] {
  return events.flatMap((event) => {
    if (
      !event.id ||
      !event.startsAt ||
      !event.title ||
      !/^https:\/\//i.test(event.detailUrl) ||
      !hasPoint(event) ||
      areaIssue({ ...event, latitudeDelta: 0.01, longitudeDelta: 0.01 }, country)
    )
      return [];
    return [
      {
        id: 'listing:' + event.id,
        canonicalId: null,
        type: 'event' as const,
        source: 'event_feed',
        eventSource: event.source,
        venueTimeZone: event.venueTimeZone,
        title: event.title,
        latitude: event.latitude,
        longitude: event.longitude,
        city: event.city,
        country,
        address: event.subtitle,
        description: '',
        category: event.category,
        features: [],
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        bookingUrl: event.detailUrl,
        minPrice: event.minPrice,
        maxPrice: event.maxPrice,
        distanceMeters: event.distanceMeters ?? null,
        community: null,
        placement: null,
        image: /^https:\/\//i.test(event.imageUrl)
          ? { url: event.imageUrl, alt: event.title, source: event.source }
          : null,
      },
    ];
  });
}

export function trendingCount(group: Cluster) {
  return group.items.filter((i) => i.place?.trending === true && !i.place.placement?.sponsored).length;
}

// A roll is restricted to actual results in view. Keep it separate from Home
// so it never silently jumps back to the city centre or bypasses filters.
export function surprisePool(visible: MapItem[], now: number, current?: string) {
  const eligible = visible.filter(
    (item) =>
      item.place &&
      !item.place.placement?.sponsored &&
      item.place.type === 'place' &&
      opening(item.place, now) !== 'Closed',
  );
  const other = eligible.filter((item) => item.id !== current);
  return other.length ? other : eligible;
}
