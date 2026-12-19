import { nearbyUS, usVenue } from '../_shared/us-venues.ts';
import { countryForProvider, countryName, inMarket } from '../_shared/markets.ts';
import { openPlaceFilter } from '../_shared/open-place-filter.ts';
import { openPlace, measure, forecast } from '../_shared/discovery-daily.ts';
import { providerFailure, type ProviderFailure } from "../_shared/provider-status.ts";
import { specificSearchTerm, discoveryUnderstanding } from "../_shared/planning-intent.ts";
import {
  CORS_HEADERS,
  clampRadiusMeters,
  getSupabaseAdmin,
  resolveDiscoveryGps,
  discoveryMarket,
  jsonResponse,
  normalizeCityName,
  readLocationCache,
  sha256Hex,
  writeLocationCache,
} from "../_shared/location.ts";
import {
  cleanDiscoveryText,
  clampDiscoveryLimit,
  decodeDiscoveryCursor,
  discoveryTermPattern,
  encodeDiscoveryCursor,
  matchedFeatureSlugs,
  optionalDiscoveryNumber,
  resolveDiscoveryIntent,
  type DiscoveryFeature,
  type DiscoveryIntent,
} from "../_shared/hybrid-discovery.ts";

function directoryKey() {
  if (Deno.env.get('GOOGLE_PLACES_DIRECTORY_ENABLED') !== 'true') return undefined;
  return Deno.env.get('GOOGLE_PLACES_API_KEY') || Deno.env.get('GOOGLE_MAPS_API_KEY');
}

type ExplorePayload = {
  libraryIds?: unknown;
  market?: unknown;
  mapArea?: unknown;
  version?: unknown;
  intent?: unknown;
  cultureSlug?: unknown;
  query?: unknown;
  city?: unknown;
  lat?: unknown;
  lng?: unknown;
  radiusMeters?: unknown;
  category?: unknown;
  featureSlugs?: unknown;
  preferenceFeatureSlugs?: unknown;
  limit?: unknown;
  cursor?: unknown;
  livePageToken?: unknown;
  includeLiveFallback?: unknown;
  activity?: string;
  expandNearby?: boolean;
  requireImages?: unknown;
  photoCards?: unknown;
};

type OwnedResult = Record<string, any>;
type LiveSearchResponse = {
  results: Array<Record<string, any>>;
  nextPageToken: string | null;
  failure?: ProviderFailure;
};

function stringArray(value: unknown, max = 8) {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .map((item) => cleanDiscoveryText(item, 48).toLowerCase())
        .filter(Boolean),
    ),
  ].slice(0, max);
}

function asBoolean(value: unknown, fallback: boolean) {
  if (value === undefined || value === null || value === "") return fallback;
  return value === true || value === "true" || value === 1 || value === "1";
}

// Native lenses use ISO codes. Only map a country to its specific catalogue
// culture, never to a broader language or region.
const catalogueSlugs: Record<string, string> = {
  am:'armenian', br:'brazilian', cn:'chinese', et:'ethiopian', ph:'filipino',
  gr:'greek', ht:'haitian', ir:'iranian', it:'italian', jm:'jamaican',
  jp:'japanese', kr:'korean', lb:'lebanese', mx:'mexican', ng:'nigerian',
  pk:'pakistani', pl:'polish', so:'somali', tr:'turkish', ua:'ukrainian', vn:'vietnamese'
};

function ownedCard(item: OwnedResult) {
  const coverUrl = cleanDiscoveryText(item.cover_url, 500);
  return {
    id: item.id,
    canonicalId: item.entity_id || null,
    source: "echoo",
    country: item.country_code === 'GB' || item.country_code === 'US' ? item.country_code : 'CA',
    region: item.admin_area_1,
    type: item.entity_type === "event" ? "event" : "place",
    title: item.title,
    category: item.category || item.entity_type,
    description: item.description || "",
    city: item.city || "",
    address: item.metadata?.address || null,
    latitude: optionalDiscoveryNumber(item.latitude),
    longitude: optionalDiscoveryNumber(item.longitude),
    distanceMeters: optionalDiscoveryNumber(item.distance_meters),
    startsAt: item.starts_at || null,
    endsAt: item.ends_at,
    website: item.website_url || item.metadata?.website,
    phone: item.phone || item.metadata?.phone,
    bookingUrl: item.metadata?.booking_url || item.metadata?.ticket_url,
    minPrice: optionalDiscoveryNumber(item.metadata?.min_price),
    maxPrice: optionalDiscoveryNumber(item.metadata?.max_price),
    image: /^https:\/\//i.test(coverUrl)
      ? {
          url: coverUrl,
          storagePath: coverUrl,
          alt: item.cover_alt_text || item.title,
          source: item.cover_source || "echoo_approved",
        }
      : null,
    features: item.feature_slugs || [],
    community: {
      ratingAverage:
        item.rating_average === null
          ? null
          : optionalDiscoveryNumber(item.rating_average),
      ratingCount: Number(item.rating_count || 0),
      verifiedVisitCount: Number(item.verified_visit_count || 0),
      saveCount: Number(item.save_count || 0),
      hotScore: optionalDiscoveryNumber(item.hot_score) || 0,
      isHot: Number(item.hot_score || 0) > 0,
    },
    placement: item.is_registered
      ? {
          // Never present paid placement as an organic community endorsement.
          label:
            item.placement_tier === "top_pick"
              ? "Top Pick"
              : "Registered business",
          tier: item.placement_tier || "registered",
          sponsored: true,
        }
      : null,
    rankScore: optionalDiscoveryNumber(item.rank_score) || 0,
  };
}

function base64Url(value: string) {
  return btoa(value)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

async function sign(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function signedPhotoUrl(req: Request, photoName: unknown) {
  const name = cleanDiscoveryText(photoName, 500);
  const secret = cleanDiscoveryText(
    Deno.env.get("PLACE_MEDIA_SIGNING_SECRET"),
    500,
  );
  if (!secret || !/^places\/[^/]+\/photos\/[^/]+$/.test(name)) return null;
  const token = base64Url(
    JSON.stringify({ photoName: name, expiresAt: Date.now() + 10 * 60_000 }),
  );
  const signature = await sign(token, secret);
  const publicUrl = Deno.env.get("SUPABASE_URL");
  if (!publicUrl || !/^https:\/\//i.test(publicUrl)) return null;
  const url = new URL(publicUrl);
  return `${url.origin}/functions/v1/place-photo?token=${encodeURIComponent(token)}&signature=${signature}`;
}

async function providerFetch(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function normalizedName(value: unknown) {
  return cleanDiscoveryText(value, 200)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function namesMatch(a: unknown, b: unknown) {
  const left = normalizedName(a);
  const right = normalizedName(b);
  if (!left || !right) return false;
  if (left === right || left.includes(right) || right.includes(left))
    return true;
  const leftWords = new Set(left.split(" ").filter((word) => word.length > 2));
  const rightWords = new Set(
    right.split(" ").filter((word) => word.length > 2),
  );
  const shared = [...leftWords].filter((word) => rightWords.has(word));
  return shared.length >= 2;
}

function discoveryResultKey(item: Record<string, any>) {
  const title = normalizedName(item.title);
  return title
    ? `${cleanDiscoveryText(item.type, 30)}:${title}:${normalizedName(item.address) || item.id}`
    : cleanDiscoveryText(item.id, 220);
}

function normalizedLiveQuery(query: string, category: string | null) {
  const normalized = cleanDiscoveryText(
    query || category || "things to do",
    120,
  ).replace(
    discoveryTermPattern("restaurants?|resturants?|restaraunts?", true),
    "restaurant",
  );
  return normalized || "things to do";
}

// Echoo's owned search index is intentionally exact and fast. Convert common
// broad intents to the catalogue's canonical category word instead of asking
// it to match an entire sentence such as "food dinner date night".
function ownedInventoryQuery(query: string) {
  return specificSearchTerm(normalizedLiveQuery(query, null));
}

function metersBetween(
  originLat?: number,
  originLng?: number,
  destinationLat?: number,
  destinationLng?: number,
) {
  if (
    ![originLat, originLng, destinationLat, destinationLng].every(
      Number.isFinite,
    )
  )
    return undefined;
  const radians = Math.PI / 180;
  const latDelta = (Number(destinationLat) - Number(originLat)) * radians;
  const lngDelta = (Number(destinationLng) - Number(originLng)) * radians;
  const a =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(Number(originLat) * radians) *
      Math.cos(Number(destinationLat) * radians) *
      Math.sin(lngDelta / 2) ** 2;
  return Math.round(6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function photoForOwnedCard(input: {
  req: Request;
  supabase: ReturnType<typeof getSupabaseAdmin>;
  card: Record<string, any>;
  googlePlaceId?: string;
}) {
  const apiKey =
    directoryKey();
  if (!apiKey || !Deno.env.get("PLACE_MEDIA_SIGNING_SECRET")) return null;
  let googlePlaceId = cleanDiscoveryText(input.googlePlaceId, 180);
  let photoName = "";
  let authors = [];

  try {
    if (googlePlaceId) {
      const response = await providerFetch(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(googlePlaceId)}`,
        {
          headers: {
            "X-Goog-Api-Key": apiKey,
            "X-Goog-FieldMask": "photos",
          },
        },
        1_500,
      );
      if (response.ok) {
        const place = await response.json();
        authors = place?.photos?.[0]?.authorAttributions || [];
        photoName = cleanDiscoveryText(place?.photos?.[0]?.name, 500);
      }
    } else {
      const response = await providerFetch(
        "https://places.googleapis.com/v1/places:searchText",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            "X-Goog-FieldMask":
              "places.id,places.displayName,places.location,places.photos",
          },
          body: JSON.stringify({
            textQuery: `${cleanDiscoveryText(input.card.title, 160)} ${cleanDiscoveryText(input.card.city, 80)} ${countryName(String(input.card.country))}`,
            pageSize: 1,
            languageCode: "en",
            regionCode: input.card.country || "CA",
            ...(Number.isFinite(input.card.latitude) &&
            Number.isFinite(input.card.longitude)
              ? {
                  locationBias: {
                    circle: {
                      center: {
                        latitude: input.card.latitude,
                        longitude: input.card.longitude,
                      },
                      radius: 250,
                    },
                  },
                }
              : {}),
          }),
        },
        1_500,
      );
      if (!response.ok) return null;
      const candidate = (await response.json())?.places?.[0];
      const distance = metersBetween(
        input.card.latitude,
        input.card.longitude,
        optionalDiscoveryNumber(candidate?.location?.latitude),
        optionalDiscoveryNumber(candidate?.location?.longitude),
      );
      if (
        !candidate?.id ||
        !namesMatch(input.card.title, candidate.displayName?.text) ||
        (distance === undefined || distance > 250)
      ) {
        return null;
      }
      googlePlaceId = cleanDiscoveryText(candidate.id, 180);
      authors = candidate.photos?.[0]?.authorAttributions || [];
      photoName = cleanDiscoveryText(candidate.photos?.[0]?.name, 500);
      if (googlePlaceId && input.card.canonicalId) {
        // Google permits storing a Place ID. Photo metadata and images stay
        // live and are only delivered through Echoo's short-lived proxy.
        await input.supabase
          .from("canonical_places")
          .update({
            google_place_id: googlePlaceId,
            google_place_matched_at: new Date().toISOString(),
          })
          .eq("id", input.card.canonicalId);
      }
    }
    const imageUrl = await signedPhotoUrl(input.req, photoName);
    return imageUrl
      ? {
          url: imageUrl,
          alt: cleanDiscoveryText(input.card.title, 160),
          authors,
          source: "google_places",
        }
      : null;
  } catch (error) {
    console.warn(
      "Explore owned photo lookup skipped",
      cleanDiscoveryText((error as Error)?.message, 160),
    );
    return null;
  }
}

async function hydrateOwnedCardPhotos(
  req: Request,
  supabase: ReturnType<typeof getSupabaseAdmin>,
  cards: Record<string, any>[],
  allowMatching = true,
) {
  const needsPhoto = cards
    .filter((card) => !card.image && card.canonicalId);
  if (!needsPhoto.length) return cards;
  const canonicalIds = needsPhoto.map((card) => card.canonicalId);
  const [{ data: canonicalPlaces }, { data: approvedPhotos }] =
    await Promise.all([
      supabase
        .from("canonical_places")
        .select("id,google_place_id")
        .in("id", canonicalIds),
      supabase
        .from("place_photos")
        .select("place_id,image_url,alt_text,sort_order")
        .in("place_id", canonicalIds)
        .eq("approval_status", "approved")
        .order("sort_order", { ascending: true }),
    ]);
  const approvedByPlace = new Map<string, any>();
  for (const photo of approvedPhotos || []) {
    if (
      !approvedByPlace.has(photo.place_id) &&
      /^https?:\/\//i.test(photo.image_url || "")
    ) {
      approvedByPlace.set(photo.place_id, photo);
    }
  }
  for (const card of needsPhoto) {
    const approved = approvedByPlace.get(card.canonicalId);
    if (approved) {
      card.image = {
        url: approved.image_url,
        alt: cleanDiscoveryText(approved.alt_text, 160) || card.title,
        source: "echoo_approved",
      };
    }
  }
  const googleIds = new Map(
    (canonicalPlaces || []).map((place: any) => [
      place.id,
      place.google_place_id,
    ]),
  );
  await Promise.all(
    needsPhoto
      .filter((card) => !card.image && (allowMatching || googleIds.has(card.canonicalId) && googleIds.get(card.canonicalId)))
      .slice(0, 8)
      .map(async (card) => {
        const image = await photoForOwnedCard({
          req,
          supabase,
          card,
          googlePlaceId: googleIds.get(card.canonicalId),
        });
        if (image) card.image = image;
      }),
  );
  return cards;
}

async function renewCardPhotos(
  req: Request,
  supabase: ReturnType<typeof getSupabaseAdmin>,
  value: unknown,
) {
  const requested: Record<string, any>[] = (Array.isArray(value) ? value : [])
    .slice(0, 16)
    .map((item: any) => ({
      key: cleanDiscoveryText(item?.key, 220),
      canonicalId: /^[0-9a-f-]{36}$/i.test(
        cleanDiscoveryText(item?.canonicalId, 40),
      )
        ? cleanDiscoveryText(item.canonicalId, 40)
        : null,
      googlePlaceId: cleanDiscoveryText(item?.googlePlaceId, 180),
      title: cleanDiscoveryText(item?.title, 160),
      city: cleanDiscoveryText(item?.city, 80),
      latitude: optionalDiscoveryNumber(item?.latitude),
      longitude: optionalDiscoveryNumber(item?.longitude),
      image: null,
    }))
    .filter(
      (item) =>
        item.key && item.title && (item.canonicalId || item.googlePlaceId),
    );
  if (!requested.length) return [];

  // A renewal may use an existing association, never create a permanent
  // association from client-supplied names or coordinates.
  await hydrateOwnedCardPhotos(req, supabase, requested, false);
  await Promise.all(
    requested
      .filter((card) => !card.image && /^[a-zA-Z0-9_-]+$/.test(card.googlePlaceId))
      .map(async (card) => {
        card.image = await photoForOwnedCard({
          req,
          supabase,
          card,
          googlePlaceId: card.googlePlaceId,
        });
      }),
  );
  return requested
    .filter((card) => card.image)
    .map((card) => ({ key: card.key, image: card.image }));
}

function liveType(query: string, category: string | null) {
  const normalized = `${query} ${category || ""}`.toLowerCase();
  if (
    discoveryTermPattern("restaurants?|resturants?|restaraunts?").test(
      normalized,
    )
  )
    return "restaurant";
  if (discoveryTermPattern("cafes?|coffee").test(normalized)) return "cafe";
  if (discoveryTermPattern("bars?|pubs?").test(normalized)) return "bar";
  if (discoveryTermPattern("parks?|trails?").test(normalized)) return "park";
  if (discoveryTermPattern("libraries?").test(normalized)) return "library";
  if (discoveryTermPattern("galler(?:y|ies)").test(normalized)) return "art_gallery";
  if (discoveryTermPattern("museums?").test(normalized)) return "museum";
  return null;
}

type SearchArea = { south: number; west: number; north: number; east: number };

function parseMapArea(value: unknown, country: string): SearchArea | null {
  if (!value || typeof value !== 'object') return null;
  const { south, west, north, east } = value as SearchArea;
  if (![south, west, north, east].every(Number.isFinite) ||
      north <= south || east <= west || north - south > 0.7 || east - west > 1.2) return null;
  const lat = (south + north) / 2, lng = (west + east) / 2;
  // Coarse preflight only. Check the provider's country for each live result.
  return inMarket(country, lat, lng) ? { south, west, north, east } : null;
}

function inArea(area: SearchArea, lat: unknown, lng: unknown) {
  return typeof lat === 'number' && typeof lng === 'number' &&
    lat >= area.south && lat <= area.north && lng >= area.west && lng <= area.east;
}

async function googleCard(place: any, country: string, input: {req: Request; city: string; lat?: number; lng?: number}) {
      const latitude = optionalDiscoveryNumber(place.location?.latitude);
      const longitude = optionalDiscoveryNumber(place.location?.longitude);
      // Sign only a small gallery from photos returned by the original search.
      // The app downloads additional images only inside the place viewer.
      const photos = Array.isArray(place.photos) ? place.photos.slice(0, 4) : [];
      const gallery = (await Promise.all(photos.map(async (photo: any) => {
        const url = await signedPhotoUrl(input.req, photo?.name);
        if (!url) return null;
        const authors = Array.isArray(photo.authorAttributions)
          ? photo.authorAttributions.map((a: any) => ({
              displayName: cleanDiscoveryText(a?.displayName, 160),
              uri: cleanDiscoveryText(a?.uri, 500),
            })).filter((a: { displayName: string }) => Boolean(a.displayName))
          : [];
        return { url, alt: cleanDiscoveryText(place.displayName?.text, 160), source: 'google_places', authors };
      }))).filter(Boolean);
      const ratingAverage = optionalDiscoveryNumber(place.rating);
      const ratingCount = Math.max(0, Number(place.userRatingCount || 0));
      // This is an observed popularity signal, not a claim about live capacity:
      // rating quality and enough independent reviews make a place a strong
      // candidate for Discover's “well loved” treatment.
      const ratingQuality =
        ratingAverage === undefined
          ? 0
          : Math.max(0, Math.min(1, (ratingAverage - 3.8) / 1.2));
      const reviewVolume = Math.max(
        0,
        Math.min(1, Math.log10(ratingCount + 1) / 4),
      );
      const hotScore = Number(
        (ratingQuality * 0.62 + reviewVolume * 0.38).toFixed(3),
      );
      return {
        id: `google:${cleanDiscoveryText(place.id, 160)}`,
        source: "google_places",
        providerRating: ratingAverage,
        priceLevel: place.priceLevel,
        activitySummary: place.editorialSummary?.text,
        website: place.websiteUri,
        phone: place.internationalPhoneNumber,
        minPrice: optionalDiscoveryNumber(place.priceRange?.startPrice?.units),
        maxPrice: optionalDiscoveryNumber(place.priceRange?.endPrice?.units),
        openNow: place.currentOpeningHours?.openNow,
        closesAt: place.currentOpeningHours?.nextCloseTime,
        utcOffset: place.utcOffsetMinutes,
        checkedAt: Date.now(),
        country,
        region: place.addressComponents?.find((item: any) => item.types?.includes('administrative_area_level_1'))?.longText,
        type: "place",
        title: cleanDiscoveryText(place.displayName?.text, 160) || "Place",
        category:
          cleanDiscoveryText(place.types?.[0], 80).replace(/_/g, " ") ||
          "place",
        description: cleanDiscoveryText(place.formattedAddress, 300),
        address: cleanDiscoveryText(place.formattedAddress, 300),
        city: place.addressComponents?.find((item: any) => item.types?.includes('locality') || item.types?.includes('postal_town'))?.longText || input.city,
        latitude,
        longitude,
        distanceMeters: metersBetween(
          input.lat,
          input.lng,
          latitude,
          longitude,
        ),
        image: gallery[0] ?? null,
        gallery: gallery.slice(1),
        providerRatingCount: ratingCount,
        weekdayHours: place.currentOpeningHours?.weekdayDescriptions,
        features: [...(place.types || []).map((type: string) => type.replaceAll("_", " ")),
          ...(place.outdoorSeating ? ['outdoor seating'] : []),
          ...(place.servesBrunch ? ['brunch'] : []), ...(place.liveMusic ? ['live music'] : [])],
        community:
          ratingAverage === undefined
            ? null
            : {
                ratingAverage,
                ratingCount,
                hotScore,
                isHot: ratingAverage >= 4.5 && ratingCount >= 100,
              },
        actionUrl: cleanDiscoveryText(place.googleMapsUri, 500) || null,
        attribution: { provider: "Google Maps", requiredLabel: "Google Maps" },
        isNewToEchoo: true,
      };
}

const placeFields = 'id,businessStatus,displayName,formattedAddress,addressComponents,location,types,googleMapsUri,photos,rating,userRatingCount,priceLevel,currentOpeningHours,utcOffsetMinutes';

async function libraryCards(req: Request, db: ReturnType<typeof getSupabaseAdmin>, ids: unknown) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 6 ||
    !ids.every(id => typeof id === 'string' && /^(google:[a-zA-Z0-9_-]{1,160}|[a-f0-9-]{36})$/.test(id))) {
    return jsonResponse({error: 'Invalid place selection'}, 422);
  }
  const { mobileUser } = await import('../_shared/mobile-access.ts');
  const user = await mobileUser(req);
  if (!user) return jsonResponse({error:'Sign in required'},401);
  const { data, error } = await db.from('member_place_reactions').select('place_id').eq('user_id',user.id).in('place_id',ids);
  if (error) throw error;
  const owned = new Set(data.map(row => row.place_id));
  const key = directoryKey();
  const cards = await Promise.all([...new Set<string>(ids)].filter(id => owned.has(id)).map(async id => {
    if (id.startsWith('google:')) {
      if (!key) return null;
      try {
        const response = await providerFetch('https://places.googleapis.com/v1/places/' + id.slice(7),
          { headers: { 'X-Goog-Api-Key':key, 'X-Goog-FieldMask':placeFields } }, 4500);
        if (!response.ok) return null;
        const place = await response.json();
        const country = countryForProvider(place.addressComponents?.find((c:any) => c.types?.includes('country'))?.shortText);
        if (place.businessStatus?.startsWith('CLOSED') || !country || !['CA','GB','US'].includes(country) || 'google:' + place.id !== id) return null;
        return presentV2Card(await googleCard(place,country,{req,city:''}));
      } catch { return null; }
    }
    const us = await usVenue(db, id);
    if (us) return openPlace(us);
    const result = await db.from('location_entities').select('id,entity_id,entity_type,title,category,description,city,latitude,longitude,starts_at,country_code')
      .eq('status','published').in('country_code',['CA','GB','US']).or('id.eq.'+id+',entity_id.eq.'+id).limit(1).maybeSingle();
    if (!result.data) {
      const {data}=await db.from('discovery_open_places').select('*').eq('id',id)
        .gte('refreshed',new Date(Date.now()-35*86400000).toISOString()).maybeSingle();
      return data ? openPlace(data) : null;
    }
    const card = ownedCard(result.data);
    const [hydrated] = await hydrateOwnedCardPhotos(req,db,[card],false);
    return {...hydrated,country:result.data.country_code};
  }));
  return jsonResponse({cards:cards.filter(Boolean)});
}

async function googleLiveSearch(input: {
  req: Request;
  query: string;
  category: string | null;
  city: string;
  area?: Record<string, any>;
  activity?: string;
  expandNearby?: boolean;
  mapArea?: SearchArea;
  lat?: number;
  lng?: number;
  limit: number;
  pageToken?: string;
}): Promise<LiveSearchResponse> {
  const key =
    directoryKey();
  if (!key) return { results: [], nextPageToken: null, failure: "not_configured" };
  if (!input.query) return { results: [], nextPageToken: null };
  const country = input.area?.country || 'CA';
  const region = input.area?.provinceName ?? (country === 'CA' ? 'Ontario' : '');
  const box = input.mapArea;
  const centerLat = box ? (box.south + box.north) / 2 : input.lat ?? input.area?.lat;
  const centerLng = box ? (box.west + box.east) / 2 : input.lng ?? input.area?.lng;
  const location = [input.city, region, countryName(country)].filter(Boolean).join(', ');
  const body: Record<string, unknown> = {
    textQuery: (box || input.expandNearby) ? normalizedLiveQuery(input.query, input.category)
      : `${normalizedLiveQuery(input.query, input.category)} in ${location}`,
    pageSize: Math.min(Math.max(input.limit, 1), 20),
    languageCode: "en",
    regionCode: country,
  };
  if (input.pageToken) body.pageToken = input.pageToken;
  const includedType = liveType(input.query, input.category);
  // A multi-word request can span types (e.g. a jazz pub or a trail
  // outside a park). Keep strict filtering for an explicit single type.
  if (includedType && (box || /^(?:restaurants?|cafes?|bars?|parks?|libraries|library|art galleries|museums?)$/i.test(input.query.trim()))) {
    body.includedType = includedType;
    body.strictTypeFiltering = true;
  }
  if (box && includedType) {
    body.locationRestriction = { rectangle: {
      low: { latitude: box.south, longitude: box.west },
      high: { latitude: box.north, longitude: box.east },
    } };
  } else if (Number.isFinite(centerLat) && Number.isFinite(centerLng)) {
    body.locationBias = {
      circle: {
        center: { latitude: centerLat, longitude: centerLng },
        // Category searches should feel useful beyond a tiny immediate block;
        // distance ranking still keeps closest options at the top.
        radius: box ? Math.min(50000, Math.max(100, metersBetween(centerLat, centerLng, box.north, box.east) ?? 100)) : input.expandNearby ? 50000 : 35000,
      },
    };
    // The selected quick filter controls provider relevance; GPS is a bias
    // and is blended with relevance below rather than becoming a hard sort.
    body.rankPreference = "RELEVANCE";
  }
  let response: Response;
  try {
    response = await providerFetch(
      "https://places.googleapis.com/v1/places:searchText",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask":
            'nextPageToken,' + (placeFields + (input.activity || !input.mapArea ? ',priceRange,websiteUri,internationalPhoneNumber,editorialSummary,outdoorSeating,servesBrunch,liveMusic' : '')).split(',').map(f => 'places.' + f).join(','),
        },
        body: JSON.stringify(body),
      },
      3_500,
    );
  } catch (error) {
    console.warn(
      "Explore Google fallback timed out:",
      cleanDiscoveryText((error as Error)?.message, 160),
    );
    return { results: [], nextPageToken: null, failure: "timeout" };
  }
  if (!response.ok) {
    const failure = await providerFailure(response);
    console.warn("Explore Google fallback failed", { status: response.status, failure });
    return { results: [], nextPageToken: null, failure };
  }
  const data = await response.json();
  const results = await Promise.all(
    (data.places || []).filter((place: any) => {
      const component = (type: string) => place.addressComponents?.find((item: any) => item.types?.includes(type));
      if (place.businessStatus?.startsWith('CLOSED') || !place.id || countryForProvider(component('country')?.shortText) !== country) return false;
      if (box) return inArea(box, place.location?.latitude, place.location?.longitude);
      const distance = metersBetween(centerLat, centerLng, place.location?.latitude, place.location?.longitude);
      return centerLat === undefined || (distance !== undefined && distance <= 50000);
    }).map(async (place: any) => {
      return googleCard(place, country, {...input, lat:centerLat, lng:centerLng});
    }),
  );
  results.sort(
    (a: any, b: any) =>
      (a.distanceMeters ?? Number.MAX_SAFE_INTEGER) -
      (b.distanceMeters ?? Number.MAX_SAFE_INTEGER),
  );
  return {
    results,
    nextPageToken: cleanDiscoveryText(data.nextPageToken, 2048) || null,
  };
}

function discoveryTerms(value: unknown) {
  return cleanDiscoveryText(value, 160)
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length > 2)
    .filter(
      (term) =>
        !new Set([
          "popular",
          "places",
          "things",
          "nearby",
          "local",
          "today",
        ]).has(term),
    );
}

function profileAffinity(item: Record<string, any>, preferenceSlugs: string[]) {
  if (!preferenceSlugs.length) return 0;
  const features = Array.isArray(item.features)
    ? item.features.map((feature: unknown) =>
        cleanDiscoveryText(feature, 80).toLowerCase(),
      )
    : [];
  const haystack = [item.title, item.category, item.description, ...features]
    .map((value) =>
      cleanDiscoveryText(value, 300).toLowerCase().replace(/[_-]+/g, " "),
    )
    .join(" ");
  const matches = preferenceSlugs.filter((slug) => {
    const phrase = slug.replace(/_/g, " ");
    return features.includes(slug) || haystack.includes(phrase);
  }).length;
  return Math.min(matches / Math.min(preferenceSlugs.length, 3), 1);
}

function mergedDiscoveryScore(input: {
  item: Record<string, any>;
  query: string;
  preferenceSlugs: string[];
  hasCoordinates: boolean;
}) {
  const { item, preferenceSlugs, hasCoordinates } = input;
  const haystack = [
    item.title,
    item.category,
    item.description,
    ...(item.features || []),
  ]
    .map((value) =>
      cleanDiscoveryText(value, 300).toLowerCase().replace(/[_-]+/g, " "),
    )
    .join(" ");
  const queryTerms = [...new Set(discoveryTerms(input.query))];
  const queryMatches = queryTerms.filter((term) =>
    haystack.includes(term),
  ).length;
  // Google has already ranked its response against the selected text query.
  // Echoo inventory carries an explicit relevance score from the same query.
  const sourceRelevance =
    item.source === "echoo"
      ? Math.max(0, Math.min(Number(item.rankScore || 0) / 1.15, 1))
      : Math.min(0.9, 0.62 + queryMatches * 0.12);
  const distance = Number(item.distanceMeters);
  const distanceAffinity =
    hasCoordinates && Number.isFinite(distance)
      ? Math.max(0, 1 - distance / 75_000)
      : 0.5;
  const quality = Math.max(
    0,
    Math.min(
      1,
      (Number(item.community?.ratingAverage || 0) / 5) * 0.6 +
        Math.min(
          Math.log10(Number(item.community?.ratingCount || 0) + 1) / 4,
          1,
        ) *
          0.4,
    ),
  );
  // Intent remains dominant. GPS is substantial but not so strict that an
  // excellent next-municipality option disappears from a GTA experience.
  return (
    sourceRelevance * 0.52 +
    distanceAffinity * (hasCoordinates ? 0.27 : 0.08) +
    profileAffinity(item, preferenceSlugs) * 0.13 +
    quality * 0.08
  );
}

function rankMergedResults(
  results: Record<string, any>[],
  query: string,
  preferenceSlugs: string[],
  hasCoordinates: boolean,
) {
  return results
    .map((item) => ({
      ...item,
      discoveryScore: mergedDiscoveryScore({
        item,
        query,
        preferenceSlugs,
        hasCoordinates,
      }),
    }))
    .sort(
      (
        a: Record<string, any> & { discoveryScore: number },
        b: Record<string, any> & { discoveryScore: number },
      ) => {
        const scoreDelta = Number(b.discoveryScore) - Number(a.discoveryScore);
        if (Math.abs(scoreDelta) > 0.0001) return scoreDelta;
        return (
          (a.distanceMeters ?? Number.MAX_SAFE_INTEGER) -
          (b.distanceMeters ?? Number.MAX_SAFE_INTEGER)
        );
      },
    );
}

function uniqueDiscoveryResults(results: Record<string, any>[]) {
  const seen = new Set<string>();
  return results.filter((item) => {
    const key = discoveryResultKey(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function cardIdentityKey(item: Record<string, any>) {
  return `${cleanDiscoveryText(item.source, 40)}:${cleanDiscoveryText(item.id, 220)}`;
}

function presentV2Card(item: Record<string, any>) {
  const { discoveryScore: _discoveryScore, ...card } = item;
  if (card.source !== "google_places") return card;
  const { community: _providerCommunity, ...liveCard } = card;
  return liveCard;
}

function rankNearbyLane(
  results: Record<string, any>[],
  query: string,
  preferenceSlugs: string[],
  hasCoordinates: boolean,
) {
  return rankMergedResults(
    uniqueDiscoveryResults(results),
    query,
    preferenceSlugs,
    hasCoordinates,
  ).sort((left: Record<string, any>, right: Record<string, any>) => {
    const score = (item: Record<string, any>) => {
      const distance = Number(item.distanceMeters);
      const distanceAffinity =
        hasCoordinates && Number.isFinite(distance)
          ? Math.max(0, 1 - distance / 35_000)
          : 0;
      return hasCoordinates
        ? distanceAffinity * 0.74 +
            Number(item.discoveryScore || 0) * 0.18 +
            (item.image ? 0.08 : 0)
        : Number(item.discoveryScore || 0) * 0.9 + (item.image ? 0.1 : 0);
    };
    return score(right) - score(left);
  });
}

function rankRecommendedLane(
  results: Record<string, any>[],
  query: string,
  preferenceSlugs: string[],
  hasCoordinates: boolean,
) {
  return rankMergedResults(
    uniqueDiscoveryResults(results),
    query,
    preferenceSlugs,
    hasCoordinates,
  ).sort(
    (left: Record<string, any>, right: Record<string, any>) =>
      Number(right.discoveryScore || 0) +
      (right.image ? 0.07 : 0) -
      (Number(left.discoveryScore || 0) + (left.image ? 0.07 : 0)),
  );
}

function v2Lane(
  items: Record<string, any>[],
  nextCursor: string | null = null,
) {
  return {
    items,
    pagination: {
      nextCursor,
      hasMore: Boolean(nextCursor),
    },
  };
}

async function v2ExploreResponse(input: {
  req: Request;
  supabase: ReturnType<typeof getSupabaseAdmin>;
  query: string;
  inventoryQuery: string;
  intent: DiscoveryIntent;
  city: Record<string, any>;
  cityFilter: string | null;
  lat?: number;
  lng?: number;
  radiusMeters: number;
  category: string | null;
  cultureSlug: string | null;
  featureSlugs: string[];
  preferenceFeatureSlugs: string[];
  limit: number;
  cursor: { score: number; id: string } | null;
  livePageToken?: string;
  resumeOwned?: string;
  activity?: string;
  expandNearby?: boolean;
  mapArea?: SearchArea;
  includeLiveFallback: boolean;
}) {
  const {
    req,
    supabase,
    query,
    inventoryQuery,
    intent,
    city,
    cityFilter,
    lat,
    lng,
    radiusMeters,
    category,
    cultureSlug,
    featureSlugs,
    preferenceFeatureSlugs,
    cursor,
    includeLiveFallback,
  } = input;
  const box = input.mapArea;
  const started = Date.now();
  const hasCoordinates = lat !== undefined && lng !== undefined;
  const isInitialPage = !cursor && !input.livePageToken;
  const allLimit = Math.min(input.limit, 40);
  const primaryLimit = isInitialPage
    ? Math.max(allLimit + 1, 24)
    : allLimit + 1;
  const catalogueSlug = cultureSlug && Object.hasOwn(catalogueSlugs, cultureSlug)
    ? catalogueSlugs[cultureSlug] : cultureSlug;
  const sqlQuery = intent.id === "search" ? inventoryQuery || query : null;
  const cacheKey = await sha256Hex(
    JSON.stringify({
      v: 9,
      center: [city.lat,city.lng],
      box,
      country: city.country || "CA",
      region: city.provinceName,
      intent: intent.id,
      query: sqlQuery?.toLowerCase() || null,
      city: cityFilter,
      lat: lat?.toFixed(4) || null,
      lng: lng?.toFixed(4) || null,
      radiusMeters,
      category,
      cultureSlug,
      featureSlugs,
      preferenceFeatureSlugs,
      allLimit,
      cursor,
      curated: isInitialPage,
    }),
  );
  const skipOwned = !!input.livePageToken;
  const country = city.country || 'CA';
  const local = isInitialPage && !cultureSlug && !featureSlugs.length && !category;
  const daily = local && !box;
  const weather = daily && intent.id === 'discover' && !input.activity
    ? forecast(supabase, city.lat, city.lng).catch(()=>undefined) : undefined;
  const openFilter = local ? openPlaceFilter(intent.id, query, input.activity) : null;
  const anchorLat = box ? (box.north + box.south) / 2 : city.lat;
  const anchorLng = box ? (box.east + box.west) / 2 : city.lng;
  const backup = openFilter && Number.isFinite(anchorLat) && Number.isFinite(anchorLng)
    ? country === 'US' ? nearbyUS(supabase, {
      p_lat: anchorLat, p_lng: anchorLng, p_km: box ? Math.ceil(radiusMeters / 1000) : input.expandNearby ? 50 : 25,
      ...openFilter,
    }).then(rows => rows.map(({ item, meters }) => openPlace(item, meters)))
      .catch(() => { console.warn('US venue index unavailable'); return []; })
    : supabase.rpc('discovery_local_places', {
      p_country: country, p_lat: anchorLat, p_lng: anchorLng,
      p_km: box ? Math.ceil(radiusMeters / 1000) : input.expandNearby ? 50 : 25,
      ...openFilter,
    }).then(({data,error}) => {
      if (error) console.warn('Open place index unavailable', error.code);
      return (data || []).map((row: OwnedResult) => openPlace(row.item, row.meters));
    }) : [];
  let catalogueFailure = false;
  const cached = skipOwned ? null : await readLocationCache(supabase, cacheKey);
  let primaryRows: OwnedResult[] = [];
  let nearbyRows: OwnedResult[] = [];

  if (cached) {
    primaryRows = (cached as any).primaryRows || [];
    nearbyRows = (cached as any).nearbyRows || [];
  } else if (!skipOwned) {
    const rpcInput = {
      p_query: sqlQuery,
      p_intent: intent.id,
      p_culture_slug: catalogueSlug,
      p_feature_slugs: featureSlugs,
      p_preference_feature_slugs: preferenceFeatureSlugs,
      p_lat: box ? (box.north + box.south) / 2 : lat ?? city.lat ?? null,
      p_lng: box ? (box.west + box.east) / 2 : lng ?? city.lng ?? null,
      p_radius_meters: radiusMeters,
      p_city: cityFilter,
      p_category: category,
    };
    async function ranked(args: Record<string, unknown>) {
      const result = await supabase.rpc("search_discovery_owned_entities_v3", {...args, p_country:country});
      if (result.error?.code === 'PGRST202' && !city.liveOnly && country === 'CA') {
        return supabase.rpc("search_discovery_owned_entities_v2",args);
      }
      return result;
    }
    const [primaryResult, nearbyResult] = await Promise.all([
      ranked({
        ...rpcInput,
        p_lane: "all",
        p_limit: primaryLimit,
        p_cursor_score: cursor?.score ?? null,
        p_cursor_id: cursor?.id ?? null,
      }),
      isInitialPage && hasCoordinates
        ? ranked({
            ...rpcInput,
            p_lane: "nearby",
            p_limit: 16,
            p_cursor_score: null,
            p_cursor_id: null,
          })
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (primaryResult.error) {
      if (!isInitialPage || !includeLiveFallback) throw primaryResult.error;
      catalogueFailure = true;
    }
    if (nearbyResult.error) {
      console.warn(
        "Explore V2 nearby lane unavailable:",
        cleanDiscoveryText(nearbyResult.error.message, 160),
      );
    }
    primaryRows = primaryResult.data || [];
    nearbyRows = nearbyResult.error ? [] : nearbyResult.data || [];
    if (!catalogueFailure && !nearbyResult.error) await writeLocationCache(
      supabase,
      cacheKey,
      { primaryRows, nearbyRows },
      90,
    );
  }

  // The legacy ranked RPC is Ontario-only. Elsewhere, also surface
  // published, explicitly reviewed local listings for a selected lens.
  if (catalogueFailure && city.liveOnly && isInitialPage && cultureSlug && catalogueSlug && !box &&
    intent.id !== 'search' && !featureSlugs.length && !category) {
    const {data, error} = await supabase.from('location_entities')
      .select('id,entity_id,entity_type,title,category,description,city,latitude,longitude,starts_at,country_code,culture_entity_tags!inner(review_status,culture_catalog!inner(slug,is_active))')
      .eq('status','published').eq('country_code',city.country).eq('city',city.name)
      .eq('culture_entity_tags.review_status','approved')
      .eq('culture_entity_tags.culture_catalog.slug',catalogueSlug)
      .eq('culture_entity_tags.culture_catalog.is_active',true)
      .order('id').limit(allLimit);
    if (!error) primaryRows = (data || []).filter(row => {
      const distance = metersBetween(city.lat,city.lng,row.latitude,row.longitude);
      return distance !== undefined && distance <= 50000 &&
        (row.entity_type !== 'event' || !row.starts_at || Date.parse(row.starts_at) >= Date.now()-10800000);
    }).map(row => ({...row, feature_slugs:['culture:'+cultureSlug]}));
  }
  for (const row of [...primaryRows,...nearbyRows]) row.country_code = country;
  const allRows = primaryRows.slice(0, allLimit);
  const hasNextPage = primaryRows.length > allLimit;
  const last = allRows.at(-1);
  let nextCursor =
    hasNextPage && last
      ? encodeDiscoveryCursor(last.rank_score, last.id)
      : null;

  // Preserve raw RPC cursor ordering even when clipping the enclosing circle.
  const visible = (row: OwnedResult) => !box || inArea(box, row.latitude, row.longitude);
  const present = (card: Record<string, any>) =>
    presentV2Card(box ? { ...card, distanceMeters: null } : card);
  let allCards: Record<string, any>[] = allRows.filter(visible).map(ownedCard);
  let nearby: Record<string, any>[] = [];
  let recommended: Record<string, any>[] = [];
  let liveCount = 0;
  let liveSearchFailure: ProviderFailure | undefined;

  if (isInitialPage || input.livePageToken) {
    const primaryCards = primaryRows.slice(0, 24).filter(visible).map(ownedCard);
    const localNearbyCards = (
      nearbyRows.length ? nearbyRows : primaryRows.slice(0, 16)
    ).filter(visible).map(ownedCard);
    const ownedCurated = uniqueDiscoveryResults([
      ...localNearbyCards,
      ...primaryCards,
    ]).slice(0, 32);
    const [live, hydratedOwned] = await Promise.all([
      includeLiveFallback
        ? googleLiveSearch({
            req,
            query: query || intent.providerQuery,
            category,
            city: city.name,
            area: city,
            mapArea: box,
            activity: input.activity,
            expandNearby: input.expandNearby,
            lat,
            lng,
            limit: 20,
            pageToken: input.livePageToken,
          })
        : Promise.resolve({ results: [], nextPageToken: null }),
      hydrateOwnedCardPhotos(req, supabase, ownedCurated),
    ]);
    liveCount = live.results.length;
    // Carry the owned cursor through live pages so neither source is cut off.
    const resume = input.resumeOwned || nextCursor;
    nextCursor = live.nextPageToken ? 'live:' + (resume || '') + ':' + live.nextPageToken : resume;
    if (input.livePageToken && (live as LiveSearchResponse).failure) {
      throw new Error("More results are temporarily unavailable. Try again.");
    }
    liveSearchFailure = directoryKey() ? (live as LiveSearchResponse).failure : undefined;
    const hydratedByKey = new Map(
      hydratedOwned.map((card) => [cardIdentityKey(card), card]),
    );
    const hydrated = (card: Record<string, any>) =>
      hydratedByKey.get(cardIdentityKey(card)) || card;
    allCards = uniqueDiscoveryResults([...allCards.map(hydrated), ...live.results]);
    const nearbyCandidates = [
      ...localNearbyCards.map(hydrated),
      ...live.results,
    ];
    const nearbyRanked = rankNearbyLane(
      nearbyCandidates,
      query || intent.providerQuery,
      preferenceFeatureSlugs,
      hasCoordinates,
    );
    nearby = nearbyRanked.slice(0, 8);

    const recommendedRanked = rankRecommendedLane(
      [...primaryCards.map(hydrated), ...live.results],
      query || intent.providerQuery,
      preferenceFeatureSlugs,
      hasCoordinates,
    );
    const nearbyKeys = new Set(nearby.map(discoveryResultKey));
    recommended = [
      ...recommendedRanked.filter(
        (card) => !nearbyKeys.has(discoveryResultKey(card)),
      ),
      ...recommendedRanked.filter((card) =>
        nearbyKeys.has(discoveryResultKey(card)),
      ),
    ].slice(0, 10);
    nearby = nearby.map(present);
    recommended = recommended.map(present);
  } else {
    allCards = await hydrateOwnedCardPhotos(req, supabase, allCards);
  }

  if (input.activity && input.activity !== 'all-places' && isInitialPage && !box) {
    const { data } = await supabase.rpc('discovery_tagged_nearby', {
      p_tag: input.activity, p_lat: city.lat, p_lng: city.lng, p_country: country, p_events: false
    });
    if (data?.length) {
      const tagged = data.map((row: OwnedResult) => ownedCard({
        ...row, cover_url: row.image_url, feature_slugs: ['activity:' + input.activity]
      }));
      allCards = uniqueDiscoveryResults([...tagged, ...allCards]);
    }
  }
  if (cultureSlug && !catalogueFailure) {
    const cards = [...nearby,...recommended,...allCards].filter(c => c.source === 'echoo');
    if (cards.length) {
      const { data } = await supabase.from('culture_entity_tags')
        .select('location_entity_id,culture_catalog!inner(slug,is_active)')
        .eq('review_status','approved').eq('culture_catalog.slug',catalogueSlug).eq('culture_catalog.is_active',true)
        .in('location_entity_id', [...new Set(cards.map(c => c.id))]);
      const approved = new Set(data?.map(tag => tag.location_entity_id));
      for (const card of cards) if (approved.has(card.id)) card.features = [...(card.features || []),'culture:'+cultureSlug];
    }
  }
  let duplicates = 0;
  // Keep a single list result. Apple Maps can independently render the
  // open-data record when the richer list entry is provider-restricted.
  const mapAlternates: Record<string, ReturnType<typeof openPlace>> = {};
  if (local) {
    const existing = [...allCards, ...nearby, ...recommended];
    for (const card of await backup) {
      if (box && !inArea(box, card.latitude, card.longitude)) continue;
      const match = existing.find(other => other.type==='place' && normalizedName(other.title) === normalizedName(card.title)
        && (metersBetween(other.latitude,other.longitude,card.latitude,card.longitude) ?? Infinity) < 65);
      if(match) {
        if (match.source === 'google_places') mapAlternates[match.id] = card;
        if(input.activity && card.features.includes('activity:'+input.activity))
          match.features=[...new Set([...(match.features||[]),'activity:'+input.activity])];
        duplicates++;
        continue;
      }
      existing.push(card);
      allCards.push(card);
    }
    if (intent.id==='discover' && !input.activity && allCards.length) {
      const {data}=await supabase.rpc('discovery_trends',{p_places:allCards.map(c=>c.canonicalId||c.id)});
      for(const row of data||[]) {
        const card=allCards.find(c=>(c.canonicalId||c.id)===row.place_id);
        if(card) {
          card.popular = true;
          card.trending = Number(row.recent)>Number(row.previous);
        }
      }
    }
  }
  if (isInitialPage && !box) {
    await measure(supabase,country,city.name,input.activity || intent.id,allCards,
      !!liveSearchFailure||catalogueFailure,started,duplicates).catch(()=>{});
  }
  // Bounded dimensions only. Never log search terms, account IDs or GPS.
  console.info("discovery_quality", JSON.stringify({
    country, intent:intent.id, lens:!!cultureSlug, cached:!!cached, catalogueFailure,
    live:liveSearchFailure || (liveCount ? 'ok' : 'empty'), count:allCards.length,
    photos:allCards.filter(c=>c.image?.url).length, elapsedMs:Date.now()-started
  }));
  const locationMode = hasCoordinates
    ? "gps"
    : city.coverageLevel === "municipality"
      ? "municipality"
      : "gta";
  const locationLabel = hasCoordinates
    ? city.coverageLevel === "municipality"
      ? `Near ${city.name}`
      : "Near you"
    : city.name;

  return {
    version: 2,
    supported: true,
    query,
    intent: { id: intent.id, label: intent.label },
    location: {
      mode: locationMode,
      label: hasCoordinates && city.name !== 'Ontario' ? `Near you in ${city.name}` : locationLabel,
      city: city.name,
      province: city.provinceName,
      country: city.country || "CA",
      radiusMeters: hasCoordinates || input.expandNearby ? radiusMeters : null,
      resolution: hasCoordinates ? "gps" : "manual_city",
      scope: box ? "map_area" : cityFilter ? "municipality" : (hasCoordinates || input.expandNearby) ? "nearby" : "gta_region",
    },
    nearby: v2Lane(nearby),
    recommended: v2Lane(recommended),
    all: v2Lane(allCards.map(present), nextCursor),
    meta: {
      mapAlternates: Object.keys(mapAlternates).length ? mapAlternates : undefined,
      weather: await weather,
      catalogueFailure,
      ownedResultCount: allRows.filter(visible).length,
      liveCuratedResultCount: liveCount,
      liveSearch: liveSearchFailure ? { status: "unavailable", reason: liveSearchFailure } : { status: (isInitialPage || input.livePageToken) && includeLiveFallback ? "available" : "not_requested" },
      registeredResultCount: allCards.filter(
        (item: any) => item.placement?.sponsored,
      ).length,
      curatedSnapshot: isInitialPage,
    },
  };
}

Deno.serve(async (req) => {
  const { requireMobileAccess } = await import('../_shared/mobile-access.ts');
  const blocked = await requireMobileAccess(req);
  if (blocked) return blocked;
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "GET" && req.method !== "POST")
    return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const url = new URL(req.url);
    const body: ExplorePayload =
      req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const get = (key: keyof ExplorePayload) =>
      body[key] ?? url.searchParams.get(String(key)) ?? undefined;
    const supabase = getSupabaseAdmin();
    if (body.libraryIds !== undefined) return await libraryCards(req, supabase, body.libraryIds);
    if (Array.isArray(body.photoCards)) {
      return jsonResponse({
        photos: await renewCardPhotos(req, supabase, body.photoCards),
      });
    }
    const apiVersion = Number(get("version")) === 2 ? 2 : 1;
    const query = cleanDiscoveryText(get("query"), 240);
    // Keep typo tolerance consistent across Echoo inventory and live places.
    // Without this, "resturants" reached Google correctly but missed Echoo's
    // own search index entirely.
    const searchQuery = query ? normalizedLiveQuery(query, null) : "";
    const inventoryQuery = ownedInventoryQuery(searchQuery);
    const intent = resolveDiscoveryIntent(get("intent"), searchQuery);
    const lat = optionalDiscoveryNumber(get("lat"));
    const lng = optionalDiscoveryNumber(get("lng"));
    if (typeof get('lat') === 'boolean' || typeof get('lng') === 'boolean' ||
        (get('lat') != null && get('lat') !== '' && lat === undefined) ||
        (get('lng') != null && get('lng') !== '' && lng === undefined)) {
      return jsonResponse({ error: 'Coordinates must be finite numbers' }, 422);
    }
    if ((lat === undefined) !== (lng === undefined))
      return jsonResponse(
        { error: "lat and lng must be provided together" },
        422,
      );
    const suppliedCity = cleanDiscoveryText(get("city"), 100);
    if ((lat !== undefined && Math.abs(lat) > 90) || (lng !== undefined && Math.abs(lng) > 180)) {
      return jsonResponse({ error: "Coordinates outside valid ranges" }, 422);
    }
    // A new mobile client already resolved the GPS point in location-context.
    // Keep legacy clients working without geocoding every page of a search.
    const gps = lat !== undefined && lng !== undefined;
    if (body.mapArea != null && (apiVersion !== 2 || gps)) {
      return jsonResponse({ error: 'Use area search without GPS coordinates.' }, 422);
    }
    const market = body.market !== undefined ? discoveryMarket(body.market)
      : gps ? discoveryMarket(await resolveDiscoveryGps(supabase, lat, lng)) : null;
    if (gps && market && (market.lat !== lat || market.lng !== lng)) {
      return jsonResponse({ error: "Location changed. Refresh your location." }, 422);
    }
    const city = gps || body.market !== undefined ? market : normalizeCityName(suppliedCity || "GTA");
    if (!city) {
      if (apiVersion === 2) {
        return jsonResponse({
          version: 2,
          supported: false,
          reason: "unsupported_city",
          location: null,
          nearby: v2Lane([]),
          recommended: v2Lane([]),
          all: v2Lane([]),
        });
      }
      return jsonResponse(
        {
          supported: false,
          reason: "unsupported_city",
          results: [],
          nextCursor: null,
        },
        200,
      );
    }

    const limit = clampDiscoveryLimit(get("limit"), 20, 50);
    const box = body.mapArea == null ? undefined : parseMapArea(body.mapArea, market?.country || 'CA');
    if (box === null) {
      return jsonResponse({ error: 'Zoom in on a smaller area in your selected country.' }, 422);
    }
    const radiusMeters = box
      ? Math.max(1000, Math.ceil((metersBetween(box.south, box.west, box.north, box.east) || 0) * 0.51))
      : clampRadiusMeters(get("radiusMeters"));
    const category =
      cleanDiscoveryText(get("category"), 80).toLowerCase() || null;
    const cultureSlug =
      cleanDiscoveryText(get("cultureSlug"), 80).toLowerCase() || null;
    if (cultureSlug && !/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(cultureSlug)) {
      return jsonResponse({ error: "Invalid culture slug" }, 422);
    }
    const rawCursor = get("cursor");
    const liveCursor = apiVersion === 2 && typeof rawCursor === "string"
      ? /^live:([^:]{0,512}):(.{1,2048})$/.exec(rawCursor) : null;
    const pageToken = liveCursor?.[2];
    const resumeOwned = liveCursor?.[1] || undefined;
    if (resumeOwned && !decodeDiscoveryCursor(resumeOwned)) {
      return jsonResponse({ error: "Invalid cursor" }, 422);
    }
    const cursor = pageToken ? null : decodeDiscoveryCursor(rawCursor);
    if (rawCursor && !cursor && !pageToken)
      return jsonResponse({ error: "Invalid cursor" }, 422);
    const livePageToken =
      cleanDiscoveryText(get("livePageToken"), 2048) || undefined;
    const { data: features, error: featuresError } = ((apiVersion !== 2 && market?.liveOnly) || pageToken) ? { data: [], error: null } : await supabase
      .from("discovery_feature_catalog")
      .select("slug,label,synonyms")
      .eq("is_active", true);
    if (featuresError && (apiVersion !== 2 || (Array.isArray(body.featureSlugs) && body.featureSlugs.length) || url.searchParams.has("featureSlugs"))) throw featuresError;
    const explicitRequiredFeatures = stringArray(
      body.featureSlugs ?? url.searchParams.getAll("featureSlugs"),
    );
    const explicitPreferenceFeatures = stringArray(
      body.preferenceFeatureSlugs ??
        url.searchParams.getAll("preferenceFeatureSlugs"),
      10,
    );
    const knownSlugs = new Set(
      (features || []).map((feature: any) => feature.slug),
    );
    // An explicitly requested feature remains a hard filter. Inferred query
    // features (for example `music` -> `live_music`) are a soft boost: newly
    // imported OSM venues do not yet have every editorial feature attached,
    // so making that inference mandatory would hide real local inventory.
    // Query intent is enforced by the category taxonomy inside the search RPC.
    const queryFeatureSlugs = matchedFeatureSlugs(
      searchQuery,
      (features || []) as DiscoveryFeature[],
    );
    const featureSlugs = [
      ...new Set([
        ...explicitRequiredFeatures.filter((slug) => knownSlugs.has(slug)),
      ]),
    ].slice(0, 8);
    const preferenceFeatureSlugs = [
      ...new Set([
        ...queryFeatureSlugs,
        ...explicitPreferenceFeatures.filter((slug) => knownSlugs.has(slug)),
      ]),
    ].slice(0, 10);
    // A manual municipality choice is intentionally narrow. With real GPS,
    // however, location is a relevance signal rather than a hard city wall:
    // rank the nearby venue first, then let cursor pagination continue through
    // the wider GTA envelope. This avoids a user in one neighbourhood seeing
    // an artificially small catalogue while preserving a local-first order.
    const cityFilter =
      lat === undefined && city.coverageLevel === "municipality"
        ? city.name
        : null;
    if (apiVersion === 2) {
      const expandNearby = body.expandNearby === true && !box && (!!market || !!body.activity) && intent.id === 'search';
      return jsonResponse(
        { ...await v2ExploreResponse({
          req,
          supabase,
          query: searchQuery,
          inventoryQuery,
          intent,
          city,
          cityFilter: box || expandNearby ? null : cityFilter,
          expandNearby,
          mapArea: box,
          lat,
          lng,
          radiusMeters: expandNearby ? 50000 : radiusMeters,
          category,
          cultureSlug,
          featureSlugs,
          preferenceFeatureSlugs,
          limit,
          cursor,
          activity: typeof body.activity === 'string' && /^[a-z0-9-]{1,80}$/.test(body.activity) ? body.activity : undefined,
          livePageToken: pageToken,
          resumeOwned,
          includeLiveFallback: asBoolean(get("includeLiveFallback"), true),
        }), understanding: intent.id === "search" ? discoveryUnderstanding(searchQuery) : undefined },
      );
    }
    const cacheKey = await sha256Hex(
      JSON.stringify({
        v: 5,
        query: searchQuery.toLowerCase(),
        inventoryQuery,
        city: cityFilter,
        lat: lat?.toFixed(4) || null,
        lng: lng?.toFixed(4) || null,
        radiusMeters,
        category,
        featureSlugs,
        preferenceFeatureSlugs,
        limit,
        cursor,
      }),
    );
    const cached = !market?.liveOnly && !livePageToken
      ? await readLocationCache(supabase, cacheKey)
      : null;
    let owned: OwnedResult[];
    if (cached) {
      owned = (cached as any).owned || [];
    } else if (!market?.liveOnly && (!livePageToken || cursor)) {
      const { data, error } = await supabase.rpc(
        "search_discovery_owned_entities",
        {
          p_query: inventoryQuery || null,
          p_feature_slugs: featureSlugs,
          p_preference_feature_slugs: preferenceFeatureSlugs,
          p_lat: lat ?? null,
          p_lng: lng ?? null,
          p_radius_meters: radiusMeters,
          p_city: cityFilter,
          p_category: category,
          // The SQL function has a 50-row safety ceiling. At that ceiling a
          // complete page is enough to offer the next cursor; a follow-up
          // request confirms whether another page exists.
          p_limit: Math.min(limit + 1, 50),
          p_cursor_score: cursor?.score ?? null,
          p_cursor_id: cursor?.id ?? null,
        },
      );
      if (error) throw error;
      owned = data || [];
      await writeLocationCache(supabase, cacheKey, { owned }, 90);
    } else {
      owned = [];
    }

    const hasNextPage =
      owned.length > limit || (limit === 50 && owned.length === 50);
    const page = owned.slice(0, limit);
    const ownedCards = page.map(ownedCard);
    const includeLiveFallback = asBoolean(get("includeLiveFallback"), true);
    const requireImages = asBoolean(get("requireImages"), false);
    // The two potentially slow provider lanes are independent. Run them in
    // parallel so owned cards with newly resolved covers never wait behind the
    // live catalogue request.
    const [live, hydratedOwnedCards] = await Promise.all([
      includeLiveFallback
        ? googleLiveSearch({
            req,
            // Do not concatenate onboarding or time prose into the provider
            // query. A quick filter must remain a clean, unambiguous intent.
            query: searchQuery || category || "things to do",
            category,
            city: city.name,
            area: city,
            lat,
            lng,
            limit,
            pageToken: livePageToken,
          })
        : Promise.resolve({ results: [], nextPageToken: null }),
      hydrateOwnedCardPhotos(req, supabase, ownedCards),
    ]);
    const last = page.at(-1);
    // Every photo that is shown is a real provider or approved venue photo.
    // Missing photography must never make a real local business disappear:
    // clients render an honest category fallback while enrichment continues.
    const merged = [...hydratedOwnedCards, ...live.results].filter(
      (item, index, all) =>
        all.findIndex(
          (candidate) =>
            discoveryResultKey(candidate) === discoveryResultKey(item),
        ) === index,
    );
    const ranked = rankMergedResults(
      merged,
      searchQuery || category || "things to do",
      preferenceFeatureSlugs,
      lat !== undefined && lng !== undefined,
    );
    // Discovery is a visual surface. Keep relevance ordering within each lane,
    // but never lead with image-less inventory when verified photos are ready.
    const imageResults = ranked.filter((item: any) => item.image);
    const visualResults = requireImages
      ? imageResults
      : [...imageResults, ...ranked.filter((item: any) => !item.image)];
    return jsonResponse({
      supported: true,
      query,
      region: city,
      filters: { category, featureSlugs, preferenceFeatureSlugs, radiusMeters },
      locationResolution:
        (city as { resolution?: string }).resolution ||
        (lat === undefined ? "manual_city" : "gta_fallback"),
      searchScope: cityFilter ? "municipality" : lat !== undefined ? "nearby" : "gta_region",
      results: visualResults,
      ownedResultCount: page.length,
      registeredResultCount: ownedCards.filter(
        (item: any) => item.placement?.sponsored,
      ).length,
      liveFallbackCount: live.results.length,
      nextCursor:
        hasNextPage && last
          ? encodeDiscoveryCursor(last.rank_score, last.id)
          : null,
      liveNextPageToken: live.nextPageToken,
    });
  } catch (error) {
    // PostgrestError / fetch errors are often not `instanceof Error` in Deno,
    // which previously swallowed the real cause and returned a generic message.
    // Surface the underlying message + code so failures are diagnosable.
    const message =
      (error && (error as any).message) ||
      (typeof error === "string" ? error : "Explore search failed");
    const code = (error && (error as any).code) || "explore_search_failed";
    console.error("explore-search failed:", JSON.stringify(error));
    return jsonResponse({ error: message, code }, 500);
  }
});
