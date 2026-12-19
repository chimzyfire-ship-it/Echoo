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
  if (/^US:\d{7,10}$/.test(city)) return restoreTown(city.slice(3));
  const preset = FEATURED_MARKETS.find(m => city === marketKey(m));
  if (preset) return marketLocation(preset);
  const municipality = SELECTABLE_MUNICIPALITIES.find((item) => normalize(item.name) === normalize(city));
  if (municipality) return { mode: 'manual', city: municipality.name, label: municipality.name };
  // Older saved city names have no country prefix. Never guess between markets.
  const name = normalize(city).replace(/^quebec$/, 'quebec city');
  const candidates = FEATURED_MARKETS.filter(m => m.country !== 'US' && normalize(m.name) === name);
  return candidates.length === 1 ? marketLocation(candidates[0]) : null;
}

export const DEFAULT_LOCATION: EchooLocation = {
  mode: 'manual',
  city: 'Toronto',
  label: 'Toronto',
};

export function unsupportedLocationMessage(location: EchooLocation, reason?: string): string {
  if (reason === 'outside_coverage') return 'Choose a location in Canada, the UK or the USA.';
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
  ['US', 'New York', 'New York', 40.7128, -74.006],
  ['US', 'California', 'Los Angeles', 34.0522, -118.2437],
  ['US', 'Illinois', 'Chicago', 41.8781, -87.6298],
  ['US', 'Texas', 'Houston', 29.7604, -95.3698],
  ['US', 'Florida', 'Miami', 25.7617, -80.1918],
  ['US', 'District of Columbia', 'Washington', 38.9072, -77.0369],
  ['US', 'Washington', 'Seattle', 47.6062, -122.3321],
  ['US', 'Massachusetts', 'Boston', 42.3601, -71.0589],
  ['US', 'Georgia', 'Atlanta', 33.749, -84.388],
  ['US', 'Pennsylvania', 'Philadelphia', 39.9526, -75.1652],
  ['US', 'Arizona', 'Phoenix', 33.4484, -112.074],
  ['US', 'Nevada', 'Las Vegas', 36.1699, -115.1398],
  ['US', 'Colorado', 'Denver', 39.7392, -104.9903],
  ['US', 'Alabama', 'Birmingham', 33.5186, -86.8104],
  ['US', 'Alaska', 'Anchorage', 61.2181, -149.9003],
  ['US', 'Arkansas', 'Little Rock', 34.7465, -92.2896],
  ['US', 'Connecticut', 'Hartford', 41.7658, -72.6734],
  ['US', 'Delaware', 'Wilmington', 39.7391, -75.5398],
  ['US', 'Hawaii', 'Honolulu', 21.3069, -157.8583],
  ['US', 'Idaho', 'Boise', 43.615, -116.2023],
  ['US', 'Indiana', 'Indianapolis', 39.7684, -86.1581],
  ['US', 'Iowa', 'Des Moines', 41.5868, -93.625],
  ['US', 'Kansas', 'Wichita', 37.6872, -97.3301],
  ['US', 'Kentucky', 'Louisville', 38.2527, -85.7585],
  ['US', 'Louisiana', 'New Orleans', 29.9511, -90.0715],
  ['US', 'Maine', 'Portland', 43.6591, -70.2568],
  ['US', 'Maryland', 'Baltimore', 39.2904, -76.6122],
  ['US', 'Michigan', 'Detroit', 42.3314, -83.0458],
  ['US', 'Minnesota', 'Minneapolis', 44.9778, -93.265],
  ['US', 'Mississippi', 'Jackson', 32.2988, -90.1848],
  ['US', 'Missouri', 'St. Louis', 38.627, -90.1994],
  ['US', 'Montana', 'Billings', 45.7833, -108.5007],
  ['US', 'Nebraska', 'Omaha', 41.2565, -95.9345],
  ['US', 'New Hampshire', 'Manchester', 42.9956, -71.4548],
  ['US', 'New Jersey', 'Newark', 40.7357, -74.1724],
  ['US', 'New Mexico', 'Albuquerque', 35.0844, -106.6504],
  ['US', 'North Carolina', 'Charlotte', 35.2271, -80.8431],
  ['US', 'North Dakota', 'Fargo', 46.8772, -96.7898],
  ['US', 'Ohio', 'Columbus', 39.9612, -82.9988],
  ['US', 'Oklahoma', 'Oklahoma City', 35.4676, -97.5164],
  ['US', 'Oregon', 'Portland', 45.5152, -122.6784],
  ['US', 'Rhode Island', 'Providence', 41.824, -71.4128],
  ['US', 'South Carolina', 'Charleston', 32.7765, -79.9311],
  ['US', 'South Dakota', 'Sioux Falls', 43.5446, -96.7311],
  ['US', 'Tennessee', 'Nashville', 36.1627, -86.7816],
  ['US', 'Utah', 'Salt Lake City', 40.7608, -111.891],
  ['US', 'Vermont', 'Burlington', 44.4759, -73.2121],
  ['US', 'Virginia', 'Richmond', 37.5407, -77.436],
  ['US', 'West Virginia', 'Charleston', 38.3498, -81.6326],
  ['US', 'Wisconsin', 'Milwaukee', 43.0389, -87.9065],
  ['US', 'Wyoming', 'Cheyenne', 41.14, -104.8202],
  ['US', 'Puerto Rico', 'San Juan', 18.4655, -66.1057],
  ['US', 'U.S. Virgin Islands', 'Charlotte Amalie', 18.3419, -64.9307],
  ['US', 'Guam', 'Hagåtña', 13.4757, 144.7489],
  ['US', 'American Samoa', 'Pago Pago', -14.2756, -170.702],
  ['US', 'Northern Mariana Islands', 'Saipan', 15.185, 145.746],
  ['US', 'California', 'San Francisco', 37.7749, -122.4194],
  ['US', 'California', 'San Diego', 32.7157, -117.1611],
  ['US', 'Texas', 'Dallas', 32.7767, -96.797],
  ['US', 'Texas', 'Austin', 30.2672, -97.7431],
  ['US', 'Texas', 'San Antonio', 29.4241, -98.4936],
  ['US', 'Florida', 'Orlando', 28.5383, -81.3792],
  ['US', 'Florida', 'Tampa', 27.9506, -82.4572],
  ['US', 'Ohio', 'Cleveland', 41.4993, -81.6944],
  ['US', 'Pennsylvania', 'Pittsburgh', 40.4406, -79.9959],
  ['US', 'Missouri', 'Kansas City', 39.0997, -94.5786],
];
export const FEATURED_MARKETS: Market[] = featured.map(([country, region, name, lat, lng]) => ({ country, region, name, lat, lng }));

export function marketLocation(market: Market): EchooLocation {
  return { mode: 'manual', city: market.name, label: [market.name, market.region].filter(Boolean).join(', '), market };
}

const states: Record<string, string> = {
  AK: 'Alaska',
  AL: 'Alabama',
  AR: 'Arkansas',
  AS: 'American Samoa',
  AZ: 'Arizona',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DC: 'District of Columbia',
  DE: 'Delaware',
  FL: 'Florida',
  GA: 'Georgia',
  GU: 'Guam',
  HI: 'Hawaii',
  IA: 'Iowa',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  MA: 'Massachusetts',
  MD: 'Maryland',
  ME: 'Maine',
  MI: 'Michigan',
  MN: 'Minnesota',
  MO: 'Missouri',
  MP: 'Northern Mariana Islands',
  MS: 'Mississippi',
  MT: 'Montana',
  NC: 'North Carolina',
  ND: 'North Dakota',
  NE: 'Nebraska',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NV: 'Nevada',
  NY: 'New York',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  PR: 'Puerto Rico',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VA: 'Virginia',
  VI: 'U.S. Virgin Islands',
  VT: 'Vermont',
  WA: 'Washington',
  WI: 'Wisconsin',
  WV: 'West Virginia',
  WY: 'Wyoming',
};

export function searchFeatured(country: Market['country'], input: string) {
  const query = normalize(input.replace(/,/g, ' '));
  if (country === 'US') return searchUS(query);
  const terms = query.split(' ');
  return FEATURED_MARKETS.filter(m => m.country === country &&
    terms.every(term => normalize(m.name + ' ' + m.region).includes(term)))
    .sort((a,b) => Number(normalize(b.name).startsWith(query)) - Number(normalize(a.name).startsWith(query)));
}

export function marketKey(m: Market) {
  return m.country === 'US' ? 'US:' + (m.censusId ?? m.region + ':' + m.name) : m.country + ':' + m.name;
}

function townRows(): Record<string, string> {
  // Defer loading Census data until a US town is searched or restored.
  return require('../content/us-towns.json');
}

function town(code: string, row: string): Market {
  const [name, censusId, y, x] = row.split('|');
  return { country: 'US', region: states[code], name, censusId, lat: Number(y) / 1e4, lng: Number(x) / 1e4 };
}

function restoreTown(id: string) {
  for (const [code, rows] of Object.entries(townRows())) {
    const at = rows.indexOf('|' + id + '|');
    if (at < 0) continue;
    const end = rows.indexOf('\n', at);
    return marketLocation(town(code, rows.slice(rows.lastIndexOf('\n', at) + 1, end < 0 ? undefined : end)));
  }
  return null;
}

const usFeatured = FEATURED_MARKETS.filter(m => m.country === 'US');
const townIndex = new Map<string, { search: string; row: string }[]>();
function searchUS(query: string): Market[] {
  if (!query) return usFeatured;
  if (/^\d/.test(query)) {
    if (!/^\d{5}(?: \d{4})?$/.test(query)) return [];
    const zip = query.slice(0, 5);
    const point = require('../content/us-zip-areas.json')[zip];
    return point ? [{ country: 'US', region: 'ZIP area', name: zip, lat: point[0] / 1e4, lng: point[1] / 1e4 }] : [];
  }
  const regions = Object.entries(states);
  const byState = regions.filter(([code, region]) => code.toLowerCase() === query || normalize(region).startsWith(query));
  const matches = usFeatured.filter(m => normalize(m.name).startsWith(query) || byState.some(([, region]) => region === m.region));
  if (query.length < 2) return matches;
  // Prefer a qualified city, while preserving unqualified names such as New York.
  const suffix = regions.flatMap(([code, region]) => [code.toLowerCase(), normalize(region)]
    .map(text => ({ code, text }))).sort((a, b) => b.text.length - a.text.length)
    .find(({ text }) => query.endsWith(' ' + text));
  const exact: Market[] = [], prefix: Market[] = [];
  for (const [code, rows] of Object.entries(townRows())) {
    const term = suffix?.code === code ? query.slice(0, -suffix.text.length - 1) : query;
    if (suffix?.code === code) {
      exact.push(...usFeatured.filter(m => m.region === states[code] && normalize(m.name) === term));
    }
    let index = townIndex.get(code);
    if (!index) {
      index = rows.split('\n').map(row => ({ row, search: normalize(row.slice(0, row.indexOf('|')).replace(/,/g, ' ')) }));
      townIndex.set(code, index);
    }
    for (const { row, search } of index) {
      if (search === term) exact.push(town(code, row));
      else if (prefix.length < 40 && search.startsWith(term)) prefix.push(town(code, row));
    }
  }
  const seen = new Set<string>();
  return [...matches, ...exact, ...prefix].filter(m => {
    const key = m.name + '|' + m.region;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 40);
}
