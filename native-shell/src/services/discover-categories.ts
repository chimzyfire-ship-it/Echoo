import type { DiscoveryCard, DiscoveryIntent } from '../models';

export interface DiscoverCategory {
  key: string;
  label: string;
  headline?: string;
  subhead?: string;
  query?: string;
  match?: RegExp;
}

export const DISCOVER_CATEGORIES: DiscoverCategory[] = [
  {
    key: 'discover',
    label: 'Discover',
    headline: 'Worth going out for',
    subhead: 'Curated spots around',
  },
  {
    key: 'food',
    label: 'Food',
    headline: 'Tables worth leaving for',
    subhead: 'Bistros, chef spots & dining in',
  },
  {
    key: 'cocktails',
    label: 'Cocktails',
    headline: 'Cocktails & Speakeasies',
    subhead: 'Mixology, hidden doors & lounges in',
  },
  {
    key: 'music',
    label: 'Live music',
    headline: 'Live Sound & Concerts',
    subhead: 'Jazz, stages & vinyl listening bars in',
  },
  {
    key: 'nightlife',
    label: 'Nightlife',
    headline: 'After-Dark & Clubs',
    subhead: 'DJ sets, dance floors & energy in',
  },
  {
    key: 'comedy',
    label: 'Comedy',
    headline: 'Stand-up & Laughs',
    subhead: 'Comedy clubs & showcases in',
  },
  {
    key: 'sports',
    label: 'Sports',
    headline: 'Game Day & Arcades',
    subhead: 'Sports lounges, big screens & gaming in',
  },
  {
    key: 'art',
    label: 'Art & Exhibits',
    headline: 'Creative Spaces & Galleries',
    subhead: 'Exhibits, immersive art & museums in',
  },
  {
    key: 'late-night',
    label: 'Late night',
    headline: 'Late-Night Bites',
    subhead: 'Open late, comfort food & 2 AM spots in',
  },
  {
    key: 'cafes',
    label: 'Cafes & Matcha',
    headline: 'Artisan Coffee & Day Vibes',
    subhead: 'Roasters, matcha studios & bakeries in',
  },
  {
    key: 'markets',
    label: 'Pop-ups',
    headline: 'Pop-ups & Markets',
    subhead: 'Night markets, artisan makers & drops in',
  },
  {
    key: 'events',
    label: 'Events',
    headline: 'Festivals & Gatherings',
    subhead: 'What is happening around',
  },
  {
    key: 'tourism',
    label: 'Tourism',
    headline: 'Landmarks & Attractions',
    subhead: 'Iconic city stops in',
  },
  { key: "brunch", label: "Brunch", query: "brunch restaurants", headline: "Slow mornings, good brunch", subhead: "Breakfast tables & weekend brunch in", match: /\b(?:brunch|breakfast)/i },
  { key: "desserts", label: "Sweet treats", query: "dessert shops", headline: "A little something sweet", subhead: "Ice cream, pastries & dessert stops in", match: /\b(?:dessert|ice cream|gelato|bakery|pastr|patisserie|chocolat|donut|doughnut|sweet)/i },
  { key: "hiking", label: "Hikes & trails", query: "hiking trails", headline: "Take the scenic route", subhead: "Trails & conservation areas around", match: /\b(?:hikes?|hiking|trails?|conservation|nature reserve)\b/i },
  { key: "parks", label: "Parks & gardens", query: "parks and botanical gardens", headline: "Room to breathe", subhead: "Green spaces & gardens around", match: /\b(?:parks?\b|garden|arboretum)/i },
  { key: "skating", label: "Skating", query: "ice skating rinks", headline: "Meet you at the rink", subhead: "Indoor & seasonal outdoor skating in", match: /\b(?:skat|ice rink|arena)/i },
  { key: "skiing", label: "Ski & snowboard", query: "ski resorts", headline: "Make a snow day of it", subhead: "Ski hills & snowboard destinations near", match: /\b(?:ski\b|skiing\b|snowboard)/i },
  { key: "escape-rooms", label: "Escape rooms", query: "escape rooms", headline: "A puzzle worth teaming up for", subhead: "Escape rooms & puzzle adventures in", match: /\b(?:escape|puzzle)/i },
  { key: "board-games", label: "Board games", query: "board game cafes", headline: "Your next game night", subhead: "Board game caf\u00e9s & tabletop hangouts in", match: /\b(?:board game|tabletop|game caf)/i },
  { key: "bowling", label: "Bowling", query: "bowling alleys", headline: "A little friendly competition", subhead: "Bowling lanes & group hangouts in", match: /\b(?:bowling|bowl\b)/i },
  { key: "climbing", label: "Climbing", query: "indoor rock climbing gyms", headline: "Find your next challenge", subhead: "Bouldering & climbing gyms in", match: /\b(?:climb|boulder)/i },
  { key: "pottery", label: "Pottery & crafts", query: "pottery studios classes", headline: "Make something together", subhead: "Pottery studios & creative workshops in", match: /\b(?:pottery|ceramic|craft|paint|art studio)/i },
  { key: "wellness", label: "Spas & saunas", query: "day spas and saunas", headline: "Take a proper breather", subhead: "Spas, saunas & thermal experiences in", match: /\b(?:spas?\b|sauna|thermal|wellness)/i },
  { key: "breweries", label: "Breweries", query: "craft breweries taprooms", headline: "Find your next favourite pour", subhead: "Local breweries & tasting rooms in", match: /\b(?:brewer|taproom|brewpub)/i },
  { key: "water", label: "Paddle & kayak", query: "kayak canoe rentals", headline: "A day on the water", subhead: "Kayak, canoe & paddleboard outfitters near", match: /\b(?:kayak|canoe|paddle|boat rental|outfitter)/i },
];

// Specific activity pills use the existing search contract, so both owned
// inventory and live providers receive the activity instead of a broad feed.
export function discoveryCategoryRequest(key: string, search = ''): { intent: DiscoveryIntent; query: string } {
  if (search.trim()) return { intent: 'search', query: search.trim() };
  const category = DISCOVER_CATEGORIES.find((item) => item.key === key);
  if (category?.query) return { intent: 'search', query: category.query };
  return { intent: (category?.key ?? 'discover') as DiscoveryIntent, query: '' };
}

// Both catalogues remain searchable when travelling. Only the shortcut order
// changes with the selected country.
const localActivities: DiscoverCategory[] = [
  { key: 'tea', label: 'Afternoon tea', query: 'afternoon tea rooms', match: /\b(tea rooms?|tearooms?|afternoon tea|high tea|tea house|tea shop)\b/i },
  { key: 'pubs', label: 'Pub gardens', query: 'pubs with beer gardens', match: /\b(pub gardens?|beer gardens?|outdoor seating)\b/i },
  { key: 'football', label: 'Football', query: 'football stadiums', match: /\b(football|soccer|fc)\b/i },
  { key: 'walks', label: 'Country walks', query: 'country parks and walking paths', match: /\b(walks?|walking|country parks?|trails?|nature reserve|footpath|woods?)\b/i },
  { key: 'theatre', label: 'Theatre', query: 'performing arts theatres', match: /\b(performing arts|theatres?|theaters?|playhouse)\b/i },
  { key: 'hockey', label: 'Ice hockey', query: 'ice hockey arenas', match: /\b(hockey|ice rink)\b/i },
  { key: 'poutine', label: 'Poutine', query: 'poutine restaurants', match: /\b(poutine|poutinerie|casse cro[uû]te)\b/i },
  { key: 'patios', label: 'Patio dining', query: 'patio restaurants', match: /\b(patios?|terrasse|terrace|outdoor seating)\b/i },
  { key: 'curling', label: 'Curling', query: 'curling clubs', match: /\bcurling\b/i },
  { key: 'farmers', label: 'Farmers’ markets', query: 'farmers markets', match: /\b(farmers?[’']? markets?|farm shop|marché|farmstand)\b/i },
];
DISCOVER_CATEGORIES.push(...localActivities);

export function cityActivities(country: 'CA' | 'GB') {
  const keys = country === 'GB'
    ? ['tea', 'theatre', 'pubs', 'walks', 'football', 'farmers']
    : ['skating', 'poutine', 'hockey', 'patios', 'curling', 'water'];
  return keys.map(key => DISCOVER_CATEGORIES.find(c => c.key === key)!);
}

const evidence: Record<string, RegExp> = {
  food: /\b(restaurants?|food|dining|bistro|diner|eatery|caf[eé]|bakery|takeaway|pizza|sushi|steakhouse|burger|brunch|grill|meal|tacos?)\b/i,
  cocktails: /\b(cocktails?|speakeasy|mixology|martini)\b/i,
  music: /\b(live music|concerts?|music venue|jazz|live bands?|music hall|music festival|opera|symphony|orchestra)\b/i,
  nightlife: /\b(nightlife|night ?clubs?|dance clubs?|bars?|pubs?|lounges?|disco|dj)\b/i,
  comedy: /\b(comedy|stand up|improv)\b/i,
  sports: /\b(sports?|stadiums?|arenas?|arcades?|football|hockey|soccer|tennis|cricket|badminton|pickleball|basketball|golf)\b/i,
  art: /\b(art|arts|exhibitions?|exhibits?|museums?|galler(?:y|ies))\b/i,
  'late-night': /\b(late night|open late|24 hours?|24h|after hours|midnight)\b/i,
  cafes: /\b(caf[eé]s?|coffee|espresso|matcha|roasters?|tea house|boba)\b/i,
  markets: /\b(pop ups?|markets?|bazaar|marché)\b/i,
  tourism: /\b(tourist attraction|landmarks?|museums?|tourism|tours?|historic sites?|monuments?|castles?|observation deck|aquarium|zoo)\b/i,
};

function signals(card: DiscoveryCard) {
  // Google descriptions in this feed are formatted addresses. A venue on
  // Park Street or by a stadium does not qualify for parks or sports.
  return [card.title, card.category, ...card.features,
    card.source === 'echoo' && card.address !== card.description ? card.description : '']
    .join(' ').replace(/[_-]+/g, ' ');
}

export function matchesDiscoveryCategory(card: DiscoveryCard, key: string): boolean {
  if (key === 'discover' || key === 'search') return true;
  if (key === 'events') return card.type === 'event' || !!card.startsAt && Number.isFinite(Date.parse(card.startsAt));
  if (key === 'parks' && /restaurant|bar\b|cafe|hotel|parking|garden center|garden centre/i.test(card.category)) return false;
  if (key === 'nightlife' && /ice cream|juice bar|salad bar|snack bar|coffee bar/i.test(signals(card))) return false;
  const pattern = DISCOVER_CATEGORIES.find(c => c.key === key)?.match ?? evidence[key];
  return !!pattern?.test(signals(card));
}

type Lens = { slug: string; aliases: string[] };
const normalize = (s: string) => ' ' + s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
export function matchesCulture(card: DiscoveryCard, lens?: Lens | null) {
  if (!lens) return true;
  if (card.source === 'echoo' && card.features.includes('culture:' + lens.slug)) return true;
  const text = normalize(signals(card));
  return lens.aliases.some(alias => !/^(caribbean|desi)$/i.test(alias) && normalize(alias).length > 3 && text.includes(normalize(alias)));
}

export function filteredPlaces(cards: DiscoveryCard[], key: string, lens?: Lens | null) {
  const seen = new Set<string>();
  return cards.filter(card => {
    const id = card.canonicalId || card.id;
    if (seen.has(id) || !matchesDiscoveryCategory(card, key) || !matchesCulture(card, lens)) return false;
    seen.add(id);
    return true;
  });
}

// Preserve provider order among equal matches. Never merge same-name branches
// without an identical street address.
export function rankSearch(cards: DiscoveryCard[], term: string) {
  const needle = normalize(term).trim();
  if (!needle) return cards;
  const tokens = needle.split(' ');
  const seen = new Set<string>();
  return cards.map(card => {
    const title = normalize(card.title).trim();
    const address = normalize(card.address ?? '').trim();
    const identity = address && title ? [card.country,card.city,title,address].join('|') : card.id;
    const fields = normalize([card.title,card.category,...card.features].join(' '));
    const rank = title === needle ? 6 : title.startsWith(needle) ? 5 : title.includes(needle) ? 4 :
      tokens.every(word => fields.includes(word)) ? 3 : address.includes(needle) ? 2 : 1;
    return { card, rank, identity };
  }).sort((a,b)=>b.rank-a.rank).filter(({identity})=>{
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  }).map(({card})=>card);
}
