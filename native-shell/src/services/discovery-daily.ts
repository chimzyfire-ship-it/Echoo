import type { DiscoveryCard as Card, DiscoveryFeed, EchooProfile } from '../models';
import { categoryGroupOf, surpriseProfileAffinity } from './surprise';
import { hasPhoto, visitInfo } from './place-presentation';
import { cost } from './activities';
import { schedule, stopId, suggestStops } from './outing-draft';

export type Preferences = {
  hidden: string[];
  opened: string[];
  interests: string[];
  prices: string[];
  distance: number[];
};
export const emptyPreferences: Preferences = {
  hidden: [],
  opened: [],
  interests: [],
  prices: [],
  distance: [],
};

export function learn(p: Preferences, c: Card, hide = false): Preferences {
  const id = stopId(c);
  if (hide) return { ...p, hidden: [id, ...p.hidden.filter((k) => k !== id)].slice(0, 100) };
  return {
    ...p,
    opened: [id, ...p.opened.filter((k) => k !== id)].slice(0, 60),
    interests: [c.category, ...p.interests].slice(0, 25),
    prices: [cost(c), ...p.prices].slice(0, 25),
    distance:
      c.distanceMeters == null ? p.distance : [Math.floor(c.distanceMeters / 5000), ...p.distance].slice(0, 25),
  };
}

function mix(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export function localContext(now: number, zone: string, weather?: DiscoveryFeed['weather']) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: zone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const field = (key: string) => Number(parts.find((p) => p.type === key)?.value);
  const month = field('month'),
    hour = field('hour');
  const day = Date.UTC(field('year'), month - 1, field('day'));
  const weekend = [0, 6].includes(new Date(day).getUTCDay());
  const sky = weather && Math.abs(now - Date.parse(weather.time)) < 7200000 ? weather : undefined;
  const seasonal =
    month === 12
      ? /christmas|holiday market|ice skat|festive|winter light/i
      : month < 4
        ? /skating|skiing|snowboard|snow tub|maple syrup/i
        : month < 6
          ? /tulip|blossom|botanical|garden/i
          : month < 9
            ? /beach|patio|kayak|lavender|rooftop|sunflower/i
            : /pumpkin|apple picking|corn maze|autumn/i;
  const theme = sky?.rain
    ? ['Indoors today', 'indoor attractions and museums']
    : hour >= 21 || hour < 5
      ? ['After dark', 'late night entertainment open now']
      : hour < 12
        ? [weekend ? 'Weekend brunch' : 'Morning stops', weekend ? 'brunch' : 'specialty coffee']
        : sky && sky.temp >= 21
          ? ['In the sunshine', 'patio dining and rooftop restaurants']
          : month === 12
            ? ['Winter lights', 'Christmas markets and Christmas lights']
            : [
                'Something different',
                [
                  'art galleries',
                  'independent cafés',
                  'indoor games',
                  'botanical gardens',
                  'live music venues',
                  'historic landmarks',
                  'local markets',
                ][new Date(day).getUTCDay()],
              ];
  return { day, hour, seasonal, title: theme[0], query: theme[1], sky };
}

const text = (c: Card) => [c.title, c.category, ...c.features].join(' ');
export function selections(
  cards: Card[],
  context: ReturnType<typeof localContext>,
  p: Preferences,
  saved: Set<string>,
  visited: Set<string>,
  profile: EchooProfile | null | undefined,
  broken: ReadonlySet<string>,
  turn: number,
  themeIds: Set<string>,
  backups: Card[] = [],
) {
  const pool = cards.filter(
    (c) => !c.placement?.sponsored && !p.hidden.includes(stopId(c)) && c.type === 'place',
  );
  const favorite = pool.filter((c) => saved.has(stopId(c))).map((c) => c.category);
  const unseen = (c: Card) => !visited.has(c.title) && !p.opened.includes(stopId(c)) && !saved.has(stopId(c));
  const rank = (c: Card) => {
    const rating = c.providerRating ?? c.community?.ratingAverage ?? 0;
    const personalized =
      (profile ? surpriseProfileAffinity(profile, c) : 0) +
      Number(favorite.includes(c.category)) +
      Math.min(2, p.interests.filter((k) => k === c.category).length / 2) +
      Number(cost(c) !== 'Unknown' && p.prices.includes(cost(c))) * 0.4 +
      Number(p.distance.includes(Math.floor((c.distanceMeters ?? Infinity) / 5000))) * 0.4;
    return (
      personalized +
      Number(hasPhoto(c, broken)) * 2 +
      rating / 3 +
      Number(context.seasonal.test(text(c))) +
      Number(themeIds.has(c.id)) * 0.8 +
      Number(c.trending) +
      Number(unseen(c)) * 0.7 +
      (c.openNow === false ? -4 : c.openNow ? 1 : 0) -
      Math.min(3, (c.distanceMeters ?? 0) / 12000) +
      mix(c.id + context.day) * 2
    );
  };
  const ranked = pool
    .map((c) => ({ c, score: rank(c) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.c);
  const shown = new Set<Card>();
  const heroes = ranked.filter((c) => hasPhoto(c, broken) && c.openNow !== false);
  // Backups only occupy the cover. Keep the local results and ranking intact.
  const hero = heroes[turn % heroes.length] ?? backups.find(
    (c) => c.image?.asset && !p.hidden.includes(stopId(c)) && !broken.has(c.image.url),
  );
  if (hero) shown.add(hero);
  const sections: { title: string; places: Card[] }[] = [];
  function take(title: string, match: (c: Card) => boolean, limit = 5) {
    const places = ranked.filter((c) => !shown.has(c) && match(c)).slice(0, limit);
    if (places.length < 2) return;
    places.forEach((c) => shown.add(c));
    sections.push({ title, places });
  }
  take('Trending this week', (c) => !!c.trending);
  const fresh = (date: string | undefined, days: number) =>
    !!date && Date.parse(date) <= context.day + 86400000 && Date.parse(date) >= context.day - days * 86400000;
  take('Recently opened', (c) => fresh(c.opened, 90));
  take('Seasonal picks', (c) => context.seasonal.test(text(c)));
  take(context.title, (c) => themeIds.has(c.id));
  // Interleave twelve preference-led picks, five unseen and three wild cards per twenty.
  const picks: Card[] = [];
  const surprise = [...ranked].sort((a, b) => mix(b.id + context.day + turn) - mix(a.id + context.day + turn));
  for (let i = 0; i < Math.min(20, Math.floor(pool.length / 3)); i++) {
    const source = [2, 9, 16].includes(i) ? surprise : ranked;
    const available = (c: Card) =>
      !shown.has(c) && (!picks.length || categoryGroupOf(picks.at(-1)!) !== categoryGroupOf(c));
    const pick =
      source.find((c) => available(c) && (![1, 5, 8, 13, 18].includes(i) || unseen(c))) ??
      source.find(available) ??
      source.find((c) => !shown.has(c));
    if (pick) {
      shown.add(pick);
      picks.push(pick);
    }
  }
  if (picks.length)
    sections.splice(Math.min(1, sections.length), 0, { title: 'Picked for you', places: picks });
  take('Free to explore', (c) => cost(c) === 'Free');
  take(
    'Hidden gems',
    (c) => (c.providerRating ?? 0) >= 4.6 && (c.providerRatingCount ?? 0) >= 10 && c.providerRatingCount! < 150,
  );
  take('Popular on Echoo', (c) => !!c.popular);
  take('Editor’s picks', (c) => c.source === 'echoo' && c.features.includes('editor_pick'));
  take('New to Echoo this week', (c) => fresh(c.firstSeen, 7));
  if (visited.size) take('Beyond your recent Flows', (c) => !visited.has(c.title));
  take('Worth the drive', (c) => (c.distanceMeters ?? 0) > 15000 && (c.providerRating ?? 0) >= 4.5);
  take('Highly rated', (c) => (c.providerRating ?? 0) >= 4.5);
  return {
    hero,
    sections,
    remaining: cards.filter((c) => !shown.has(c) && !p.hidden.includes(stopId(c))),
    ranked,
  };
}

export function shortFlow(cards: Card[], city: string, now: number) {
  const open = cards.filter(
    (c) =>
      c.type === 'place' && c.openNow && visitInfo(c, now) && Date.parse(c.closesAt || '') > now + 120 * 60000,
  );
  for (const first of open.slice(0, 6)) {
    const stops = suggestStops(
      [first],
      open.filter((c) => c.category !== first.category),
    ).slice(0, 2);
    if (stops.length !== 2) continue;
    const [a, b] = stops;
    const km =
      Math.hypot(
        a.latitude! - b.latitude!,
        (a.longitude! - b.longitude!) * Math.cos((a.latitude! * Math.PI) / 180),
      ) * 111.2;
    if (!Number.isFinite(km) || km > 1.2) continue;
    const walk = Math.max(3, Math.ceil(km * 16));
    const start = Math.ceil(now / 300000) * 300000 + 300000;
    const entry = { ...schedule(stops, city), start, minutes: 85 + walk, title: 'Two stops in ' + city };
    const costKnown = stops.every((c) => c.minPrice != null || cost(c) === 'Free');
    return { entry, stops, walk, total: costKnown ? stops.reduce((n, c) => n + (c.minPrice ?? 0), 0) : null };
  }
}
