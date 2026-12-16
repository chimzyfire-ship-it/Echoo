import AsyncStorage from '@react-native-async-storage/async-storage';

import type { DiscoveryIntent } from '@/src/models';

export function flagEmoji(code: string): string {
  const upper = code.toUpperCase();
  if (upper.length !== 2) return '🌐';
  const first = upper.charCodeAt(0) - 65 + 0x1f1e6;
  const second = upper.charCodeAt(1) - 65 + 0x1f1e6;
  if (first < 0x1f1e6 || first > 0x1f1ff || second < 0x1f1e6 || second > 0x1f1ff) return '🌐';
  return String.fromCodePoint(first, second);
}

const COUNTRY_NAMES: Record<string, string> = {
  AD: 'Andorra',
  AE: 'United Arab Emirates',
  AF: 'Afghanistan',
  AG: 'Antigua & Barbuda',
  AI: 'Anguilla',
  AL: 'Albania',
  AM: 'Armenia',
  AO: 'Angola',
  AQ: 'Antarctica',
  AR: 'Argentina',
  AS: 'American Samoa',
  AT: 'Austria',
  AU: 'Australia',
  AW: 'Aruba',
  AX: 'Åland Islands',
  AZ: 'Azerbaijan',
  BA: 'Bosnia & Herzegovina',
  BB: 'Barbados',
  BD: 'Bangladesh',
  BE: 'Belgium',
  BF: 'Burkina Faso',
  BG: 'Bulgaria',
  BH: 'Bahrain',
  BI: 'Burundi',
  BJ: 'Benin',
  BL: 'Saint Barthélemy',
  BM: 'Bermuda',
  BN: 'Brunei',
  BO: 'Bolivia',
  BQ: 'Caribbean Netherlands',
  BR: 'Brazil',
  BS: 'Bahamas',
  BT: 'Bhutan',
  BV: 'Bouvet Island',
  BW: 'Botswana',
  BY: 'Belarus',
  BZ: 'Belize',
  CA: 'Canada',
  CC: 'Cocos (Keeling) Islands',
  CD: 'Democratic Republic of the Congo',
  CF: 'Central African Republic',
  CG: 'Republic of the Congo',
  CH: 'Switzerland',
  CI: 'Côte d’Ivoire',
  CK: 'Cook Islands',
  CL: 'Chile',
  CM: 'Cameroon',
  CN: 'China',
  CO: 'Colombia',
  CR: 'Costa Rica',
  CU: 'Cuba',
  CV: 'Cape Verde',
  CW: 'Curaçao',
  CX: 'Christmas Island',
  CY: 'Cyprus',
  CZ: 'Czech Republic',
  DE: 'Germany',
  DJ: 'Djibouti',
  DK: 'Denmark',
  DM: 'Dominica',
  DO: 'Dominican Republic',
  DZ: 'Algeria',
  EC: 'Ecuador',
  EE: 'Estonia',
  EG: 'Egypt',
  EH: 'Western Sahara',
  ER: 'Eritrea',
  ES: 'Spain',
  ET: 'Ethiopia',
  FI: 'Finland',
  FJ: 'Fiji',
  FK: 'Falkland Islands',
  FM: 'Micronesia',
  FO: 'Faroe Islands',
  FR: 'France',
  GA: 'Gabon',
  GB: 'United Kingdom',
  GD: 'Grenada',
  GE: 'Georgia',
  GF: 'French Guiana',
  GG: 'Guernsey',
  GH: 'Ghana',
  GI: 'Gibraltar',
  GL: 'Greenland',
  GM: 'Gambia',
  GN: 'Guinea',
  GP: 'Guadeloupe',
  GQ: 'Equatorial Guinea',
  GR: 'Greece',
  GS: 'South Georgia',
  GT: 'Guatemala',
  GU: 'Guam',
  GW: 'Guinea-Bissau',
  GY: 'Guyana',
  HK: 'Hong Kong',
  HM: 'Heard & McDonald Islands',
  HN: 'Honduras',
  HR: 'Croatia',
  HT: 'Haiti',
  HU: 'Hungary',
  ID: 'Indonesia',
  IE: 'Ireland',
  IL: 'Israel',
  IM: 'Isle of Man',
  IN: 'India',
  IO: 'British Indian Ocean Territory',
  IQ: 'Iraq',
  IR: 'Iran',
  IS: 'Iceland',
  IT: 'Italy',
  JE: 'Jersey',
  JM: 'Jamaica',
  JO: 'Jordan',
  JP: 'Japan',
  KE: 'Kenya',
  KG: 'Kyrgyzstan',
  KH: 'Cambodia',
  KI: 'Kiribati',
  KM: 'Comoros',
  KN: 'Saint Kitts & Nevis',
  KP: 'North Korea',
  KR: 'South Korea',
  KW: 'Kuwait',
  KY: 'Cayman Islands',
  KZ: 'Kazakhstan',
  LA: 'Laos',
  LB: 'Lebanon',
  LC: 'Saint Lucia',
  LI: 'Liechtenstein',
  LK: 'Sri Lanka',
  LR: 'Liberia',
  LS: 'Lesotho',
  LT: 'Lithuania',
  LU: 'Luxembourg',
  LV: 'Latvia',
  LY: 'Libya',
  MA: 'Morocco',
  MC: 'Monaco',
  MD: 'Moldova',
  ME: 'Montenegro',
  MF: 'Saint Martin',
  MG: 'Madagascar',
  MH: 'Marshall Islands',
  MK: 'North Macedonia',
  ML: 'Mali',
  MM: 'Myanmar',
  MN: 'Mongolia',
  MO: 'Macau',
  MP: 'Northern Mariana Islands',
  MQ: 'Martinique',
  MR: 'Mauritania',
  MS: 'Montserrat',
  MT: 'Malta',
  MU: 'Mauritius',
  MV: 'Maldives',
  MW: 'Malawi',
  MX: 'Mexico',
  MY: 'Malaysia',
  MZ: 'Mozambique',
  NA: 'Namibia',
  NC: 'New Caledonia',
  NE: 'Niger',
  NF: 'Norfolk Island',
  NG: 'Nigeria',
  NI: 'Nicaragua',
  NL: 'Netherlands',
  NO: 'Norway',
  NP: 'Nepal',
  NR: 'Nauru',
  NU: 'Niue',
  NZ: 'New Zealand',
  OM: 'Oman',
  PA: 'Panama',
  PE: 'Peru',
  PF: 'French Polynesia',
  PG: 'Papua New Guinea',
  PH: 'Philippines',
  PK: 'Pakistan',
  PL: 'Poland',
  PM: 'Saint Pierre & Miquelon',
  PN: 'Pitcairn Islands',
  PR: 'Puerto Rico',
  PS: 'Palestine',
  PT: 'Portugal',
  PW: 'Palau',
  PY: 'Paraguay',
  QA: 'Qatar',
  RE: 'Réunion',
  RO: 'Romania',
  RS: 'Serbia',
  RU: 'Russia',
  RW: 'Rwanda',
  SA: 'Saudi Arabia',
  SB: 'Solomon Islands',
  SC: 'Seychelles',
  SD: 'Sudan',
  SE: 'Sweden',
  SG: 'Singapore',
  SH: 'Saint Helena',
  SI: 'Slovenia',
  SJ: 'Svalbard & Jan Mayen',
  SK: 'Slovakia',
  SL: 'Sierra Leone',
  SM: 'San Marino',
  SN: 'Senegal',
  SO: 'Somalia',
  SR: 'Suriname',
  SS: 'South Sudan',
  ST: 'São Tomé & Príncipe',
  SV: 'El Salvador',
  SX: 'Sint Maarten',
  SY: 'Syria',
  SZ: 'Eswatini',
  TC: 'Turks & Caicos Islands',
  TD: 'Chad',
  TF: 'French Southern Territories',
  TG: 'Togo',
  TH: 'Thailand',
  TJ: 'Tajikistan',
  TK: 'Tokelau',
  TL: 'Timor-Leste',
  TM: 'Turkmenistan',
  TN: 'Tunisia',
  TO: 'Tonga',
  TR: 'Turkey',
  TT: 'Trinidad & Tobago',
  TV: 'Tuvalu',
  TW: 'Taiwan',
  TZ: 'Tanzania',
  UA: 'Ukraine',
  UG: 'Uganda',
  UM: 'U.S. Outlying Islands',
  US: 'United States',
  UY: 'Uruguay',
  UZ: 'Uzbekistan',
  VA: 'Vatican City',
  VC: 'Saint Vincent & the Grenadines',
  VE: 'Venezuela',
  VG: 'British Virgin Islands',
  VI: 'U.S. Virgin Islands',
  VN: 'Vietnam',
  VU: 'Vanuatu',
  WF: 'Wallis & Futuna',
  WS: 'Samoa',
  XK: 'Kosovo',
  YE: 'Yemen',
  YT: 'Mayotte',
  ZA: 'South Africa',
  ZM: 'Zambia',
  ZW: 'Zimbabwe',
};

const SEARCH_ALIASES: Record<string, string[]> = {
  CA: ['Canadian', 'Canada'],
  US: ['American', 'America', 'USA', 'United States of America'],
  GB: ['British', 'Britain', 'UK', 'Great Britain', 'England', 'English', 'Scotland', 'Scottish', 'Wales', 'Welsh', 'Northern Irish'],
  NG: ['Nigerian', 'Naija', 'Nollywood', 'Nigérian', 'Nigériane'],
  TH: ['Thai', 'Thaïlandais', 'Thaïlandaise'],
  MY: ['Malaysian'], ID: ['Indonesian'], LK: ['Sri Lankan', 'Ceylon'],
  NP: ['Nepalese', 'Nepali'], AF: ['Afghan'], TW: ['Taiwanese'],
  SG: ['Singaporean'], KH: ['Cambodian', 'Khmer'], LA: ['Laotian', 'Lao'],
  SY: ['Syrian'], IQ: ['Iraqi'], IL: ['Israeli'], JO: ['Jordanian'],
  DZ: ['Algerian'], TN: ['Tunisian'], SD: ['Sudanese'],
  UG: ['Ugandan'], ZW: ['Zimbabwean'], SN: ['Senegalese'], CM: ['Cameroonian'],
  CU: ['Cuban'], AR: ['Argentinian', 'Argentine'], PE: ['Peruvian'],
  VE: ['Venezuelan'], CL: ['Chilean'], DO: ['Dominican'], PR: ['Puerto Rican'],
  BE: ['Belgian'], CH: ['Swiss'], AT: ['Austrian'], SE: ['Swedish'],
  DK: ['Danish'], FI: ['Finnish'], NO: ['Norwegian'], RO: ['Romanian'],
  HU: ['Hungarian'], BG: ['Bulgarian'], LT: ['Lithuanian'], RS: ['Serbian'],
  AU: ['Australian'], NZ: ['New Zealand', 'Kiwi'],

  GH: ['Ghanaian'],
  JM: ['Jamaican', 'Caribbean'],
  TT: ['Trinidadian', 'Tobagonian', 'Trini', 'Caribbean'],
  HT: ['Haitian', 'Caribbean'],
  BB: ['Barbadian', 'Bajan', 'Caribbean'],
  CI: ['Ivorian', 'Ivory Coast'],
  CD: ['Congo DR', 'DR Congo', 'Kinshasa'],
  CG: ['Congo Brazzaville'],
  CZ: ['Czechia'],
  DE: ['German'],
  FR: ['French'],
  IT: ['Italian'],
  ES: ['Spanish'],
  PT: ['Portuguese'],
  GR: ['Greek'],
  IE: ['Irish'],
  IN: ['Indian', 'Desi', 'Bharat'],
  PK: ['Pakistani', 'Desi'],
  BD: ['Bangladeshi', 'Desi'],
  CN: ['Chinese'],
  JP: ['Japanese'],
  KR: ['Korean', 'South Korea'],
  KP: ['North Korea'],
  VN: ['Vietnamese'],
  PH: ['Filipino', 'Pinoy'],
  MX: ['Mexican'],
  BR: ['Brazilian'],
  CO: ['Colombian'],
  ET: ['Ethiopian'],
  ER: ['Eritrean'],
  SO: ['Somali'],
  KE: ['Kenyan'],
  ZA: ['South African'],
  EG: ['Egyptian'],
  MA: ['Moroccan'],
  LB: ['Lebanese'],
  IR: ['Iranian', 'Persian', 'Persia'],
  TR: ['Turkish', 'Türkiye'],
  UA: ['Ukrainian'],
  PL: ['Polish'],
  NL: ['Dutch', 'Holland'],
  SZ: ['Swaziland'],
  TL: ['East Timor'],
  MM: ['Burma', 'Burmese'],
  PS: ['Palestinian'],
  RU: ['Russian'],
  AE: ['Emirates', 'Emirati', 'Dubai', 'Abu Dhabi'],
  SA: ['Saudi', 'Saudi Arabian'],
};

export type CultureCountry = {
  code: string;
  slug: string;
  label: string;
  flag: string;
  aliases: string[];
};

export const COUNTRIES: CultureCountry[] = Object.entries(COUNTRY_NAMES).map(([code, label]) => {
  return {
    code,
    slug: code.toLowerCase(),
    label,
    flag: flagEmoji(code),
    aliases: [...new Set([label, ...(SEARCH_ALIASES[code] ?? [])])],
  };
}).sort((a, b) => a.label.localeCompare(b.label));

export function countryFor(value: string): CultureCountry | null {
  const key = value.trim().toLowerCase();
  if (!key) return null;
  return (
    COUNTRIES.find(
      (country) =>
        country.slug === key ||
        country.code.toLowerCase() === key ||
        country.label.toLowerCase() === key ||
        country.aliases.some((alias) => alias.toLowerCase() === key),
    ) ?? null
  );
}

// One search concept per request. Combining a dozen topics causes a
// provider to favour whichever broad venue type it recognises first.
const topics: Record<string,string> = {
  discover:'things to do', trending:'popular places', events:'local festivals and events',
  food:'restaurants', cocktails:'cocktail bars', music:'live music venues',
  nightlife:'nightclubs', comedy:'stand up comedy clubs', sports:'sports bars',
  art:'art galleries', 'late-night':'late night restaurants', cafes:'coffee shops',
  markets:'local markets', tourism:'tourist attractions', nature:'nature trails',
};

function descriptor(country:CultureCountry){
  return country.aliases.find(a=>a!==country.label&&!/^(caribbean|desi)$/i.test(a))||country.label;
}
export function cultureQueryFor(base:string,country:CultureCountry|null):string{
  const key=base.trim().toLowerCase()||'discover';
  const topic=topics[key]??key;
  if(!country)return topic;
  const term=descriptor(country);
  if(key==='discover'||key==='trending')return term+' restaurants';
  if((' '+topic+' ').includes(' '+term.toLowerCase()+' '))return topic;
  return term+' '+topic;
}

// A single complementary lookup for sparse activity pages. The caller
// applies the same category and culture checks to both sets of candidates.
const alternatives:Record<string,string>={
  cocktails:'mixology speakeasy',music:'concert halls',nightlife:'bars and pubs',
  comedy:'improv comedy',sports:'sports centres',art:'museums','late-night':'24 hour restaurants',
  cafes:'cafes',markets:'street food markets',tourism:'historic landmarks',
  brunch:'breakfast restaurants',desserts:'ice cream and gelato',hiking:'nature reserves',
  parks:'public parks',skating:'ice rinks',skiing:'ski hills','escape-rooms':'escape games',
  'board-games':'tabletop gaming',bowling:'tenpin bowling',climbing:'bouldering gyms',
  pottery:'ceramics workshops',wellness:'thermal spa',breweries:'brewpubs',water:'paddleboard hire',
  tea:'tea rooms',pubs:'beer gardens',football:'football clubs',walks:'nature trails',
  theatre:'playhouses',hockey:'ice rinks',poutine:'poutinerie',patios:'outdoor dining patios',
  curling:'curling rink',farmers:'farm shops'
};
const french:Record<string,string>={
  food:'restaurants locaux',cocktails:'bars à cocktails',music:'salles de spectacle',
  nightlife:'boîtes de nuit',comedy:'spectacles humour',sports:'centres sportifs',
  art:'musées',cafes:'cafés',markets:'marchés publics',tourism:'attraits touristiques',
  brunch:'restaurants déjeuner',desserts:'pâtisseries',hiking:'sentiers de randonnée',
  parks:'parcs et jardins',skating:'patinoires',skiing:'stations de ski',
  'escape-rooms':"jeux d’évasion",'board-games':'jeux de société',bowling:'salons de quilles',
  climbing:'escalade intérieure',pottery:'ateliers de céramique',wellness:'bains nordiques',
  breweries:'microbrasseries',water:'location de canots',walks:'sentiers pédestres',
  theatre:'théâtres',hockey:'arénas de hockey',patios:'restaurants avec terrasse',farmers:'marchés fermiers'
};
export function alternateQuery(key:string,country:CultureCountry|null,region?:string){
  if(country&&key==='discover')return descriptor(country)+' cultural centre';
  if(country&&key==='food')return descriptor(country)+' takeaway';
  const topic=(/^(?:qc|qu[eé]bec)$/i.test(region||'')&&french[key])||alternatives[key];
  return topic?cultureQueryFor(topic,country):'';
}

export function cultureQueryForIntent(
  intent: DiscoveryIntent,
  search: string,
  country: CultureCountry | null,
): string {
  // A typed request wins over a saved cultural preference. Browsing can still
  // use the explicitly selected lens.
  if (search.trim()) return search.trim();
  return cultureQueryFor(intent, country);
}

const STORAGE_KEY = 'echoo_culture_lens_v1';

export async function readStoredCulture(): Promise<CultureCountry | null> {
  try {
    const raw = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) || '{}');
    const slug = String(raw?.active || raw?.current || raw?.selected?.[0] || '')
      .trim()
      .toLowerCase();
    return countryFor(slug);
  } catch {
    return null;
  }
}

export async function writeStoredCulture(country: CultureCountry | null) {
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 5,
        active: country?.slug ?? '',
        selected: country ? [country.slug] : [],
        current: country?.slug ?? '',
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    // Storage is best-effort; the lens still works in-memory for this session.
  }
}
