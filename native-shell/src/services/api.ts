import type {
  CinemaRails,
  DiscoveryCard,
  DiscoveryFeed,
  DiscoveryLane,
  DiscoveryIntent,
  EchooLocation,
  SearchArea,
  MovieItem,
  PlaceDetail,
  QuickPlan,
  QuickPlanStop,
  Ticket,
  TicketSaleItem,
} from '@/src/models';
import { echooConfig, supabase } from '@/src/services/supabase';
import { manualMunicipalityLocation } from '@/src/services/location';
import { subscriptionRequired } from './subscription-events';
import { assertOnline, assertRequestActive, runRequest } from './request';

export class EchooApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string
  ) {
    super(message);
    this.name = 'EchooApiError';
  }
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const numberOrNull = (value: unknown) => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export async function edgeRequest<T>(
  name: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; query?: Record<string, string>; signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<T> {
  return runRequest(async signal => {
    assertOnline();
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    assertRequestActive(signal);
    const url = new URL(`${echooConfig.supabaseUrl}/functions/v1/${name}`);
    for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value);

    const response = await fetch(url.toString(), {
      method: options.method ?? 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: echooConfig.supabaseAnonKey,
        Authorization: `Bearer ${data.session?.access_token ?? echooConfig.supabaseAnonKey}`,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal,
    });
    const payload = await response.json().catch(() => null);
    assertRequestActive(signal);
    if (response.status === 402 && payload?.code === 'subscription_required') subscriptionRequired();
    if (!response.ok || payload?.error) {
      throw new EchooApiError(
        text(payload?.error) || `Echoo could not complete that request (${response.status}).`,
        response.status,
        text(payload?.code) || undefined
      );
    }
    return payload as T;
  }, { signal: options.signal, timeoutMs: options.timeoutMs ?? (['quick-plan', 'plan-engine', 'companion-plan'].includes(name) ? 65000 : 30000) });
}

export function mapCard(value: Record<string, unknown>): DiscoveryCard | null {
  const id = text(value.id) || text(value.place_id) || text(value.google_place_id);
  const title = text(value.title) || text(value.name);
  if (!id || !title) return null;

  const rawImage = value.image;
  const imageUrl =
    rawImage && typeof rawImage === 'object' ? text((rawImage as Record<string, unknown>).url) : text(rawImage);
  const imageAlt =
    rawImage && typeof rawImage === 'object' ? text((rawImage as Record<string, unknown>).alt) : '';
  const rawCommunity = value.community;
  const rawPlacement = value.placement;

  return {
    id,
    firstSeen: text(value.firstSeen),
    opened: text(value.opened),
    sourceLink: text(value.sourceLink),
    trending: value.trending===true,
    popular: value.popular===true,
    gallery: Array.isArray(value.gallery) ? value.gallery.filter(photo => typeof photo?.url === 'string' &&
      photo.url.startsWith('https://') && photo.source === 'google_places').slice(0, 3) : [],
    providerRatingCount: numberOrNull(value.providerRatingCount) ?? undefined,
    weekdayHours: Array.isArray(value.weekdayHours) ? value.weekdayHours.filter(h => typeof h === 'string').slice(0, 7) : [],
    providerRating: numberOrNull(value.providerRating) ?? undefined,
    priceLevel: text(value.priceLevel),
    activitySummary: text(value.activitySummary),
    minPrice: numberOrNull(value.minPrice) ?? undefined,
    maxPrice: numberOrNull(value.maxPrice) ?? undefined,
    endsAt: text(value.endsAt),
    phone: text(value.phone),
    website: text(value.website),
    bookingUrl: text(value.bookingUrl),
    openNow: typeof value.openNow === 'boolean' ? value.openNow : undefined,
    closesAt: text(value.closesAt),
    checkedAt: numberOrNull(value.checkedAt) ?? undefined,
    utcOffset: numberOrNull(value.utcOffset) ?? undefined,
    region: text(value.region) || undefined,
    country: value.country === 'GB' || value.country === 'US' ? value.country : 'CA',
    canonicalId: text(value.canonicalId) || text(value.canonical_id) || null,
    source: text(value.source) || 'echoo',
    type: value.type === 'event' ? 'event' : 'place',
    title,
    category: text(value.category) || 'place',
    description: text(value.description),
    city: text(value.city),
    address: text(value.address) || null,
    latitude: numberOrNull(value.latitude ?? value.lat),
    longitude: numberOrNull(value.longitude ?? value.lng),
    distanceMeters: numberOrNull(value.distanceMeters ?? value.distance_meters),
    startsAt: text(value.startsAt) || text(value.starts_at) || null,
    image: imageUrl
      ? {
          url: imageUrl,
          alt: imageAlt || title,
          authors: (rawImage as DiscoveryCard['image'])?.authors,
          source:
            rawImage && typeof rawImage === 'object'
              ? text((rawImage as Record<string, unknown>).source) || undefined
              : undefined,
        }
      : null,
    features: Array.isArray(value.features)
      ? value.features.filter((item): item is string => typeof item === 'string')
      : [],
    community:
      rawCommunity && typeof rawCommunity === 'object'
        ? {
            ratingAverage: numberOrNull((rawCommunity as Record<string, unknown>).ratingAverage),
            ratingCount: Number((rawCommunity as Record<string, unknown>).ratingCount ?? 0),
            verifiedVisitCount: Number((rawCommunity as Record<string, unknown>).verifiedVisitCount ?? 0),
            saveCount: Number((rawCommunity as Record<string, unknown>).saveCount ?? 0),
            hotScore: Number((rawCommunity as Record<string, unknown>).hotScore ?? 0),
            isHot: Boolean((rawCommunity as Record<string, unknown>).isHot),
          }
        : null,
    placement:
      rawPlacement && typeof rawPlacement === 'object'
        ? {
            label: text((rawPlacement as Record<string, unknown>).label),
            sponsored: Boolean((rawPlacement as Record<string, unknown>).sponsored),
          }
        : null,
  };
}

function mapLane(value: unknown, city:string): DiscoveryLane {
  const lane = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const pagination =
    lane.pagination && typeof lane.pagination === 'object'
      ? (lane.pagination as Record<string, unknown>)
      : {};
  return {
    items: Array.isArray(lane.items)
      ? lane.items
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
          .map(item => mapCard({...item, city: text(item.city) || city}))
          .filter((item): item is DiscoveryCard => item !== null)
      : [],
    nextCursor: text(pagination.nextCursor) || null,
    hasMore: Boolean(pagination.hasMore),
  };
}

export async function getDiscovery(
  input: {
    intent: DiscoveryIntent;
    query: string;
    location: EchooLocation;
    activity?: string;
    expandNearby?: boolean;
    mapArea?: SearchArea;
    cultureSlug?: string;
    preferenceFeatureSlugs?: string[];
    cursor?: string;
  },
  signal?: AbortSignal
): Promise<DiscoveryFeed> {
  const isGps = input.location.mode === 'gps';
  const manual = isGps ? null : input.location.market ? input.location : manualMunicipalityLocation(input.location.city);
  if (!isGps && !manual) throw new EchooApiError('Select a listed city, not a region heading.', 422, 'invalid_city');
  const selected = input.location.market ?? manual?.market;
  const payload = await edgeRequest<Record<string, unknown>>('explore-search', {
    body: {
      version: 2,
      intent: input.intent,
      query: input.query,
      cultureSlug: input.cultureSlug || undefined,
      // A panned rectangle is a browsing request, never a GPS fix.
      market: input.mapArea && selected ? {
        ...selected,
        lat: (input.mapArea.south + input.mapArea.north) / 2,
        lng: (input.mapArea.west + input.mapArea.east) / 2,
      } : selected,
      mapArea: input.mapArea,
      activity: input.activity,
      expandNearby: input.expandNearby,
      city: manual?.city ?? input.location.city,
      lat: isGps && !input.mapArea ? input.location.latitude : undefined,
      lng: isGps && !input.mapArea ? input.location.longitude : undefined,
      radiusMeters:
        isGps && !input.mapArea && input.location.latitude !== undefined && input.location.longitude !== undefined ? 100000 : undefined,
      preferenceFeatureSlugs: input.preferenceFeatureSlugs ?? [],
      includeLiveFallback: true,
      limit: 20,
      cursor: input.cursor,
    },
    signal,
  });

  if (!payload || (payload.supported !== false && (!payload.all || !payload.nearby || !payload.recommended))) {
    throw new EchooApiError('Discovery is unavailable. The service returned an incompatible response. Please try again later.', 503, 'incompatible_discovery');
  }

  const rawLocation =
    payload.location && typeof payload.location === 'object'
      ? (payload.location as Record<string, unknown>)
      : {};
  if (input.mapArea && payload.supported !== false && rawLocation.scope !== 'map_area') {
    throw new EchooApiError('Area search is unavailable. Return to the city results to keep exploring.', 503, 'missing_map_search');
  }
  if (selected && payload.supported !== false &&
      (rawLocation.country !== selected.country || rawLocation.city !== selected.name)) {
    throw new EchooApiError('We could not verify results for this location. Please try again later.', 503, 'market_mismatch');
  }
  const rawIntent =
    payload.intent && typeof payload.intent === 'object'
      ? (payload.intent as Record<string, unknown>)
      : {};

  const resultCity = input.mapArea ? '' : text(rawLocation.city) || input.location.city;
  const alternatives = (payload.meta as {mapAlternates?: Record<string, Record<string, unknown>>})?.mapAlternates;
  const mapAlternates: Record<string, DiscoveryCard> = {};
  for (const [id, raw] of Object.entries(alternatives ?? {})) {
    if (!id.startsWith('google:') || raw?.source !== 'openstreetmap') continue;
    const card = mapCard(raw);
    if (card && card.country === (selected?.country ?? 'CA')) mapAlternates[id] = card;
  }

  return {
    mapAlternates,
    weather: (payload.meta as {weather?:DiscoveryFeed['weather']}|undefined)?.weather,
    understanding: payload.understanding as DiscoveryFeed["understanding"],
    liveSearch: (payload.meta as { liveSearch?: DiscoveryFeed["liveSearch"] } | undefined)?.liveSearch,
    supported: payload.supported !== false,
    reason: text(payload.reason) || undefined,
    location: {
      mode: input.location.mode,
      market: selected,
      city: text(rawLocation.city) || input.location.city,
      label: text(rawLocation.label) || input.location.label,
      latitude: input.location.latitude,
      longitude: input.location.longitude,
      accuracyMeters: input.location.accuracyMeters,
    },
    intent: {
      id: text(rawIntent.id) || input.intent,
      label: text(rawIntent.label) || input.intent,
    },
    nearby: mapLane(payload.nearby, resultCity),
    recommended: mapLane(payload.recommended, resultCity),
    all: mapLane(payload.all, resultCity),
  };
}

export async function resolveLocationContext(
  input: { city?: string; latitude?: number; longitude?: number; accuracyMeters?: number },
  signal?: AbortSignal
) {
  return edgeRequest<{
    supported: boolean;
    reason?: string;
    message?: string;
    market?: EchooLocation['market'];
    municipality?: string | null;
    label?: string;
    accuracyMeters?: number | null;
  }>('location-context', {
    body: {
      city: input.city,
      lat: input.latitude,
      lng: input.longitude,
      accuracyMeters: input.accuracyMeters,
    },
    signal,
  });
}

export async function getPlaceDetail(id: string, signal?: AbortSignal): Promise<PlaceDetail> {
  const response = await edgeRequest<{ data: PlaceDetail }>('place-detail', {
    method: 'GET',
    query: { id },
    signal,
  });
  return response.data;
}

export type QuickPlanStopCount = 1 | 2 | 3;
export type QuickPlanBudgetStyle = 'value' | 'balanced' | 'elevated';

export interface QuickPlanProfileInput {
  interests?: string[];
  eventStyles?: string[];
  audiences?: string[];
  motivations?: string[];
  budget?: string;
  energy?: string;
  city?: string;
}

const budgetStyleFromProfile = (budget?: string): QuickPlanBudgetStyle => {
  if (budget === '$') return 'value';
  if (budget === '$$$') return 'elevated';
  return 'balanced';
};

// Guard the rendered plan the same way the backend does: real named stops with
// coordinates, no duplicates, nothing outside 1–3 stops.
export function normalizeQuickPlan(plan: QuickPlan, anchorId: string): QuickPlan {
  const seen = new Set<string>();
  const stops = (Array.isArray(plan?.stops) ? plan.stops : [])
    .filter(
      (stop): stop is QuickPlanStop =>
        Boolean(stop) &&
        typeof stop.id === 'string' &&
        stop.id.length > 0 &&
        typeof stop.name === 'string' &&
        stop.name.trim().length > 0 &&
        Number.isFinite(stop.latitude) &&
        Math.abs(stop.latitude) <= 90 &&
        Number.isFinite(stop.longitude) && Math.abs(stop.longitude) <= 180
    )
    .filter((stop) => {
      if (seen.has(stop.id)) return false;
      seen.add(stop.id);
      return true;
    })
    .slice(0, 3);
  // The server may promote a live anchor into canonical inventory and respond
  // with its permanent UUID; treat the server's anchor id as authoritative.
  const sentAnchorId = anchorId;
  const serverAnchorId = typeof plan?.anchorId === 'string' ? plan.anchorId : '';
  const effectiveAnchorId = stops.some((stop) => stop.id === sentAnchorId) ? sentAnchorId : serverAnchorId;
  if (!stops.length || !effectiveAnchorId || !stops.some((stop) => stop.id === effectiveAnchorId)) {
    throw new EchooApiError('Echoo returned a plan with no usable stops. Try again in a moment.', 502);
  }
  const knownCosts = stops.flatMap((stop) => {
    const cost = stop.costEstimate;
    return cost && Number.isFinite(cost.min) && Number.isFinite(cost.max) && cost.min >= 0 && cost.max >= cost.min ? [cost] : [];
  });
  return {
    ...plan,
    anchorId: effectiveAnchorId,
    stops: stops.map((stop) => ({ ...stop, isAnchor: stop.id === effectiveAnchorId })),
    stopCount: stops.length,
    budgetEstimate: knownCosts.length ? {
      min: knownCosts.reduce((sum, cost) => sum + cost.min, 0),
      max: knownCosts.reduce((sum, cost) => sum + cost.max, 0),
      currency: 'CAD', perPerson: true, knownCount: knownCosts.length, unknownCount: stops.length - knownCosts.length,
    } : null,
  };
}

export async function getQuickPlan(
  input: {
    anchor: DiscoveryCard;
    stopCount: QuickPlanStopCount;
    budgetStyle?: QuickPlanBudgetStyle;
    profile?: QuickPlanProfileInput;
    mood?: string;
    anchorPosition?: number;
    rotationKey?: string;
    recentPlaceIds?: string[];
  },
  signal?: AbortSignal
): Promise<QuickPlan> {
  const { anchor, profile } = input;
  if (!Number.isFinite(anchor.latitude) || !Number.isFinite(anchor.longitude)) {
    throw new EchooApiError('This place needs precise location data before Echoo can plan around it.', 422);
  }
  const anchorId = anchor.canonicalId || anchor.id;
  const response = await edgeRequest<{ plan: QuickPlan }>('quick-plan', {
    body: {
      anchor: {
        id: anchorId,
        name: anchor.title,
        category: anchor.category,
        city: anchor.city,
        address: anchor.address,
        latitude: anchor.latitude,
        longitude: anchor.longitude,
        imageUrl: anchor.image?.url,
      },
      stopCount: input.stopCount,
      budgetStyle: input.budgetStyle ?? budgetStyleFromProfile(profile?.budget),
      mood: input.mood,
      anchorPosition: input.anchorPosition,
      rotationKey: input.rotationKey,
      recentPlaceIds: input.recentPlaceIds?.slice(-30),
      // Onboarding taste, not invented history. A completed member profile
      // still wins server-side; this carries guest preferences.
      profile: profile
        ? {
            interests: profile.interests ?? [],
            eventStyles: profile.eventStyles ?? [],
            audiences: profile.audiences ?? [],
            motivations: profile.motivations ?? [],
            budget: profile.budget ?? '$',
            energy: profile.energy ?? 'chill',
            city: profile.city,
          }
        : undefined,
      // Device clock, sanity-clamped server-side.
      now: new Date().toISOString(),
    },
    signal,
  });
  if (!response?.plan || !Array.isArray(response.plan.stops)) {
    throw new EchooApiError('Echoo returned a plan Echoo could not read. Try again in a moment.', 502);
  }
  return normalizeQuickPlan(response.plan, anchorId);
}

export async function askCompanion(
  input: { query: string; location: EchooLocation; previousPlan?: Record<string, unknown> | null },
  signal?: AbortSignal
) {
  return edgeRequest<Record<string, unknown>>('plan-engine', {
    body: {
      query: input.query,
      city: input.location.city,
      lat: input.location.latitude,
      lng: input.location.longitude,
      previousPlan: input.previousPlan ?? null,
    },
    signal,
  });
}

export async function getMyTickets(signal?: AbortSignal): Promise<Ticket[]> {
  const payload = await edgeRequest<{ tickets: Array<Record<string, unknown>> }>('my-tickets', {
    method: 'GET',
    signal,
  });
  return payload.tickets.map((ticket) => {
    const event =
      ticket.ticketed_events && typeof ticket.ticketed_events === 'object'
        ? (ticket.ticketed_events as Record<string, unknown>)
        : {};
    const tier =
      ticket.ticket_tiers && typeof ticket.ticket_tiers === 'object'
        ? (ticket.ticket_tiers as Record<string, unknown>)
        : {};
    return {
      id: text(ticket.id),
      ticketCode: text(ticket.display_code) || text(ticket.ticket_code) || text(ticket.code),
      status: ticket.checked_in_at ? 'used' : text(ticket.status) || 'confirmed',
      eventTitle: text(event.title),
      venueName: text(event.venue_name),
      city: text(event.city),
      startsAt: text(event.starts_at) || null,
      tierName: text(tier.name),
      imageUrl: text(event.image_url) || null,
    };
  });
}

export async function callLinkUp<T>(name: string, body: Record<string, unknown>, signal?: AbortSignal) {
  return edgeRequest<T>(name, { body, signal });
}

export async function getTicketsForSale(city: string, signal?: AbortSignal, market?: EchooLocation['market'], topic?: string, activity?: string, when?:string): Promise<TicketSaleItem[]> {
  if(!city.trim()&&!market)throw new Error('Select a city to see events.');
  market ??= manualMunicipalityLocation(city)?.market;
  const payload = await edgeRequest<{
    data?: {
      location?: { country?: string };
      lanes?: Array<{
        id: string;
        cards?: Array<Record<string, unknown>>;
      }>;
    };
  }>('discover-feed', {
    body: { city: market?.name || city, market, topic, activity, discovery:true, when, limit: 12 },
    signal,
  });
  if (market && payload?.data?.location?.country !== market.country) {
    throw new Error('Could not confirm the event location.');
  }
  const lane = payload?.data?.lanes?.find((l) => l.id === 'shows-tickets');
  if (!lane?.cards) throw new Error('Event listings are temporarily unavailable.');
  return lane.cards.map((card) => ({
    id: text(card.id),
    type: text(card.type) || 'event',
    title: text(card.title) || 'Live Event',
    subtitle: text(card.subtitle) || '',
    city: text(card.city) || market?.name || city,
    imageUrl: text(card.imageUrl) || '',
    statusLabel: text(card.statusLabel) || 'Selling now',
    actionLabel: text(card.actionLabel) || 'See tickets',
    detailUrl: /^event\.html\?id=/.test(text(card.detailUrl))
      ? 'https://echoocity.com/' + text(card.detailUrl)
      : /^https:\/\//i.test(text(card.detailUrl)) ? text(card.detailUrl) : '',
    source: text(card.source) || 'ticketmaster',
    startsAt: text(card.startsAt) || null,
    activityId: text(card.activityId),
    latitude: numberOrNull(card.latitude) ?? undefined,
    longitude: numberOrNull(card.longitude) ?? undefined,
    endsAt: text(card.endsAt),
    venueTimeZone: text(card.venueTimeZone),
    minPrice: numberOrNull(card.minPrice) ?? undefined,
    maxPrice: numberOrNull(card.maxPrice) ?? undefined,
    distanceMeters: numberOrNull(card.distanceMeters) ?? undefined,
    priceLabel: text(card.priceLabel) || 'See tickets',
    category: text(card.category) || 'Live Event',
  }));
}

export async function getMoviesFeed(signal?: AbortSignal): Promise<CinemaRails> {
  const payload = await edgeRequest<{
    rails?: Record<
      string,
      { label: string; eyebrow: string; movies: Array<Record<string, unknown>> }
    >;
  }>('movies-feed', {
    method: 'GET',
    query: { rails: 'all', limit: '12' },
    signal,
  });

  const rails = payload.rails || {};
  const normalizeMovies = (raw: Array<Record<string, unknown>> = []): MovieItem[] =>
    raw.map((m) => ({
      tmdb_id: Number(m.tmdb_id) || 0,
      title: text(m.title) || 'Movie',
      overview: text(m.overview),
      curated_copy: text(m.curated_copy) || null,
      curated_mood: text(m.curated_mood) || null,
      poster_url: text(m.poster_url) || null,
      backdrop_url: text(m.backdrop_url) || null,
      trailer_youtube_id: text(m.trailer_youtube_id) || null,
      has_trailer: Boolean(m.has_trailer || m.trailer_youtube_id),
      release_date: text(m.release_date) || null,
      year: text(m.year) || null,
      vote_average: numberOrNull(m.vote_average),
      vote_count: Number(m.vote_count) || 0,
      genres: Array.isArray(m.genres) ? m.genres.map((g) => text(g)).filter(Boolean) : [],
      runtime_minutes: numberOrNull(m.runtime_minutes),
      certification: text(m.certification) || null,
      status: text(m.status) || undefined,
      is_date_night_pick: Boolean(m.is_date_night_pick),
    }));

  return {
    now_playing: rails.now_playing
      ? {
          label: text(rails.now_playing.label) || 'Now Playing',
          eyebrow: text(rails.now_playing.eyebrow) || 'In theatres tonight',
          movies: normalizeMovies(rails.now_playing.movies),
        }
      : undefined,
    upcoming: rails.upcoming
      ? {
          label: text(rails.upcoming.label) || 'Coming Soon',
          eyebrow: text(rails.upcoming.eyebrow) || 'On the horizon',
          movies: normalizeMovies(rails.upcoming.movies),
        }
      : undefined,
    trending: rails.trending
      ? {
          label: text(rails.trending.label) || 'Trending',
          eyebrow: text(rails.trending.eyebrow) || 'What people are watching',
          movies: normalizeMovies(rails.trending.movies),
        }
      : undefined,
    date_night: rails.date_night
      ? {
          label: text(rails.date_night.label) || 'Date-Night Picks',
          eyebrow: text(rails.date_night.eyebrow) || 'Worth planning around',
          movies: normalizeMovies(rails.date_night.movies),
        }
      : undefined,
  };
}
