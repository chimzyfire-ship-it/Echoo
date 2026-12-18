import type { DiscoveryCard, TicketSaleItem } from '../models';
import bundled from './activity-catalog.json';

export type Activity = {
  id: string;
  label: string;
  query: string;
  terms: string[];
  alias?: string;
  topic?: string;
  group?: string;
  uk?: string;
  canada?: string;
  eventsOnly?: boolean;
};
export const allEvents: Activity = {
  id: 'all-events',
  label: 'All upcoming events',
  terms: [],
  query: 'events',
  topic: '*',
  eventsOnly: true,
};
export type Category = { id: string; label: string; activities: Activity[] };
type Override = Category & { position: number; enabled: boolean };

export function catalog(rows: Override[] = []): Category[] {
  const groups = new Map(bundled.map((g, position) => [g.id, { ...g, position, enabled: true } as Override]));
  for (const row of rows) {
    if (!row.enabled) groups.delete(row.id);
    else if (
      row.activities.every(
        (a) =>
          a &&
          [a.id, a.label, a.query].every((value) => typeof value === 'string' && value.trim()) &&
          /^[a-z0-9-]{1,80}$/.test(a.id) &&
          (!a.eventsOnly || !!a.topic) &&
          Array.isArray(a.terms) &&
          a.terms.every((t) => typeof t === 'string' && t.trim()) &&
          [a.uk, a.canada, a.group, a.topic, a.alias].every((v) => v == null || typeof v === 'string'),
      ) &&
      new Set(row.activities.map((a) => a.id)).size === row.activities.length
    )
      groups.set(row.id, row);
  }
  return Array.from(groups.values()).sort((a, b) => a.position - b.position);
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
export function searchActivities(category: Category, input: string) {
  const words = fold(input).split(' ');
  return category.activities
    .filter((a) => {
      const text = fold([a.label, a.alias, a.query, a.uk, a.canada, ...a.terms].join(' '));
      return words.every((w) => text.includes(w));
    })
    .sort(
      (a, b) => Number(fold(b.label).startsWith(fold(input))) - Number(fold(a.label).startsWith(fold(input))),
    );
}

// Never use addresses, search terms or generic provider rank as proof.
export function matchesActivity(a: Activity, item: DiscoveryCard | TicketSaleItem) {
  const place = 'features' in item;
  if (a.id === 'football' && (!place || item.type !== 'place')) return false;
  if (!place && a.id === allEvents.id) return true;
  if (place && item.features.includes('activity:' + a.id)) return true;
  const text =
    ' ' +
    fold(
      [
        item.title,
        item.category,
        ...(place
          ? [
              ...item.features,
              item.description !== item.address && item.source === 'echoo' ? item.description : '',
              item.activitySummary,
            ]
          : []),
      ].join(' '),
    ) +
    ' ';
  if (a.id === 'football' && /football kit|sportswear|sports bar|sporting goods/.test(text)) return false;
  if (a.id === 'arcade-centres' && /shopping mall|shopping arcade/.test(text) && !text.includes('video arcade'))
    return false;
  if (a.id === 'bowling' && /lawn bowls|lawn bowling|bowling green/.test(text)) return false;
  if (a.id === 'aquariums' && /pet store|aquarium shop|aquarium store/.test(text)) return false;
  if (a.id === 'outdoor-paintball' && text.includes(' indoor ') && !text.includes(' outdoor ')) return false;
  if (a.id === 'theatre-cultural-performances' && /movie theater|movie theatre|cinema/.test(text)) return false;
  return a.terms.some((term) =>
    term.split('+').every((part) => {
      const value = fold(part);
      return (
        !!value &&
        (text.includes(' ' + value + ' ') ||
          text.includes(' ' + value + 's ') ||
          text.includes(' ' + value + 'es '))
      );
    }),
  );
}

export function activeEvent(item: { startsAt: string | null; endsAt?: string }, now: number, zone: string) {
  const end = Date.parse(item.endsAt || '');
  if (Number.isFinite(end)) return end > now;
  if (!item.startsAt) return false;
  if (item.startsAt.length === 10)
    return item.startsAt >= new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(now);
  return Date.parse(item.startsAt) > now;
}

export type Budget = 'Any' | 'Free' | 'Paid' | 'Under 25' | '25–50' | '50+';
export function cost(item: DiscoveryCard | TicketSaleItem) {
  if (item.minPrice != null)
    return item.minPrice === 0 && !item.maxPrice ? 'Free' : item.minPrice > 0 ? 'Paid' : 'Mixed';
  if ('features' in item) {
    if (
      item.priceLevel === 'PRICE_LEVEL_FREE' ||
      item.features.some((f) => /^(free|free_entry|free_admission)$/.test(f))
    )
      return 'Free';
    if (
      /^PRICE_LEVEL_(INEXPENSIVE|MODERATE|EXPENSIVE|VERY_EXPENSIVE)$/.test(item.priceLevel || '') ||
      item.features.includes('paid')
    )
      return 'Paid';
  } else if (/^free( admission| entry)?$/i.test(item.priceLabel)) return 'Free';
  return 'Unknown';
}
export function fitsBudget(item: DiscoveryCard | TicketSaleItem, budget: Budget) {
  if (budget === 'Any') return true;
  if (budget === 'Free' || budget === 'Paid') return cost(item) === budget || cost(item) === 'Mixed';
  const n = item.minPrice;
  if (n == null) return budget === 'Under 25' && cost(item) === 'Free';
  return budget === 'Under 25' ? n < 25 : budget === '25–50' ? n >= 25 && n < 50 : n >= 50;
}
