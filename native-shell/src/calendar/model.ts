import type { QuickPlan, Ticket, TicketSaleItem } from '../models';

export const palette = {
  Personal: '#E7C98E',
  Booking: '#A5DCC8',
  Birthday: '#FFABBD',
  Place: '#F7D5B2',
  Event: '#BDB5FF',
  Ticket: '#93D8F9',
  'Link Up': '#FFAC87',
  Flow: '#A5DCC8',
};
export type Stop = {
  placeId?: string;
  category?: string;
  price?: string;
  budget?: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
};
export type Entry = {
  id: string;
  title: string;
  location: string;
  start: number;
  minutes: number;
  kind: keyof typeof palette;
  reminder?: number;
  stops?: Stop[];
  notes?: string;
  url?: string;
};
export function dayKey(date: Date | number) {
  const d = new Date(date);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(
    '-',
  );
}
export function shift(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}
export function monthStep(date: Date, amount: number) {
  const last = new Date(date.getFullYear(), date.getMonth() + amount + 1, 0);
  return new Date(last.getFullYear(), last.getMonth(), Math.min(date.getDate(), last.getDate()), 12);
}
export function grid(date: Date, month: boolean) {
  const first = month ? shift(date, 1 - date.getDate()) : date;
  const offset = (first.getDay() + 6) % 7;
  const count = month
    ? 7 * Math.ceil((offset + new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()) / 7)
    : 7;
  return Array.from({ length: count }, (_, i) => shift(first, i - offset));
}
export function defaultTime(date: Date) {
  const when = new Date(date);
  when.setHours(18, 0, 0, 0);
  const now = new Date();
  if (dayKey(date) === dayKey(now) && when <= now) when.setHours(now.getHours() + 1);
  return when.getTime();
}
export function startOf(value?: string | null) {
  if (!value) return NaN;
  return Date.parse(value.length === 10 ? value + 'T00:00:00' : value);
}
export function ticketEntry(t: Ticket): Entry {
  return {
    id: 'ticket-' + t.id,
    title: t.eventTitle || 'Ticket',
    location: [t.venueName, t.city].filter(Boolean).join(', '),
    start: startOf(t.startsAt),
    kind: 'Ticket',
    minutes: 90,
  };
}
export function cityEntry(t: TicketSaleItem): Entry {
  return {
    id: 'event-' + t.id,
    title: t.title,
    location: t.subtitle?.endsWith(t.city) ? t.subtitle : [t.subtitle, t.city].filter(Boolean).join(', '),
    start: startOf(t.startsAt),
    kind: 'Event',
    minutes: t.endsAt && Date.parse(t.endsAt)>startOf(t.startsAt)
      ? Math.ceil((Date.parse(t.endsAt)-startOf(t.startsAt))/60000) : 90,
    url: /^https:\/\//i.test(t.detailUrl) ? t.detailUrl : undefined,
  };
}
export function flowEntry(plan: QuickPlan): Entry {
  const cost = plan.budgetEstimate;
  const budget = cost
    ? `${cost.currency} ${cost.min}–${cost.max} est.${cost.perPerson ? ' per person' : ''}${cost.unknownCount ? ' · partial' : ''}`
    : undefined;
  const stops = plan.stops.map(({ name, address, latitude, longitude, id, category, priceLabel }, i) => ({
    placeId: id,
    category,
    price: priceLabel,
    budget: i === 0 ? budget : undefined,
    name,
    address,
    latitude,
    longitude,
  }));
  return {
    id: plan.planId ? 'flow-' + plan.planId : '',
    kind: 'Flow',
    title: plan.title || 'My outing',
    location: stops.map((s) => s.name).join(' → '),
    stops,
    start: startOf(plan.startsAt || plan.stops[0]?.arrivalAt),
    minutes: plan.totalDurationMinutes || plan.stopCount * 75 + plan.totalTravelMinutes || 60,
  };
}
export function mergeEntries(saved: Entry[], tickets: Entry[] = [], flows: Entry[] = []) {
  const entries = new Map(flows.map((e) => [e.id, e]));
  for (const e of saved) {
    if (!e.id.startsWith('pass-')) entries.set(e.id, e);
  }
  for (const e of tickets) {
    const prefs = saved.find((item) => item.id === e.id);
    entries.set(e.id, { ...e, reminder: prefs?.reminder, notes: prefs?.notes });
  }
  const seen = new Set<string>();
  return [...entries.values()]
    .sort((a, b) => Number(b.kind === 'Ticket') - Number(a.kind === 'Ticket'))
    .filter((e) => {
      if (e.kind !== 'Ticket' && e.kind !== 'Event') return true;
      const key = JSON.stringify([e.start, e.title, e.location]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.start - b.start);
}
export function destinations(entries: Entry[]) {
  return entries.flatMap((e) =>
    e.stops?.length
      ? e.stops.map((s) =>
          Number.isFinite(s.latitude) && Number.isFinite(s.longitude)
            ? s.latitude + ',' + s.longitude
            : s.address || s.name,
        )
      : e.location.trim()
        ? [e.location]
        : [],
  );
}
export function mapsUrl(points: string[]) {
  const base = 'https://www.google.com/maps/';
  if (points.length === 1) return base + 'search/?api=1&query=' + encodeURIComponent(points[0]);
  return (
    base +
    'dir/?api=1&origin=' +
    encodeURIComponent(points[0]) +
    '&destination=' +
    encodeURIComponent(points[points.length - 1]) +
    (points.length > 2 ? '&waypoints=' + encodeURIComponent(points.slice(1, -1).join('|')) : '')
  );
}
export function exportUrl(e: Entry, google: boolean) {
  const start = new Date(e.start).toISOString(),
    end = new Date(e.start + e.minutes * 60000).toISOString();
  const title = encodeURIComponent(e.title),
    location = encodeURIComponent(e.location);
  return google
    ? 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' +
        title +
        '&dates=' +
        [start, end]
          .map((v) =>
            v
              .replace(/[-:]/g, '')
              .replace('.000', '')
              .replace(/\.\d+Z/, 'Z'),
          )
          .join('/') +
        '&location=' +
        location
    : 'https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=' +
        title +
        '&startdt=' +
        encodeURIComponent(start) +
        '&enddt=' +
        encodeURIComponent(end) +
        '&location=' +
        location;
}
