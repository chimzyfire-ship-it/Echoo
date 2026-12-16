import type { DiscoveryCard, EchooLocation, TicketSaleItem } from '../models';
import { matchesDiscoveryCategory } from './discover-categories';
import { visitInfo } from './place-presentation';

// Keep names and neighbourhoods intact. Only consume modifiers we can check.
export function readSearch(raw: string) {
  const input = raw.trim().replace(/\s+/g, ' ');
  const when =
    input.match(
      /\b(this weekend|this week|tomorrow|tonight|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b(?!['’]s)/i,
    )?.[0] || '';
  const open = /\bopen (?:right )?now\b/i.test(input);
  const free =
    /\bfree (?:things|places|activities|events|concerts|shows|admission|entry|museums?|parks?|galleries|exhibitions|festivals)\b|^free$|\bfor free\b/i.test(
      input,
    );
  const rated = /\b(?:top|highly)[ -]rated\b/i.test(input);
  const affordable = /\b(?:affordable|budget-friendly|inexpensive|cheap)\b/i.test(input);
  const nearby = /\b(?:near me|nearby|close to me)\b/i.test(input);
  let topic = input
    .replace(/^(?:(?:please )?(?:find me|find|show me|where can i find|i want|looking for))\s+(?:an? |some )?/i, '')
    .replace(
      /\b(?:open (?:right )?now|(?:top|highly)[ -]rated|affordable|budget-friendly|inexpensive|cheap|near me|nearby|close to me)\b/gi,
      ' ',
    );
  if (free) topic = topic.replace(/\b(?:for )?free(?: admission| entry)?\b/i, ' ');
  if (when) topic = topic.replace(new RegExp('(?:\\b(?:on|for) )?\\b' + when + '\\b', 'i'), ' ');
  topic = topic
    .replace(/[?.!]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const eventsOnly = /\b(?:events?|concerts?|shows?|festivals?|gigs?)\b/i.test(topic);
  const generic = /^(things to do|activities|places|what['’]?s (?:on|happening)|events?|something to do)?$/i.test(
    topic,
  );
  const term = generic ? '' : topic;
  const provider = !input
    ? ''
    : [free && 'free', affordable && 'inexpensive', term || (eventsOnly ? 'events' : 'things to do')]
        .filter(Boolean)
        .join(' ');
  return { provider, term, when: when.toLowerCase(), eventsOnly, open, free, rated, affordable, nearby };
}
type Search = ReturnType<typeof readSearch>;

const zones: Record<string, string> = {
  'British Columbia': 'Vancouver',
  Alberta: 'Edmonton',
  Saskatchewan: 'Regina',
  Manitoba: 'Winnipeg',
  'New Brunswick': 'Moncton',
  'Nova Scotia': 'Halifax',
  'Prince Edward Island': 'Halifax',
  'Newfoundland and Labrador': 'St_Johns',
  Yukon: 'Whitehorse',
  'Northwest Territories': 'Yellowknife',
  Nunavut: 'Iqaluit',
};

export function areaZone(location: EchooLocation) {
  const m = location.market;
  return m?.country === 'GB' ? 'Europe/London' : 'America/' + (zones[m?.region ?? ''] ?? 'Toronto');
}

const formatters = new Map<string, Intl.DateTimeFormat>();

export function dateMatch(start: string | null, when: string, now: number, zone: string) {
  if (!when) return true;
  if (!start || !Number.isFinite(Date.parse(start))) return false;
  const timed = start.includes('T');
  if (timed && Date.parse(start) < now) return false;
  const formatter =
    formatters.get(zone) ??
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      hourCycle: 'h23',
    });
  formatters.set(zone, formatter);
  function local(ms: number) {
    const fields = Object.fromEntries(formatter.formatToParts(ms).map((p) => [p.type, Number(p.value)]));
    return { day: Date.UTC(fields.year, fields.month - 1, fields.day), hour: fields.hour };
  }
  const today = local(now).day;
  const event = timed ? local(Date.parse(start)) : { day: Date.parse(start), hour: 0 };
  const diff = (event.day - today) / 86400000;
  const dow = (new Date(today).getUTCDay() + 6) % 7;
  if (diff < 0) return false;
  switch (when) {
    case 'today':
      return diff === 0;
    case 'tonight':
      return diff === 0 && timed && event.hour >= 17;
    case 'tomorrow':
      return diff === 1;
    case 'this week':
      return dow + diff <= 6;
    case 'this weekend':
      return dow + diff >= 5 && dow + diff <= 6;
    default:
      return (
        diff === ('monday tuesday wednesday thursday friday saturday sunday'.split(' ').indexOf(when) - dow + 7) % 7
      );
  }
}

export function priceHint(card: DiscoveryCard) {
  const band = card.priceLevel?.replace(/^PRICE_LEVEL_/, '');
  if (
    band === 'FREE' ||
    (card.source === 'echoo' && card.features.some((f) => /^(free|free_entry|free_admission)$/i.test(f)))
  )
    return 'Free';
  return band === 'INEXPENSIVE' ? (card.country === 'GB' ? '£' : '$') : '';
}

export function matchesPlace(card: DiscoveryCard, spec: Search, now: number, zone: string) {
  const price = priceHint(card);
  if (spec.free && price !== 'Free') return false;
  if (spec.affordable && !price) return false;
  if (spec.open && (card.openNow !== true || !visitInfo(card, now))) return false;
  if (spec.rated && (card.providerRating ?? card.community?.ratingAverage ?? 0) < 4.5) return false;
  if (spec.eventsOnly && !card.startsAt) return false;
  if ((card.type === 'event' || card.startsAt) && !dateMatch(card.startsAt, spec.when, now, zone)) return false;
  return true;
}

export function matchesTicket(t: TicketSaleItem, spec: Search, now: number, zone: string) {
  if (spec.open || spec.rated || spec.affordable || !dateMatch(t.startsAt, spec.when, now, zone)) return false;
  // Ticket ranges are rounded for display. A zero lower bound doesn't prove free entry.
  if (spec.free && !/^free(?: admission| entry)?$/i.test(t.priceLabel?.trim() ?? '')) return false;
  const words = spec.term
    .toLowerCase()
    .replace(/live music/g, 'music')
    .replace(/\b(events?|shows?|concerts?|gigs?)\b/g, ' ')
    .trim()
    .split(/\s+/);
  const text = [t.title, t.subtitle, t.category].join(' ').toLowerCase();
  if (/\b(concerts?|gigs?)\b/i.test(spec.term) && !/music|concert|gig\b/.test(text)) return false;
  return words.every((word) => text.includes(word));
}

export function moodPhotos(pool: DiscoveryCard[], turn: number) {
  const used = new Set<string>();
  const names = new Set<string>();
  function choose(match: (c: DiscoveryCard) => boolean) {
    const choices = pool.filter(
      (c) =>
        c.image?.url?.startsWith('https://') &&
        !used.has(c.image.url) &&
        !names.has(c.title.toLowerCase()) &&
        !c.placement?.sponsored &&
        match(c),
    );
    if (!choices.length) return undefined;
    const card = choices[turn % choices.length];
    names.add(card.title.toLowerCase());
    if (card?.image) used.add(card.image.url);
    return card;
  }
  const show = choose(
    (c) =>
      matchesDiscoveryCategory(c, 'music') ||
      matchesDiscoveryCategory(c, 'theatre') ||
      matchesDiscoveryCategory(c, 'comedy') ||
      c.type === 'event',
  );
  const eat = choose((c) => matchesDiscoveryCategory(c, 'food') || matchesDiscoveryCategory(c, 'cafes'));
  const out =
    choose((c) => matchesDiscoveryCategory(c, 'nightlife')) ??
    choose((c) => matchesDiscoveryCategory(c, 'tourism') || matchesDiscoveryCategory(c, 'parks'));
  const surprise = choose(() => true);
  return { show, eat, out, surprise };
}
