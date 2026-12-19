import { countryForProvider, inMarket } from './markets.ts';
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdmin>;

export type SupportedCity = {
  name: string;
  province: string;
  provinceName: string;
  timezone: string;
  lat: number;
  lng: number;
  coverageLevel?: "province" | "municipality";
  /** Alternative user-facing names that resolve to this municipality. */
  aliases?: string[];
};

export const ONTARIO_REGION: SupportedCity = {
  name: "Ontario",
  province: "ON",
  provinceName: "Ontario",
  timezone: "America/Toronto",
  lat: 44.0,
  lng: -79.5,
  coverageLevel: "province",
};

/**
 * Echoo's launch area is the 25 municipal search scopes in the Greater Toronto
 * Area: Toronto plus Durham, York, Peel, and Halton. Discovery also accepts
 * the curated Ontario registry below; GTA ingestion remains separately scoped.
 */
export const GTA_REGION: SupportedCity = {
  name: "Greater Toronto Area",
  province: "ON",
  provinceName: "Ontario",
  timezone: "America/Toronto",
  lat: 43.8561,
  lng: -79.337,
  coverageLevel: "province",
  aliases: ["GTA", "Greater Toronto", "Greater Toronto Area"],
};

const GTA_MUNICIPALITY_NAMES = new Set([
  "Toronto",
  "Ajax",
  "Brock",
  "Clarington",
  "Oshawa",
  "Pickering",
  "Scugog",
  "Uxbridge",
  "Whitby",
  "Aurora",
  "East Gwillimbury",
  "Georgina",
  "King",
  "Markham",
  "Newmarket",
  "Richmond Hill",
  "Vaughan",
  "Whitchurch-Stouffville",
  "Brampton",
  "Caledon",
  "Mississauga",
  "Burlington",
  "Halton Hills",
  "Milton",
  "Oakville",
]);

export const ONTARIO_BOUNDS = {
  minLat: 41.64,
  maxLat: 56.9,
  minLng: -95.2,
  maxLng: -74.25,
};

const LEGACY_CANADA_CITIES: SupportedCity[] = [
  {
    name: "Toronto",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.6532,
    lng: -79.3832,
    coverageLevel: "municipality",
    // These are Toronto districts, not separate municipalities. Keeping them
    // as aliases prevents their inventory from being split into empty silos.
    aliases: ["Downtown Toronto", "East York", "Etobicoke", "North York", "Scarborough", "York"],
  },
  {
    name: "Markham",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.8561,
    lng: -79.337,
    coverageLevel: "municipality",
  },
  {
    name: "Vaughan",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.8563,
    lng: -79.5085,
    coverageLevel: "municipality",
  },
  {
    name: "Richmond Hill",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.8828,
    lng: -79.4403,
    coverageLevel: "municipality",
  },
  {
    name: "Mississauga",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.589,
    lng: -79.6441,
    coverageLevel: "municipality",
  },
  {
    name: "Brampton",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.7315,
    lng: -79.7624,
    coverageLevel: "municipality",
  },
  {
    name: "Oakville",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.4675,
    lng: -79.6877,
    coverageLevel: "municipality",
  },
  {
    name: "Burlington",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.3255,
    lng: -79.799,
    coverageLevel: "municipality",
  },
  {
    name: "Hamilton",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.2557,
    lng: -79.8711,
    coverageLevel: "municipality",
  },
  // Greater Toronto Area: Toronto plus Durham, York, Peel, and Halton.
  // Keep this list in lock-step with ONTARIO_CITY_BUCKETS and the GTA
  // supported-region migration so a manual search, GPS normalization, event
  // refresh, and place import all use the same municipality names.
  {
    name: "Ajax",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.8509,
    lng: -79.0204,
    coverageLevel: "municipality",
  },
  {
    name: "Aurora",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 44.0065,
    lng: -79.4504,
    coverageLevel: "municipality",
  },
  {
    name: "Brock",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 44.3045,
    lng: -78.7276,
    coverageLevel: "municipality",
  },
  {
    name: "Caledon",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.8769,
    lng: -79.8654,
    coverageLevel: "municipality",
  },
  {
    name: "Clarington",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.9353,
    lng: -78.608,
    coverageLevel: "municipality",
  },
  {
    name: "East Gwillimbury",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 44.103,
    lng: -79.447,
    coverageLevel: "municipality",
  },
  {
    name: "Georgina",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 44.303,
    lng: -79.366,
    coverageLevel: "municipality",
  },
  {
    name: "Halton Hills",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.63,
    lng: -79.95,
    coverageLevel: "municipality",
  },
  {
    name: "King",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.997,
    lng: -79.63,
    coverageLevel: "municipality",
    aliases: ["King Township"],
  },
  {
    name: "Milton",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.5183,
    lng: -79.8774,
    coverageLevel: "municipality",
  },
  {
    name: "Newmarket",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 44.0592,
    lng: -79.4613,
    coverageLevel: "municipality",
  },
  {
    name: "Oshawa",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.8971,
    lng: -78.8658,
    coverageLevel: "municipality",
  },
  {
    name: "Pickering",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.8384,
    lng: -79.0868,
    coverageLevel: "municipality",
  },
  {
    name: "Scugog",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 44.1116,
    lng: -78.9445,
    coverageLevel: "municipality",
  },
  {
    name: "Uxbridge",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 44.1086,
    lng: -79.1224,
    coverageLevel: "municipality",
  },
  {
    name: "Whitby",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.8975,
    lng: -78.9429,
    coverageLevel: "municipality",
  },
  {
    name: "Whitchurch-Stouffville",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.9708,
    lng: -79.2444,
    coverageLevel: "municipality",
    aliases: ["Stouffville", "Whitchurch Stouffville"],
  },
  {
    name: "Vancouver",
    province: "BC",
    provinceName: "British Columbia",
    timezone: "America/Vancouver",
    lat: 49.2827,
    lng: -123.1207,
  },
  {
    name: "Montreal",
    province: "QC",
    provinceName: "Quebec",
    timezone: "America/Toronto",
    lat: 45.5017,
    lng: -73.5673,
  },
  {
    name: "Calgary",
    province: "AB",
    provinceName: "Alberta",
    timezone: "America/Edmonton",
    lat: 51.0447,
    lng: -114.0719,
  },
  {
    name: "Edmonton",
    province: "AB",
    provinceName: "Alberta",
    timezone: "America/Edmonton",
    lat: 53.5461,
    lng: -113.4938,
  },
  {
    name: "Ottawa",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 45.4215,
    lng: -75.6972,
    coverageLevel: "municipality",
  },
  {
    name: "Waterloo",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.4643,
    lng: -80.5204,
    coverageLevel: "municipality",
  },
  {
    name: "Kitchener",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.4516,
    lng: -80.4925,
    coverageLevel: "municipality",
  },
  {
    name: "London",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 42.9849,
    lng: -81.2453,
    coverageLevel: "municipality",
  },
  {
    name: "Niagara Falls",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.0896,
    lng: -79.0849,
    coverageLevel: "municipality",
  },
  {
    name: "Kingston",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 44.2312,
    lng: -76.486,
    coverageLevel: "municipality",
  },
  {
    name: "Guelph",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 43.5448,
    lng: -80.2482,
    coverageLevel: "municipality",
  },
  {
    name: "Barrie",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 44.3894,
    lng: -79.6903,
    coverageLevel: "municipality",
  },
  {
    name: "Windsor",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 42.3149,
    lng: -83.0364,
    coverageLevel: "municipality",
  },
  {
    name: "Thunder Bay",
    province: "ON",
    provinceName: "Ontario",
    timezone: "America/Toronto",
    lat: 48.3809,
    lng: -89.2477,
    coverageLevel: "municipality",
  },
  {
    name: "Winnipeg",
    province: "MB",
    provinceName: "Manitoba",
    timezone: "America/Winnipeg",
    lat: 49.8951,
    lng: -97.1384,
  },
  {
    name: "Quebec City",
    province: "QC",
    provinceName: "Quebec",
    timezone: "America/Toronto",
    lat: 46.8139,
    lng: -71.208,
  },
  {
    name: "Halifax",
    province: "NS",
    provinceName: "Nova Scotia",
    timezone: "America/Halifax",
    lat: 44.6488,
    lng: -63.5752,
  },
  {
    name: "Victoria",
    province: "BC",
    provinceName: "British Columbia",
    timezone: "America/Vancouver",
    lat: 48.4284,
    lng: -123.3656,
  },
];

/** GTA-only client and API registry. Do not use the legacy Canada list above
 * for consumer discovery; it remains temporarily exported for admin/event
 * code that is migrated separately. */
export const GTA_MUNICIPALITIES: SupportedCity[] = LEGACY_CANADA_CITIES
  .filter((city) => GTA_MUNICIPALITY_NAMES.has(city.name))
  .map((city) => ({ ...city, coverageLevel: "municipality" as const }));

// Existing ingestion consumers remain GTA-scoped; discovery normalizes Ontario.
export const SUPPORTED_CANADA_CITIES = GTA_MUNICIPALITIES;

export const ONTARIO_MUNICIPALITIES = LEGACY_CANADA_CITIES.filter((city) => city.province === 'ON');

export const GTA_BOUNDS = {
  // A fast, conservative preflight only. The database boundary resolver is
  // authoritative once municipal polygons are loaded.
  minLat: 43.24,
  maxLat: 44.37,
  minLng: -80.06,
  maxLng: -78.54,
};

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-admin-token, x-echoo-debug",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

export function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !serviceRoleKey) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured.",
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

export async function readLocationCache(
  supabase: SupabaseAdmin,
  cacheKey: string,
) {
  const { data, error } = await (supabase as any)
    .from("location_query_cache")
    .select("payload, expires_at")
    .eq("cache_key", cacheKey)
    .maybeSingle();

  if (error || !data) return null;
  if (new Date(data.expires_at).getTime() <= Date.now()) return null;
  return data.payload;
}

export async function writeLocationCache(
  supabase: SupabaseAdmin,
  cacheKey: string,
  payload: unknown,
  ttlSeconds = 120,
) {
  await (supabase as any).from("location_query_cache").upsert(
    {
      cache_key: cacheKey,
      payload,
      expires_at: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    },
    { onConflict: "cache_key" },
  );
}

export async function logLocationEvent(
  supabase: SupabaseAdmin,
  event: {
    functionName: string;
    eventType: string;
    status?: string;
    cacheHit?: boolean;
    durationMs?: number;
    countryCode?: string | null;
    adminArea1?: string | null;
    city?: string | null;
    reason?: string | null;
    request?: Record<string, unknown>;
    responseSummary?: Record<string, unknown>;
  },
) {
  await (supabase as any).from("location_request_logs").insert({
    function_name: event.functionName,
    event_type: event.eventType,
    status: event.status || "ok",
    cache_hit: event.cacheHit || false,
    duration_ms: event.durationMs,
    country_code: event.countryCode,
    admin_area_1: event.adminArea1,
    city: event.city,
    reason: event.reason,
    request: event.request || {},
    response_summary: event.responseSummary || {},
  });
}

export function isInsideCanadaBounds(lat: number, lng: number): boolean {
  return isInsideGtaBounds(lat, lng);
}

export function isInsideOntarioBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= ONTARIO_BOUNDS.minLat &&
    lat <= ONTARIO_BOUNDS.maxLat &&
    lng >= ONTARIO_BOUNDS.minLng &&
    lng <= ONTARIO_BOUNDS.maxLng
  );
}

export function isInsideGtaBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= GTA_BOUNDS.minLat &&
    lat <= GTA_BOUNDS.maxLat &&
    lng >= GTA_BOUNDS.minLng &&
    lng <= GTA_BOUNDS.maxLng
  );
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const earthRadiusMeters = 6371000;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function nearestSupportedCity(
  lat: number,
  lng: number,
): SupportedCity & { distanceMeters: number } {
  let best = GTA_MUNICIPALITIES[0] || GTA_REGION;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const city of GTA_MUNICIPALITIES) {
    const distance = haversineMeters(lat, lng, city.lat, city.lng);
    if (distance < bestDistance) {
      best = city;
      bestDistance = distance;
    }
  }

  return { ...best, distanceMeters: Math.round(bestDistance) };
}

export function normalizeCityName(input?: string | null): SupportedCity | null {
  if (!input) return null;
  const normalize = (value: string) => value.toLowerCase().replace(/[.]/g, '').replace(/[-\s]+/g, ' ').trim();
  const normalized = normalize(input);
  if (
    normalized === "gta" ||
    normalized === "greater toronto" ||
    normalized === "greater toronto area"
  ) {
    return GTA_REGION;
  }
  return (
    ONTARIO_MUNICIPALITIES.find(
      (city) =>
        normalize(city.name) === normalized ||
        city.aliases?.some((alias) => normalize(alias) === normalized),
    ) || null
  );
}

// A bounding rectangle is only a preflight: it includes Quebec and the US.
// Exact GTA polygons remain useful without a geocoding key. Elsewhere require
// a provider-confirmed Canadian/Ontario administrative address, never a centroid.
export async function resolveOntarioGps(supabase: SupabaseAdmin, lat: number, lng: number) {
  if (!isInsideOntarioBounds(lat, lng)) return null;
  if (isInsideGtaBounds(lat, lng)) {
    const { data, error } = await supabase.rpc('resolve_gta_municipality', { p_lat: lat, p_lng: lng });
    if (!error && data?.[0]?.municipality) {
      return { municipality: data[0].municipality as string, regionalMunicipality: data[0].regional_municipality as string | null };
    }
  }
  const key = Deno.env.get('GOOGLE_GEOCODING_API_KEY') || Deno.env.get('GOOGLE_MAPS_API_KEY');
  if (!key) throw new Error('GPS province verification is unavailable. Choose a listed city instead.');
  const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('GPS province verification failed. Choose a listed city instead.');
  const payload = await response.json();
  if (payload.status === 'ZERO_RESULTS') return null;
  if (payload.status !== 'OK') throw new Error('GPS province verification failed. Choose a listed city instead.');
  const components = payload.results?.[0]?.address_components || [];
  const component = (type: string) => components.find((item: any) => item.types?.includes(type));
  if (component('country')?.short_name !== 'CA' || component('administrative_area_level_1')?.short_name !== 'ON') return null;
  const name = component('administrative_area_level_3')?.long_name || component('locality')?.long_name;
  return { municipality: normalizeCityName(name)?.name || name || null, regionalMunicipality: null };
}

export function clampRadiusMeters(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 25000;
  return Math.max(1000, Math.min(Math.round(parsed), 100000));
}

export function clampLimit(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 50;
  return Math.max(1, Math.min(Math.round(parsed), 100));
}

// Discovery has wider coverage than the Ontario ingestion and planning registries.
// A market centre is a search hint only. Live results are checked against the
// provider's country and coordinates before any photo is signed.
export type Market = {
  name: string;
  country: 'CA' | 'GB' | 'US';
  region: string;
  lat: number;
  lng: number;
};

export function discoveryMarket(value: unknown) {
  const m = value as Market;
  if (!m || typeof m.name !== 'string' || typeof m.region !== 'string' ||
      !m.name.trim() || m.name.length > 100 || m.region.length > 80 ||
      !Number.isFinite(m.lat) || !Number.isFinite(m.lng)) return null;
  if (!inMarket(m.country, m.lat, m.lng)) return null;
  const ontario = m.country === 'CA' && ['Ontario', 'ON'].includes(m.region);
  return {
    name: m.name.trim(), lat: m.lat, lng: m.lng, country: m.country,
    provinceName: m.region, coverageLevel: 'municipality' as const,
    // The current owned search RPC only contains Ontario records.
    liveOnly: !ontario || !normalizeCityName(m.name),
  };
}

function marketFromAddress(result: any, lat: number, lng: number): Market | null {
  const component = (type: string) => result?.address_components?.find((c: any) => c.types?.includes(type));
  const country = countryForProvider(component('country')?.short_name);
  if (country !== 'CA' && country !== 'GB' && country !== 'US') return null;
  const region = component('administrative_area_level_1')?.long_name || '';
  const name = ['postal_town', 'locality', 'sublocality', 'neighborhood', 'administrative_area_level_3',
    'administrative_area_level_2'].map(type => component(type)?.long_name).find(Boolean) || region;
  const market: Market = { country, region, name, lat, lng };
  return discoveryMarket(market) ? market : null;
}

async function geocodeMarket(params: Record<string, string>) {
  const key = Deno.env.get('GOOGLE_GEOCODING_API_KEY') || Deno.env.get('GOOGLE_MAPS_API_KEY');
  const unavailable = 'Location search is unavailable. Choose a featured city or try again later.';
  if (!key) throw new Error(unavailable);
  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.search = new URLSearchParams({ ...params, language: 'en', key }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error();
    const payload = await response.json();
    if (payload.status === 'ZERO_RESULTS') return [];
    if (payload.status !== 'OK' || !Array.isArray(payload.results)) throw new Error();
    return payload.results;
  } catch {
    throw new Error(unavailable);
  }
}

export async function findMarkets(query: string, country: 'CA' | 'GB' | 'US') {
  const suffix = /(?:,|\s)\s*(PR|VI|GU|MP|AS|Puerto Rico|U\.?S\.? Virgin Islands|Guam|Northern Mariana Islands|American Samoa)$/i.exec(query);
  const territory = suffix?.[1].toUpperCase().replace(/\./g, '');
  const codes: Record<string, string> = { 'PUERTO RICO': 'PR', 'US VIRGIN ISLANDS': 'VI', GUAM: 'GU',
    'NORTHERN MARIANA ISLANDS': 'MP', 'AMERICAN SAMOA': 'AS' };
  const scope = country === 'US' && territory ? codes[territory] ?? territory : country;
  const results = await geocodeMarket({ address: query, components: 'country:' + scope });
  const choices: Market[] = [];
  for (const result of results) {
    const point = result.geometry?.location;
    const market = marketFromAddress(result, point?.lat, point?.lng);
    if (market?.country !== country || result.partial_match ||
        result.types?.some((t: string) => ['country','administrative_area_level_1','street_address','premise'].includes(t))) continue;
    const area = result.address_components?.find((c: any) =>
      c.types?.some((t: string) => ['postal_code','postal_code_prefix','neighborhood','sublocality','locality'].includes(t)))?.long_name;
    if (area && area !== market.name) market.name = area + ', ' + market.name;
    if (discoveryMarket(market) && !choices.some(c => c.name === market.name && c.region === market.region)) choices.push(market);
  }
  return choices.slice(0, 6);
}

export async function resolveDiscoveryGps(db: SupabaseAdmin, lat: number, lng: number): Promise<Market | null> {
  if (isInsideGtaBounds(lat, lng)) {
    const { data, error } = await db.rpc('resolve_gta_municipality', { p_lat: lat, p_lng: lng });
    if (!error && data?.[0]?.municipality) {
      return { name: data[0].municipality, country: 'CA', region: 'Ontario', lat, lng };
    }
  }
  const results = await geocodeMarket({ latlng: lat + ',' + lng });
  return marketFromAddress(results[0], lat, lng);
}
