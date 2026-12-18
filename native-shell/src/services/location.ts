import type { EchooLocation, Market } from '@/src/models';

export type GtaMunicipality = {
  name: string;
  latitude: number;
  longitude: number;
  region: string;
};

const municipalitySeeds: Array<[string, number, number, string]> = [
  ['Toronto', 43.6532, -79.3832, 'Toronto'],
  ['Ajax', 43.8509, -79.0204, 'Durham'],
  ['Brock', 44.3045, -78.7276, 'Durham'],
  ['Clarington', 43.9353, -78.608, 'Durham'],
  ['Oshawa', 43.8971, -78.8658, 'Durham'],
  ['Pickering', 43.8384, -79.0868, 'Durham'],
  ['Scugog', 44.1116, -78.9445, 'Durham'],
  ['Uxbridge', 44.1086, -79.1224, 'Durham'],
  ['Whitby', 43.8975, -78.9429, 'Durham'],
  ['Aurora', 44.0065, -79.4504, 'York'],
  ['East Gwillimbury', 44.103, -79.447, 'York'],
  ['Georgina', 44.303, -79.366, 'York'],
  ['King', 43.997, -79.63, 'York'],
  ['Markham', 43.8561, -79.337, 'York'],
  ['Newmarket', 44.0592, -79.4613, 'York'],
  ['Richmond Hill', 43.8828, -79.4403, 'York'],
  ['Vaughan', 43.8563, -79.5085, 'York'],
  ['Whitchurch-Stouffville', 43.9708, -79.2444, 'York'],
  ['Brampton', 43.7315, -79.7624, 'Peel'],
  ['Caledon', 43.8769, -79.8654, 'Peel'],
  ['Mississauga', 43.589, -79.6441, 'Peel'],
  ['Burlington', 43.3255, -79.799, 'Halton'],
  ['Halton Hills', 43.63, -79.95, 'Halton'],
  ['Milton', 43.5183, -79.8774, 'Halton'],
  ['Oakville', 43.4675, -79.6877, 'Halton'],
];

export const GTA_MUNICIPALITIES: GtaMunicipality[] = municipalitySeeds.map(([name, latitude, longitude, region]) => ({
  name,
  latitude,
  longitude,
  region,
}));

export const GTA_MUNICIPALITY_GROUPS = ['Toronto', 'Durham', 'York', 'Peel', 'Halton'].map((region) => ({
  region,
  municipalities: GTA_MUNICIPALITIES.filter((municipality) => municipality.region === region),
}));

// Curated Ontario cities, not the complete provincial municipality directory.
export const ONTARIO_CITIES: GtaMunicipality[] = [
  ['Barrie', 44.3894, -79.6903],
  ['Guelph', 43.5448, -80.2482],
  ['Hamilton', 43.2557, -79.8711],
  ['Kingston', 44.2312, -76.486],
  ['Kitchener', 43.4516, -80.4925],
  ['London', 42.9849, -81.2453],
  ['Niagara Falls', 43.0896, -79.0849],
  ['Ottawa', 45.4215, -75.6972],
  ['Thunder Bay', 48.3809, -89.2477],
  ['Waterloo', 43.4643, -80.5204],
  ['Windsor', 42.3149, -83.0364],
].map(([name, latitude, longitude]) => ({ name: String(name), latitude: Number(latitude), longitude: Number(longitude), region: 'Other Ontario cities' }));

export const SELECTABLE_MUNICIPALITIES = [...GTA_MUNICIPALITIES, ...ONTARIO_CITIES];
export const MUNICIPALITY_GROUPS = [...GTA_MUNICIPALITY_GROUPS, { region: 'Other Ontario cities', municipalities: ONTARIO_CITIES }];
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.'’]/g, '').replace(/[-\s]+/g, ' ').trim();
const searchIndex = SELECTABLE_MUNICIPALITIES.map((municipality) => ({
  municipality,
  text: normalize(`${municipality.name} ${municipality.region} ${municipality.region === 'Other Ontario cities' ? 'Ontario' : 'GTA Region Ontario'}`),
}));

export function searchMunicipalities(query: string): GtaMunicipality[] {
  const terms = normalize(query).split(' ').filter(Boolean);
  return searchIndex.filter(({ text }) => terms.every((term) => text.includes(term))).map(({ municipality }) => municipality);
}

export function searchGtaMunicipalities(query: string): GtaMunicipality[] {
  const normalize = (value: string) => value.toLowerCase().replace(/[-\s]+/g, ' ').trim();
  const terms = normalize(query).split(' ').filter(Boolean);
  return GTA_MUNICIPALITIES.filter(({ name, region }) => {
    const searchable = normalize(`${name} ${region === 'Toronto' ? region : `${region} Region`}`);
    return terms.every((term) => searchable.includes(term));
  });
}

export function manualMunicipalityLocation(city: string): EchooLocation | null {
  const preset = FEATURED_MARKETS.find(m => city === m.country + ':' + m.name);
  if (preset) return marketLocation(preset);
  const municipality = SELECTABLE_MUNICIPALITIES.find((item) => normalize(item.name) === normalize(city));
  if (municipality) return { mode: 'manual', city: municipality.name, label: municipality.name };
  // Older saved city names have no country prefix. Never guess between markets.
  const name = normalize(city).replace(/^quebec$/, 'quebec city');
  const candidates = FEATURED_MARKETS.filter(m => normalize(m.name) === name);
  return candidates.length === 1 ? marketLocation(candidates[0]) : null;
}

export const DEFAULT_LOCATION: EchooLocation = {
  mode: 'manual',
  city: 'Toronto',
  label: 'Toronto',
};

export function unsupportedLocationMessage(location: EchooLocation, reason?: string): string {
  if (reason === 'outside_coverage') return 'Choose a location in Canada or the United Kingdom.';
  return `The discovery service does not currently support ${location.label}. Your selection is saved, but listings cannot load until service coverage is available.`;
}

// Public city centres for instant switching. Other towns and postal areas are
// resolved on demand and kept in memory only.
const featured: Array<[Market['country'], string, string, number, number]> = [
  ['CA', 'British Columbia', 'Vancouver', 49.2827, -123.1207],
  ['CA', 'British Columbia', 'Victoria', 48.4284, -123.3656],
  ['CA', 'Quebec', 'Montréal', 45.5017, -73.5673],
  ['CA', 'Quebec', 'Gatineau', 45.4765, -75.7013],
  ['CA', 'Quebec', 'Quebec City', 46.8139, -71.208],
  ['CA', 'Alberta', 'Calgary', 51.0447, -114.0719],
  ['CA', 'Alberta', 'Edmonton', 53.5461, -113.4938],
  ['CA', 'Alberta', 'Red Deer', 52.2681, -113.8112],
  ['CA', 'Manitoba', 'Winnipeg', 49.8951, -97.1384],
  ['CA', 'Saskatchewan', 'Saskatoon', 52.1332, -106.67],
  ['CA', 'Saskatchewan', 'Regina', 50.4452, -104.6189],
  ['CA', 'Nova Scotia', 'Halifax', 44.6488, -63.5752],
  ['CA', 'New Brunswick', 'Fredericton', 45.9636, -66.6431],
  ['CA', 'Prince Edward Island', 'Charlottetown', 46.2382, -63.1311],
  ['CA', 'Newfoundland and Labrador', "St. John's", 47.5615, -52.7126],
  ['CA', 'Northwest Territories', 'Yellowknife', 62.454, -114.3718],
  ['CA', 'Yukon', 'Whitehorse', 60.7212, -135.0568],
  ['CA', 'Nunavut', 'Iqaluit', 63.7467, -68.517],
  ['GB', 'England', 'London', 51.5074, -0.1278],
  ['GB', 'England', 'Manchester', 53.4808, -2.2426],
  ['GB', 'England', 'Birmingham', 52.4862, -1.8904],
  ['GB', 'England', 'Liverpool', 53.4084, -2.9916],
  ['GB', 'England', 'Leeds', 53.8008, -1.5491],
  ['GB', 'England', 'Bristol', 51.4545, -2.5879],
  ['GB', 'England', 'Sheffield', 53.3811, -1.4701],
  ['GB', 'England', 'Nottingham', 52.9548, -1.1581],
  ['GB', 'England', 'Newcastle upon Tyne', 54.9783, -1.6178],
  ['GB', 'England', 'Leicester', 52.6369, -1.1398],
  ['GB', 'England', 'Brighton', 50.8225, -0.1372],
  ['GB', 'England', 'Oxford', 51.752, -1.2577],
  ['GB', 'England', 'Cambridge', 52.2053, 0.1218],
  ['GB', 'Scotland', 'Edinburgh', 55.9533, -3.1883],
  ['GB', 'Scotland', 'Glasgow', 55.8642, -4.2518],
  ['GB', 'Wales', 'Cardiff', 51.4816, -3.1791],
  ['GB', 'Wales', 'Swansea', 51.6214, -3.9436],
  ['GB', 'Northern Ireland', 'Belfast', 54.5973, -5.9301],
];
export const FEATURED_MARKETS: Market[] = featured.map(([country, region, name, lat, lng]) => ({ country, region, name, lat, lng }));

export function marketLocation(market: Market): EchooLocation {
  return { mode: 'manual', city: market.name, label: [market.name, market.region].filter(Boolean).join(', '), market };
}

export function searchFeatured(country: Market['country'], input: string) {
  const query = normalize(input);
  const terms = query.split(' ');
  return FEATURED_MARKETS.filter(m => m.country === country &&
    terms.every(term => normalize(m.name + ' ' + m.region).includes(term)))
    .sort((a,b) => Number(normalize(b.name).startsWith(query)) - Number(normalize(a.name).startsWith(query)));
}
