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
    end.setHours(end.getHours() + 18);
  } else if (/weekend/i.test(mode)) {
    const day = end.getDay();
    const daysUntilMonday = (8 - day) % 7 || 7;
    end.setDate(end.getDate() + daysUntilMonday);
    end.setHours(8, 0, 0, 0);
  } else {
    end.setDate(end.getDate() + 14);
  }
  const toApiDate = (date: Date) =>
    date.toISOString().replace(/\.\d{3}Z$/, "Z");
  return { startDateTime: toApiDate(now), endDateTime: toApiDate(end) };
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
    subtitle: cleanText(metadata.venue_name || item.description || item.city),
    city: cleanText(item.city, "Greater Toronto Area"),
    imageUrl: cleanText(item.image_url) || fallbackImageFor("event", category),
    statusLabel: isToday(startsAt) ? "Tonight" : formatDateLabel(startsAt),
    actionLabel: metadata.ticket_url ? "See tickets" : "Open",
    detailUrl:
      metadata.ticket_url ||
      `event.html?id=${encodeURIComponent(cleanText(item.entity_id || item.id))}`,
    source: cleanText(item.source_provider || "echoo"),
    startsAt,
    priceLabel: cleanText(metadata.price_label),
    category,
    distanceMeters: optionalNumber(item.distance_meters),
    score: optionalNumber(item.rank_score || item.popularity_score),
  };
}

function ticketPrice(price: { min?: number; max?: number; currency?: string } | undefined, country: string) {
  if (typeof price?.min !== 'number' || !Number.isFinite(price.min)) return 'See tickets';
  const currency = price.currency || (country === 'GB' ? 'GBP' : 'CAD');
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
  const category = cleanText(
    event?.classifications?.[0]?.segment?.name ||
      event?.classifications?.[0]?.genre?.name ||
      "event",
  );
  return {
    id: cleanText(event.id || event.url || event.name),
    type: "event",
    title: cleanText(event.name, "Live event"),
    subtitle: cleanText(venue.name || event.info || city),
    city: cleanText(venue?.city?.name || city || "Greater Toronto Area"),
    imageUrl: cleanText(image?.url) || fallbackImageFor("event", category),
    statusLabel: isToday(startsAt) ? "Tonight" : formatDateLabel(startsAt),
    actionLabel: "See tickets",
    detailUrl: cleanText(event.url),
    source: "ticketmaster",
    startsAt,
    priceLabel: ticketPrice(price, country),
    category,
    distanceMeters: optionalNumber(event.distance),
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
  if (error) throw error;

  const storedEvents = (data || [])
    .map(normalizeEventCard)
    .filter((card: FeedCard) => {
      if (!card.startsAt) return true;
      return (
        new Date(card.startsAt).getTime() >= Date.now() - 1000 * 60 * 60 * 3
      );
    })
    .sort((a: FeedCard, b: FeedCard) => {
      const aTime = a.startsAt ? new Date(a.startsAt).getTime() : Infinity;
      const bTime = b.startsAt ? new Date(b.startsAt).getTime() : Infinity;
      return aTime - bTime;
    })
    .slice(0, input.limit);

  if (storedEvents.length >= Math.min(3, input.limit)) return storedEvents;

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
  const merged = [...storedEvents, ...ticketmasterEvents];
  return Array.from(new Map(merged.map((event) => [event.id, event])).values())
    .sort((a: FeedCard, b: FeedCard) => {
      const aTime = a.startsAt ? new Date(a.startsAt).getTime() : Infinity;
      const bTime = b.startsAt ? new Date(b.startsAt).getTime() : Infinity;
      return aTime - bTime;
    })
    .slice(0, input.limit);
}

async function loadTicketmasterEventLane(input: {
  country?: string;
  city: string;
  lat?: number;
  lng?: number;
  limit: number;
  mode?: string;
}) {
  const key = Deno.env.get("TICKETMASTER_API_KEY");
  if (!key) throw new Error("Ticket listings unavailable");

  const url = new URL("https://app.ticketmaster.com/discovery/v2/events.json");
  const dateWindow = ticketmasterDateWindow(input.mode);
  url.searchParams.set("apikey", key);
  url.searchParams.set("size", String(Math.min(Math.max(input.limit, 6), 20)));
  url.searchParams.set("sort", "date,asc");
  url.searchParams.set("countryCode", input.country || "CA");
  url.searchParams.set("startDateTime", dateWindow.startDateTime);
  url.searchParams.set("endDateTime", dateWindow.endDateTime);
  if (Number.isFinite(input.lat) && Number.isFinite(input.lng)) {
    url.searchParams.set("latlong", `${input.lat},${input.lng}`);
    url.searchParams.set("radius", "35");
    url.searchParams.set("unit", "km");
  } else {
    url.searchParams.set("city", ticketmasterCity(input.city));
  }

  const response = await fetch(url, { signal: AbortSignal.timeout(7000) }).catch(() => null);
  if (!response?.ok) throw new Error('Event provider unavailable');

  const payload = await response.json();
  const seen = new Set<string>();
  return (payload?._embedded?.events || [])
    .filter((event: any) => {
      const country = event._embedded?.venues?.[0]?.country?.countryCode;
      if (country && country !== (input.country || 'CA')) return false;
      if (!event.id || seen.has(event.id) || !event.url?.startsWith('https://')) return false;
      if (['cancelled', 'canceled', 'postponed'].includes(event.dates?.status?.code)) return false;
      seen.add(event.id);
      return true;
    })
    .map((event: any) =>
      normalizeTicketmasterCard(event, ticketmasterCity(input.city), input.country),
    )
    .filter((event: FeedCard) => {
      if (!event.startsAt) return true;
      return (
        new Date(event.startsAt).getTime() >= Date.now() - 1000 * 60 * 60 * 3
      );
    })
    .filter(
      (event: FeedCard) =>
        !/combo ticket|weekend pass|parking|add-on|package/i.test(event.title),
    )
    .slice(0, input.limit);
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
    if (market?.liveOnly) {
      const events = await loadTicketmasterEventLane({ city, lat: market.lat, lng: market.lng, country: market.country, limit });
      return jsonResponse(envelope({
        location: { city, country: market.country, province: market.provinceName },
        generatedAt: new Date().toISOString(),
        lanes: [{ id: 'shows-tickets', title: 'Shows near ' + city, label: 'Tickets', cards: events }],
      }, { durationMs: Date.now() - startedAt, source: 'ticketmaster' }));
    }
    const hasGps = Number.isFinite(payload.lat) && Number.isFinite(payload.lng);

    const [events, places, news] = await Promise.all([
      loadEventLane({
        supabase,
        city,
        lat: payload.lat,
        lng: payload.lng,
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
