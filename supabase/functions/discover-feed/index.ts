import { publicEvents, measure } from '../_shared/discovery-daily.ts';
import { eventArea } from '../_shared/event-area.ts';
import {
  CORS_HEADERS,
  clampLimit,
  discoveryMarket,
  getSupabaseAdmin,
  jsonResponse,
  logLocationEvent,
  normalizeCityName,
} from "../_shared/location.ts";

type FeedPayload = {
  city?: string;
  lat?: number;
  lng?: number;
  limit?: number;
  mode?: string;
};

type FeedCard = {
  id: string;
  type: "event" | "place" | "news" | "music";
  title: string;
  subtitle?: string;
  city?: string;
  imageUrl?: string;
  statusLabel?: string;
  actionLabel?: string;
  detailUrl?: string;
  source?: string;
  startsAt?: string;
  activityId?: string;
  endsAt?: string;
  minPrice?: number;
  maxPrice?: number;
  venueTimeZone?: string;
  latitude?: number;
  longitude?: number;
  priceLabel?: string;
  category?: string;
  distanceMeters?: number;
  score?: number;
};

type FeedLane = {
  id: string;
  title: string;
  label?: string;
  cards: FeedCard[];
};

function optionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function cleanText(value: unknown, fallback = "") {
  return String(value || fallback)
    .replace(/\s+/g, " ")
    .trim();
}

function errorMessage(err: unknown, fallback: string) {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return cleanText((err as { message?: unknown }).message, fallback);
  }
  return fallback;
}

function envelope(data: unknown, meta: Record<string, unknown> = {}) {
  return { data, error: null, meta };
}

function isToday(value?: string) {
  if (!value) return false;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return false;
  const now = new Date();
  return date.toDateString() === now.toDateString();
}

function formatDateLabel(value?: string) {
  if (!value) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return undefined;
  return new Intl.DateTimeFormat("en-CA", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function ticketmasterDateWindow(mode = "") {
  const now = new Date();
  const end = new Date(now);
  if (/tonight|today/i.test(mode)) {
    end.setHours(end.getHours() + 34);
  } else if (/weekend/i.test(mode)) {
    const day = end.getDay();
    const daysUntilMonday = (8 - day) % 7 || 7;
    end.setDate(end.getDate() + daysUntilMonday);
    end.setHours(8, 0, 0, 0);
  } else {
    end.setDate(end.getDate() + 60);
  }
  const toApiDate = (date: Date) =>
    date.toISOString().replace(/\.\d{3}Z$/, "Z");
  // Include recently started shows only when a published end still lies ahead.
  return { startDateTime: toApiDate(new Date(now.getTime()-3*3600000)), endDateTime: toApiDate(end) };
}

function ticketmasterCity(city = "") {
  if (/^(markham|scarborough|north york|richmond hill|vaughan)$/i.test(city)) {
    return "Toronto";
  }
  if (!city || /^ontario$/i.test(city)) return "Toronto";
  return city;
}

function fallbackImageFor(type: FeedCard["type"], category = "") {
  const text = category.toLowerCase();
  if (type === "event" || /music|concert|comedy|theatre|sport/.test(text)) {
    return "assets/optimized/news-music-768.jpg";
  }
  if (/movie|cinema|film/.test(text))
    return "assets/optimized/news-movie-768.jpg";
  return "assets/optimized/news-date-768.jpg";
}

function scorePlace(place: any) {
  const profileQuality = Number(place.profile_quality_score ?? 0.45);
  const confidence = Number(place.confidence_score ?? 0.45);
  const editorialBoost = Number(place.editorial_boost ?? 0);
  const rank = Number(place.rank_score ?? 0.45);
  return (
    rank * 0.42 +
    profileQuality * 0.24 +
    confidence * 0.2 +
    editorialBoost * 0.14
  );
}

function normalizeEventCard(item: any): FeedCard {
  const startsAt = cleanText(item.starts_at);
  const metadata = item.metadata || {};
  const category = cleanText(item.category || "event");
  return {
    id: cleanText(item.entity_id || item.id || item.source_provider_id),
    type: "event",
    title: cleanText(item.title, "GTA event"),
    subtitle: [metadata.venue_name || item.description,metadata.address,item.city].filter(Boolean).join(', '),
    city: cleanText(item.city, "Greater Toronto Area"),
    imageUrl: cleanText(item.image_url),
    statusLabel: isToday(startsAt) ? "Tonight" : formatDateLabel(startsAt),
    actionLabel: metadata.ticket_url ? "See tickets" : "Open",
    detailUrl:
      metadata.ticket_url ||
      `event.html?id=${encodeURIComponent(cleanText(item.entity_id || item.id))}`,
    source: cleanText(item.source_provider || "echoo"),
    latitude: optionalNumber(item.latitude),
    longitude: optionalNumber(item.longitude),
    startsAt,
    endsAt: item.ends_at || metadata.ends_at,
    minPrice: optionalNumber(metadata.min_price),
    maxPrice: optionalNumber(metadata.max_price),
    priceLabel: cleanText(metadata.price_label) || ticketPrice({min:optionalNumber(metadata.min_price),max:optionalNumber(metadata.max_price)}, item.country_code || 'CA'),
    category,
    distanceMeters: optionalNumber(item.distance_meters),
    score: optionalNumber(item.rank_score || item.popularity_score),
  };
}

function ticketPrice(price: { min?: number; max?: number; currency?: string } | undefined, country: string) {
  if (typeof price?.min !== 'number' || !Number.isFinite(price.min)) return 'See tickets';
  const currency = price.currency || (country === 'GB' ? 'GBP' : country === 'US' ? 'USD' : 'CAD');
  if (typeof price.max !== 'number' || !Number.isFinite(price.max)) return `From ${currency} ${price.min}`;
  if (price.min === price.max) return `${currency} ${price.min}`;
  return `${currency} ${price.min}–${price.max}`;
}

function normalizeTicketmasterCard(event: any, city: string, country = "CA"): FeedCard {
  const venue = event?._embedded?.venues?.[0] || {};
  const image =
    event?.images?.find((item: any) => item.ratio === "16_9") ||
    event?.images?.[0];
  const price = event?.priceRanges?.[0];
  const startsAt = cleanText(
    event?.dates?.start?.dateTime || event?.dates?.start?.localDate,
  );
  const classification = event?.classifications?.[0];
  const category = [classification?.segment?.name, classification?.genre?.name, classification?.subGenre?.name]
    .filter(name => name && name !== 'Undefined').join(' · ') || 'event';
  return {
    id: cleanText(event.id || event.url || event.name),
    type: "event",
    title: cleanText(event.name, "Live event"),
    subtitle: [venue.name, venue.address?.line1, venue.city?.name || city].filter(Boolean).join(', '),
    endsAt: event.dates?.end?.dateTime,
    venueTimeZone: venue.timezone,
    latitude: optionalNumber(venue.location?.latitude),
    longitude: optionalNumber(venue.location?.longitude),
    minPrice: optionalNumber(price?.min),
    maxPrice: optionalNumber(price?.max),
    city: cleanText(venue?.city?.name || city || "Greater Toronto Area"),
    imageUrl: cleanText(image?.url),
    statusLabel: isToday(startsAt) ? "Tonight" : formatDateLabel(startsAt),
    actionLabel: "See tickets",
    detailUrl: cleanText(event.url),
    source: "ticketmaster",
    startsAt,
    priceLabel: price?.min === 0 && !price.max ? 'Free' : ticketPrice(price, country),
    category,
    distanceMeters: event.distance != null ? Number(event.distance) * 1000 : undefined,
    score: 0.82,
  };
}

function normalizePlaceCard(place: any): FeedCard {
  const category = cleanText(place.category || "place");
  const city = cleanText(place.municipality || place.city || "Greater Toronto Area");
  const tags = [
    ...(Array.isArray(place.vibe_tags) ? place.vibe_tags : []),
    ...(Array.isArray(place.good_for) ? place.good_for : []),
  ]
    .map((tag) => cleanText(tag))
    .filter(Boolean)
    .slice(0, 2);

  return {
    id: cleanText(place.id),
    type: "place",
    title: cleanText(place.name || place.title, "GTA place"),
    subtitle: tags.length
      ? tags.join(" · ")
      : cleanText(place.address || category),
    city,
    imageUrl: fallbackImageFor("place", category),
    statusLabel: place.distance_meters ? "Near you" : "GTA pick",
    actionLabel: "View place",
    detailUrl: `app.html?q=${encodeURIComponent(`${cleanText(place.name || place.title)} ${city}`)}`,
    source: cleanText(place.source_provider || "echoo"),
    category,
    distanceMeters: optionalNumber(place.distance_meters),
    score: Number(scorePlace(place).toFixed(4)),
  };
}

function normalizeEntityPlaceCard(place: any): FeedCard {
  const category = cleanText(place.category || "place");
  const city = cleanText(place.city || "Greater Toronto Area");
  return {
    id: cleanText(place.entity_id || place.place_id || place.id),
    type: "place",
    title: cleanText(place.title || place.name, "GTA place"),
    subtitle: cleanText(place.description || category),
    city,
    imageUrl: cleanText(place.image_url) || fallbackImageFor("place", category),
    statusLabel: place.distance_meters ? "Near you" : "GTA pick",
    actionLabel: "View place",
    detailUrl: `app.html?q=${encodeURIComponent(`${cleanText(place.title || place.name)} ${city}`)}`,
    source: cleanText(place.source_provider || "echoo"),
    category,
    distanceMeters: optionalNumber(place.distance_meters),
    score: optionalNumber(place.rank_score || place.popularity_score),
  };
}

function mergeEvents(cards: FeedCard[], limit: number) {
  const seen = new Set<string>();
  return cards.filter(card => {
    const key = [card.title.toLowerCase().replace(/[^a-z0-9]/g,''),card.city?.toLowerCase(),
      card.startsAt ? Date.parse(card.startsAt) : card.id,card.subtitle?.split(',')[0].toLowerCase()].join('|');
    if (seen.has(key) || seen.has(card.id)) return false;
    seen.add(key);
    seen.add(card.id);
    return true;
  }).sort((a,b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!)).slice(0,limit);
}

async function loadEventLane(input: {
  supabase: ReturnType<typeof getSupabaseAdmin>;
  city: string;
  lat?: number;
  lng?: number;
  limit: number;
  mode?: string;
}) {
  const cityRecord = normalizeCityName(input.city || "GTA");
  const hasCoordinates =
    Number.isFinite(input.lat) && Number.isFinite(input.lng);
  const { data, error } = hasCoordinates
    ? await input.supabase.rpc("search_gta_nearby_entities", {
        p_lat: Number(input.lat),
        p_lng: Number(input.lng),
        p_radius_meters: 35000,
        p_entity_type: "event",
        p_category: null,
        p_limit: input.limit * 2,
      })
    : await input.supabase.rpc("search_gta_region_entities", {
        p_city: cityRecord?.coverageLevel === "municipality" ? cityRecord.name : null,
        p_entity_type: "event",
        p_category: null,
        p_limit: input.limit * 2,
      });
  if (error) return loadTicketmasterEventLane(input);

  const storedEvents = (data || [])
    .map(normalizeEventCard)
    .filter((card: FeedCard) => {
      if (card.endsAt) return Date.parse(card.endsAt) > Date.now();
      if (!card.startsAt) return false;
      return Date.parse(card.startsAt)>Date.now();
    })
    .sort((a: FeedCard, b: FeedCard) => {
      const aTime = a.startsAt ? new Date(a.startsAt).getTime() : Infinity;
      const bTime = b.startsAt ? new Date(b.startsAt).getTime() : Infinity;
      return aTime - bTime;
    })
    .slice(0, input.limit);

  if (storedEvents.length >= input.limit) return mergeEvents(storedEvents,input.limit);

  const ticketmasterEvents = await loadTicketmasterEventLane({
    city: input.city,
    lat: input.lat,
    lng: input.lng,
    limit: input.limit,
    mode: input.mode,
  }).catch((error) => {
    if (!storedEvents.length) throw error;
    return [];
  });
  return mergeEvents([...storedEvents, ...ticketmasterEvents],input.limit);
}

async function loadTicketmasterEventLane(input: {
  country?: string;
  topic?: string;
  radius?: number;
  city: string;
  lat?: number;
  lng?: number;
  limit: number;
  mode?: string;
}): Promise<FeedCard[]> {
  if (Deno.env.get("TICKETMASTER_DISCOVERY_ENABLED") !== "true") return [];
  const key = Deno.env.get("TICKETMASTER_API_KEY");
  if (!key) throw new Error("Ticket listings unavailable");

  const url = new URL("https://app.ticketmaster.com/discovery/v2/events.json");
  const dateWindow = ticketmasterDateWindow(input.mode);
  url.searchParams.set("apikey", key);
  url.searchParams.set("size", "100");
  url.searchParams.set("sort", "date,asc");
  url.searchParams.set("countryCode", input.country || "CA");
  url.searchParams.set("startDateTime", dateWindow.startDateTime);
  url.searchParams.set("endDateTime", dateWindow.endDateTime);
  if (Number.isFinite(input.lat) && Number.isFinite(input.lng)) {
    for (const [key, value] of Object.entries(eventArea(input.lat!, input.lng!, input.radius))) {
      url.searchParams.set(key, value);
    }
  } else {
    url.searchParams.set("city", ticketmasterCity(input.city));
  }

  if (input.topic?.startsWith('@')) url.searchParams.set('classificationName', input.topic.slice(1));
  else if (input.topic && input.topic !== "*") url.searchParams.set('keyword', input.topic);
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!response?.ok) throw new Error('Event provider unavailable');

  const payload = await response.json();
  const seen = new Set<string>();
  const local: FeedCard[] = (payload?._embedded?.events || [])
    .filter((event: any) => {
      const country = event._embedded?.venues?.[0]?.country?.countryCode;
      if (country !== (input.country || 'CA')) return false;
      if (/premier league|efl championship/i.test(event.name) || event.classifications?.some((c:any)=>
        /soccer/i.test(c.genre?.name) && input.country==='GB')) return false;
      if (!event.id || seen.has(event.id) || !event.url?.startsWith('https://')) return false;
      if (['cancelled', 'canceled', 'postponed'].includes(event.dates?.status?.code)) return false;
      seen.add(event.id);
      return true;
    })
    .map((event: any) =>
      normalizeTicketmasterCard(event, ticketmasterCity(input.city), input.country),
    )
    .filter((event: FeedCard) => {
      if (event.endsAt) return Date.parse(event.endsAt) > Date.now();
      if (!event.startsAt) return false;
      return event.startsAt.length===10 || Date.parse(event.startsAt)>Date.now();
    })
    .filter(
      (event: FeedCard) =>
        !/combo ticket|weekend pass|parking|add-on|package/i.test(event.title),
    )
    .slice(0, input.limit);
  if (local.length >= 10 || input.radius || input.lat == null || input.lng == null) return local;
  const nearby = await loadTicketmasterEventLane({ ...input, radius: 120 }).catch((error) => {
    if (!local.length) throw error;
    return [];
  });
  return [...new Map([...local, ...nearby].map(item => [item.id, item])).values()].slice(0, input.limit);
}

// Share only public event listings for the same search in this worker.
// Recheck event expiry on every response below. Never memoise failures.
const eventSearches = new Map<string, { until: number; listings: Promise<FeedCard[]> }>();
function sharedEvents(input: Parameters<typeof loadTicketmasterEventLane>[0]) {
  const key = JSON.stringify(input);
  const hit = eventSearches.get(key);
  if (hit && hit.until > Date.now()) return hit.listings;
  if (eventSearches.size >= 48) eventSearches.delete(eventSearches.keys().next().value!);
  const listings = loadTicketmasterEventLane(input);
  eventSearches.set(key, { until: Date.now() + 120000, listings });
  function forget() {
    if (eventSearches.get(key)?.listings === listings) eventSearches.delete(key);
  }
  listings.then(rows => { if (!rows.length) forget(); }, forget);
  return listings;
}

async function loadPlaceLane(input: {
  supabase: ReturnType<typeof getSupabaseAdmin>;
  city: string;
  lat?: number;
  lng?: number;
  limit: number;
}) {
  const hasCoordinates =
    Number.isFinite(input.lat) && Number.isFinite(input.lng);
  if (hasCoordinates || input.city !== "Markham") {
    const cityRecord = normalizeCityName(input.city || "GTA");
    const { data, error } = hasCoordinates
      ? await input.supabase.rpc("search_gta_nearby_entities", {
          p_lat: Number(input.lat),
          p_lng: Number(input.lng),
          p_radius_meters: 30000,
          p_entity_type: "place",
          p_category: null,
          p_limit: input.limit,
        })
      : await input.supabase.rpc("search_gta_region_entities", {
          p_city:
            cityRecord?.coverageLevel === "municipality"
              ? cityRecord.name
              : null,
          p_entity_type: "place",
          p_category: null,
          p_limit: input.limit,
        });
    if (error) throw error;
    return (data || []).map(normalizeEntityPlaceCard).slice(0, input.limit);
  }

  const categories = [
    "restaurant",
    "cafe",
    "bar",
    "pub",
    "park",
    "trail",
    "library",
  ];
  const placeCity = input.city || "Markham";
  const rows: any[] = [];
  for (const category of categories) {
    const { data, error } = await input.supabase.rpc("search_ontario_places", {
      p_query: null,
      p_city: placeCity,
      p_lat: input.lat ?? null,
      p_lng: input.lng ?? null,
      p_radius_meters: 30000,
      p_category: category,
      p_limit: Math.max(4, Math.ceil(input.limit / 2)),
    });
    if (error) throw error;
    rows.push(...(data || []));
  }

  return Array.from(new Map(rows.map((place) => [place.id, place])).values())
    .sort((a: any, b: any) => {
      const scoreDelta = scorePlace(b) - scorePlace(a);
      if (scoreDelta !== 0) return scoreDelta;
      return Number(a.distance_meters || 0) - Number(b.distance_meters || 0);
    })
    .slice(0, input.limit)
    .map(normalizePlaceCard);
}

async function loadNewsLane(input: {
  supabase: ReturnType<typeof getSupabaseAdmin>;
  city: string;
  limit: number;
}) {
  const { data, error } = await input.supabase
    .from("news")
    .select("id,title,tag,image_url,city,published_at")
    .or(`city.eq.${input.city},city.eq.Global,city.eq.Ontario`)
    .order("published_at", { ascending: false })
    .limit(input.limit);

  if (error) {
    console.warn("discover-feed news lane skipped:", error.message);
    return [];
  }

  return (data || []).map(
    (item: any) =>
      ({
        id: cleanText(item.id || item.published_at || item.title),
        type: "news",
        title: cleanText(item.title, "GTA entertainment update"),
        subtitle: cleanText(item.tag || item.city || "Entertainment"),
        city: cleanText(item.city || "Greater Toronto Area"),
        imageUrl:
          cleanText(item.image_url) || fallbackImageFor("news", item.tag),
        statusLabel: item.published_at ? "Updated today" : "GTA news",
        actionLabel: "Read",
        source: "echoo-news",
        category: cleanText(item.tag || "news"),
      }) satisfies FeedCard,
  );
}

Deno.serve(async (req) => {
  const { requireMobileAccess } = await import('../_shared/mobile-access.ts');
  const blocked = await requireMobileAccess(req);
  if (blocked) return blocked;
  const startedAt = Date.now();
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "GET" && req.method !== "POST") {
    return jsonResponse(
      { data: null, error: "Method not allowed", meta: {} },
      405,
    );
  }

  try {
    const url = new URL(req.url);
    const body =
      req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const payload: FeedPayload = {
      city: cleanText(body.city ?? url.searchParams.get("city"), "GTA"),
      lat: optionalNumber(body.lat ?? url.searchParams.get("lat")),
      lng: optionalNumber(body.lng ?? url.searchParams.get("lng")),
      limit: optionalNumber(body.limit ?? url.searchParams.get("limit")),
      mode: cleanText(body.mode ?? url.searchParams.get("mode"), "ontario"),
    };

    const supabase = getSupabaseAdmin();
    const limit = Math.min(clampLimit(payload.limit), 12);
    const market = discoveryMarket(body.market);
    if (body.market !== undefined && !market) return jsonResponse({ error: "Invalid area" }, 422);
    const city = market?.name || payload.city || "GTA";
    const topic = cleanText(body.topic).slice(0, 80);
    if (market || topic || body.discovery === true) {
      const area = market || normalizeCityName(city);
      if (!area) return jsonResponse({ error: "Invalid area" }, 422);
      const country = market?.country || "CA";
      const params = { city, lat: area.lat, lng: area.lng, country, limit: 80 };
      const activity = cleanText(body.activity);
      const tagged: FeedCard[] = topic && /^[a-z0-9-]{1,80}$/.test(activity)
        ? ((await supabase.rpc('discovery_tagged_nearby', {
            p_tag: activity, p_country: country, p_lat: area.lat, p_lng: area.lng, p_events: true
          })).data || []).map((row: any) => ({ ...normalizeEventCard(row), activityId: activity }))
        : [];
      const now = Date.now();
      const window = /^this weekend|tonight|today$/.test(body.when) ? body.when : '';
      const range = ticketmasterDateWindow(window);
      let failed = false;
      const [live, community] = await Promise.all([
        sharedEvents({ ...params, topic, mode:window }).catch(() => {
          failed = true;
          return [] as FeedCard[];
        }),
        publicEvents(supabase,country,area.lat,area.lng,now-86400000,Date.parse(range.endDateTime),120).catch(()=>[])
      ]);
      // Only explicit reviewed tags bypass the client's activity evidence test.
      const candidates: FeedCard[] = [...tagged,...live,...community];
      const active = candidates.filter(e=>e.startsAt &&
        (e.endsAt ? Date.parse(e.endsAt)>now : e.startsAt.length===10 || Date.parse(e.startsAt)>now));
      const local = active.filter(e=>e.distanceMeters==null || e.distanceMeters<=35000);
      const visible = local.length >= 10 && !topic ? local : active;
      const merged = mergeEvents(visible,visible.length);
      const events = merged.sort((a,b)=>Number((a.distanceMeters||0)>35000)-Number((b.distanceMeters||0)>35000))
        .slice(0,topic?200:80);
      await measure(supabase,country,city,'events-'+(/^[a-z0-9-]{1,80}$/.test(activity)?activity:'all'),
        events,failed,startedAt,visible.length-merged.length,candidates.length-active.length).catch(()=>{});
      if (failed && !events.length) throw new Error('Events temporarily unavailable');
      return jsonResponse(envelope({
        location: { city, country, province: area.provinceName },
        generatedAt: new Date().toISOString(),
        lanes: [{ id: 'shows-tickets', title: 'Shows near ' + city, label: 'Tickets', cards: events }],
      }, { durationMs: Date.now() - startedAt, source: 'discovery', partial:failed }));
    }
    const hasGps = Number.isFinite(payload.lat) && Number.isFinite(payload.lng);

    const [events, places, news] = await Promise.all([
      loadEventLane({
        supabase,
        city,
        lat: payload.lat ?? normalizeCityName(city)?.lat,
        lng: payload.lng ?? normalizeCityName(city)?.lng,
        limit,
        mode: payload.mode,
      }),
      loadPlaceLane({
        supabase,
        city,
        lat: payload.lat,
        lng: payload.lng,
        limit,
      }),
      loadNewsLane({ supabase, city, limit: Math.min(limit, 6) }),
    ]);

    const lanes: FeedLane[] = [
      {
        id: "shows-tickets",
        title: hasGps ? `Shows near you` : "GTA shows",
        label: events.some((event: { statusLabel?: string }) => event.statusLabel === "Tonight")
          ? "Tonight"
          : "Selling now",
        cards: events,
      },
      {
        id: "trending-places",
        title: hasGps ? `Places near you` : "Trending GTA places",
        label: hasGps ? "Near you" : "GTA pick",
        cards: places,
      },
      {
        id: "entertainment-news",
        title: "Entertainment news",
        label: news.length ? "Updated today" : "Coming soon",
        cards: news,
      },
    ];

    await logLocationEvent(supabase, {
      functionName: "discover-feed",
      eventType: Date.now() - startedAt > 750 ? "slow_feed" : "feed",
      durationMs: Date.now() - startedAt,
      countryCode: "CA",
      adminArea1: "ON",
      city,
      request: {
        city,
        hasGps,
        mode: payload.mode,
        limit,
      },
      responseSummary: {
        lanes: lanes.length,
        cards: lanes.reduce((sum, lane) => sum + lane.cards.length, 0),
      },
    });

    return jsonResponse(
      envelope(
        {
          location: {
            mode: hasGps ? "gps" : "ontario",
            city,
            country: "CA",
            province: "Ontario",
            radiusMeters: hasGps ? 30000 : null,
          },
          generatedAt: new Date().toISOString(),
          lanes,
        },
        {
          durationMs: Date.now() - startedAt,
          phase: "phase4b-live-ontario-feed",
          source: "echoo-retrieval",
        },
      ),
    );
  } catch (err) {
    const message = errorMessage(err, "Unknown Discover feed error");
    return jsonResponse({ data: null, error: message, meta: {} }, 500);
  }
});
