import Svg, { Circle, Path } from 'react-native-svg';
import { AddToCalendar } from '@/src/calendar/shared';
import { cityEntry } from '@/src/calendar/model';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { ChevronDown, MapPin, Play, Star, X } from 'lucide-react-native';
import {
  FlatList,
  BackHandler,
  Keyboard,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppleScrollRail } from '@/src/components/apple-scroll-rail';
import { TrailerPlayer } from '@/src/components/trailer-player';
import { DiscoverSearch } from '@/src/components/discover-search';
import { PlaceShelf } from '@/src/components/place-shelf';
import { areaZone, readSearch, matchesPlace, matchesTicket } from '@/src/services/browse';
import { useAuth } from '@/src/providers/auth-provider';
import { DailyCover, DailyFlow, Shortcuts, useDaily, PlaceTools } from '@/src/components/daily-discovery';
import { localContext } from '@/src/services/discovery-daily';
import {
  CategoryGrid,
  ActivityList,
  Back,
  Budgets,
  ActivityDetails,
  useCatalog,
} from '@/src/components/activity-browser';
import { allEvents, activeEvent, matchesActivity, fitsBudget, type Budget } from '@/src/services/activities';
import { CulturePicker } from '@/src/components/culture-picker';
import { LocationPicker } from '@/src/components/location-picker';
import { EditorialPlaceCard } from '@/src/components/editorial-place-card';
import { PrimaryButton } from '@/src/components/primary-button';
import { ScreenLoading, ScreenMessage } from '@/src/components/screen-state';
import type { DiscoveryCard, MovieItem } from '@/src/models';
import { useCulture } from '@/src/providers/culture-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { alternateQuery } from '@/src/services/culture';
import { getDiscovery, getMoviesFeed, getTicketsForSale } from '@/src/services/api';
import {
  DISCOVER_CATEGORIES as CATEGORIES,
  filteredPlaces,
  rankSearch,
  showsTicketRail,
  ticketFitsLens,
} from '@/src/services/discover-categories';
import { discoveryQuery } from '@/src/services/discovery-query';
import { distanceText, hasPhoto, localFirst } from '@/src/services/place-presentation';
import { cachePlace } from '@/src/services/place-cache';
import { unsupportedLocationMessage } from '@/src/services/location';
import { Colors, Fonts, Spacing } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

function formatEventSchedule(startsAt: string | null, fallback: string, zone: string) {
  if (!startsAt) return fallback || 'Date to be announced';
  const hasTime = /T\d{2}:\d{2}/.test(startsAt);
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(startsAt);
  const date = hasTime
    ? new Date(startsAt)
    : dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(startsAt);
  if (!Number.isFinite(date.getTime())) return fallback || 'Date to be announced';

  const day = new Intl.DateTimeFormat(undefined, {
    timeZone: hasTime ? zone : undefined,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
  if (!hasTime) return day;

  const time = new Intl.DateTimeFormat(undefined, {
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  return `${day} · ${time}`;
}

export default function DiscoverScreen() {
  const router = useRouter();
  const { intent: requestedIntent, request } = useLocalSearchParams<{
    request?: string;
    intent?: string | string[];
  }>();
  const { location } = useEchooLocation();
  const { active: culture, clear } = useCulture();
  const [search, setSearch] = useState('');
  const incoming = Array.isArray(requestedIntent) ? requestedIntent[0] : requestedIntent;
  const initial = CATEGORIES.find((c) => c.key === incoming)?.key;
  const [intent, setIntent] = useState(initial ?? 'discover');
  const groups = useCatalog();
  const [parent, setParent] = useState('');
  const [tag, setTag] = useState('');
  const [filter, setFilter] = useState('');
  const [budget, setBudget] = useState<Budget>('Any');
  const group = groups.find((g) => g.id === parent);
  const activity =
    group?.id === 'events' && tag === allEvents.id ? allEvents : group?.activities.find((a) => a.id === tag);
  const choosing = !!group && !activity;
  const country = location.market?.country ?? 'CA';
  const activityQuery = activity && ((country === 'GB' ? activity.uk : activity.canada) || activity.query);
  const [playing, play] = useState<MovieItem | null>(null);
  const [locationOpen, setLocationOpen] = useState(false);
  const [cultureOpen, setCultureOpen] = useState(false);
  const list = useRef<FlatList<DiscoveryCard>>(null);
  const deferredSearch = search.trim().replace(/\s+/g, ' ');
  const home = !group && parent !== 'all' && !deferredSearch && intent === 'discover';
  const overview = home && !culture;
  const spec = deferredSearch ? readSearch(deferredSearch, location.city) : null;
  const showEvents = group
    ? !!activity?.topic
    : overview || (!spec && showsTicketRail(intent)) || !!spec?.when || !!spec?.free || !!spec?.eventsOnly;
  const [includeUnknown, setIncludeUnknown] = useState(false);
  const focused = useIsFocused();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!focused) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [deferredSearch, focused]);
  function select(key: string) {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    setIncludeUnknown(false);
    setSearch('');
    setIntent(key);
    setParent('');
    setTag('');
    setFilter('');
    setBudget('Any');
  }
  useEffect(() => {
    if (initial) select(initial);
  }, [initial, request]);

  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [location.label, culture?.slug]);
  const discovery = useInfiniteQuery({
    ...discoveryQuery(
      intent,
      activityQuery || spec?.provider || '',
      location,
      culture,
      undefined,
      parent === 'all' ? 'all-places' : activity?.id,
    ),
    enabled: !choosing && !activity?.eventsOnly && !spec?.eventsOnly,
    refetchInterval: focused && overview ? 900_000 : false,
  });

  const ticketsQuery = useQuery({
    enabled: showEvents,
    queryKey: [
      'tickets-for-sale',
      location.market,
      location.city,
      activity?.topic ?? '',
      activity?.id,
      spec?.when,
    ],
    queryFn: ({ signal }) =>
      getTicketsForSale(location.city, signal, location.market, activity?.topic, activity?.id, spec?.when),
    refetchInterval: focused ? 300_000 : false,
    staleTime: 120_000,
  });

  const { profile } = useAuth();
  const zone = areaZone(location);
  const tickets = (ticketsQuery.data ?? []).filter(
    (ticket) =>
      activeEvent(ticket, now, ticket.venueTimeZone || zone) &&
      (!activity || ticket.activityId === activity.id || matchesActivity(activity, ticket)) &&
      fitsBudget(ticket, budget) &&
      (!spec?.currency || spec.currency === (country === 'GB' ? '£' : '$')) &&
      ticketFitsLens(ticket, spec ? 'search' : intent, culture) &&
      (!spec || matchesTicket(ticket, spec, now, zone)),
  );
  const cinemaQuery = useQuery({
    enabled: overview,
    queryKey: ['movies-feed'],
    queryFn: ({ signal }) => getMoviesFeed(signal),
    staleTime: 120_000,
  });

  const cinemaMovies: MovieItem[] = [
    ...(cinemaQuery.data?.now_playing?.movies ?? []),
    ...(cinemaQuery.data?.date_night?.movies ?? []),
    ...(cinemaQuery.data?.trending?.movies ?? []),
  ].filter(
    (m, index, movies) =>
      Boolean(m.poster_url) &&
      movies.findIndex((other) => (other.tmdb_id || other.title) === (m.tmdb_id || m.title)) === index,
  );

  function openPlace(place: DiscoveryCard) {
    daily.remember(place);
    cachePlace(place);
    router.push({ pathname: '/place/[id]', params: { id: place.canonicalId || place.id } });
  }

  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const showLocationPin = !culture && width / fontScale >= 375;

  const isSearch = Boolean(deferredSearch);
  const feed = discovery.data?.pages[0];
  const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set());
  const onUnavailable = useCallback((url: string) => {
    setBroken((old) => (old.has(url) ? old : new Set([...old, url])));
  }, []);

  const context = useMemo(
    () => localContext(now, zone, feed?.weather),
    [Math.floor(now / 60000), zone, feed?.weather],
  );
  const dailyQuery = useQuery({
    queryKey: [
      'discovery-daily',
      context.day,
      context.query,
      location.city,
      location.market,
      location.latitude,
      location.longitude,
    ],
    enabled: overview && focused && !!feed?.supported,
    queryFn: ({ signal }) => getDiscovery({ intent: 'search', query: context.query, location }, signal),
    staleTime: 900000,
    retry: false,
  });
  const themeCards = overview ? (dailyQuery.data?.all.items ?? []) : [];
  const relevant = useCallback(
    (c: DiscoveryCard) =>
      (intent !== 'football' || c.type === 'place') &&
      (!activity || matchesActivity(activity, c)) &&
      (c.type !== 'event' || activeEvent(c, now, zone)),
    [activity, intent, now, zone],
  );
  const primary = useMemo(
    () =>
      choosing || activity?.eventsOnly || spec?.eventsOnly
        ? []
        : filteredPlaces(
            (discovery.data?.pages ?? [])
              .flatMap((page) => [...page.all.items, ...page.nearby.items, ...page.recommended.items])
              .concat(themeCards)
              .filter(relevant),
            isSearch ? 'search' : intent,
            culture,
          ),
    [
      discovery.data,
      dailyQuery.data,
      overview,
      spec?.eventsOnly,
      isSearch,
      intent,
      culture,
      relevant,
      choosing,
      activity,
    ],
  );
  const alternate =
    isSearch || choosing || activity?.eventsOnly
      ? ''
      : activityQuery
        ? culture
          ? ''
          : activity?.terms.find((t) => !t.includes('+') && t !== activityQuery && t.length > 4) ||
            activityQuery
        : alternateQuery(intent, culture, location.market?.region);
  const sparse =
    !!alternate &&
    !!feed?.supported &&
    primary.filter((c) => fitsBudget(c, budget)).length < 5 &&
    !discovery.isError;
  const extra = useQuery({
    queryKey: [
      'activity-alternative',
      intent,
      activity?.id,
      alternate,
      culture?.slug,
      location.market,
      location.city,
      location.latitude,
      location.longitude,
    ],
    enabled: focused && sparse && !discovery.isFetching,
    staleTime: 300_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      getDiscovery(
        {
          intent: 'search',
          query: alternate,
          activity: activity?.id,
          expandNearby: true,
          location,
          cultureSlug: culture?.slug,
        },
        signal,
      ),
  });
  const mainCards = useMemo(() => {
    const more = extra.data;
    const cards =
      more && alternate
        ? filteredPlaces(
            [...primary, ...more.all.items, ...more.nearby.items, ...more.recommended.items].filter(relevant),
            intent,
            culture,
          )
        : primary;
    if (!spec)
      return localFirst(
        cards.filter((c) => fitsBudget(c, budget)),
        location.city,
        broken,
      );
    const matches = rankSearch(
      cards.filter(
        (card) =>
          matchesPlace(card, spec, now, zone) ||
          (includeUnknown &&
            spec.free &&
            (!card.priceLevel || card.priceLevel === 'PRICE_LEVEL_UNSPECIFIED') &&
            matchesPlace(card, { ...spec, free: false }, now, zone)),
      ),
      spec.term,
    );
    if (spec.nearby) matches.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
    return matches;
  }, [
    primary,
    extra.data,
    alternate,
    intent,
    culture,
    deferredSearch,
    location.city,
    broken,
    now,
    zone,
    includeUnknown,
    relevant,
    budget,
  ]);
  const currentCategory = CATEGORIES.find((c) => c.key === intent);
  const daily = useDaily(
    overview ? mainCards : [],
    context,
    profile,
    broken,
    new Set(themeCards.map((c) => c.id)),
  );
  const shelves = overview ? daily : { remaining: mainCards };
  const [eventLimit, setEventLimit] = useState(12);
  useEffect(() => {
    setEventLimit(12);
  }, [tag, deferredSearch, location.label]);
  const eventOnly = !!(activity?.eventsOnly || spec?.eventsOnly);
  const bottomRequested = useRef(false);
  const renderPlace = (place: DiscoveryCard, spotlight = false) => (
    <EditorialPlaceCard
      place={place}
      discoveryLayout={spotlight ? 'spotlight' : 'row'}
      textOnly={!hasPhoto(place, broken)}
      onUnavailable={onUnavailable}
      onPress={() => openPlace(place)}
    />
  );
  const mainTitle = overview
    ? shelves.remaining.length
      ? 'More in ' + location.city
      : ''
    : spec?.when && !spec.eventsOnly
      ? 'Places to explore'
      : isSearch
        ? 'Search results'
        : culture
          ? culture.label + ' · ' + mainCards.length + ' matches'
          : '';
  const lensKey = location.label + (request ?? '');
  function navigate(id: string) {
    Keyboard.dismiss();
    void triggerHaptic.selection();
    select('discover');
    setParent(id);
  }
  function pick(id: string) {
    Keyboard.dismiss();
    void triggerHaptic.selection();
    list.current?.scrollToOffset({ offset: 0, animated: false });
    setTag(id);
    setBudget('Any');
  }
  useEffect(() => {
    if (!focused || (!parent && home)) return;
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activity) pick('');
      else navigate('');
      return true;
    });
    return () => handler.remove();
  }, [focused, parent, home, activity]);

  return (
    <View style={styles.screen}>
      <LinearGradient
        pointerEvents="none"
        colors={[Colors.glow, Colors.background, Colors.background]}
        locations={[0, 0.3, 1]}
        style={StyleSheet.absoluteFill}
      />
      <FlatList
        ref={list}
        data={choosing ? [] : shelves.remaining}
        keyExtractor={(row) => row.canonicalId || row.id}
        style={{ marginTop: insets.top }}
        contentContainerStyle={styles.content}
        initialNumToRender={8}
        onScrollBeginDrag={() => {
          bottomRequested.current = true;
        }}
        onEndReachedThreshold={0.55}
        onEndReached={() => {
          if (
            bottomRequested.current &&
            !eventOnly &&
            !choosing &&
            discovery.hasNextPage &&
            !discovery.isFetching &&
            !discovery.isFetchNextPageError
          ) {
            bottomRequested.current = false;
            void discovery.fetchNextPage();
          }
        }}
        windowSize={5}
        maxToRenderPerBatch={6}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            enabled={!choosing}
            refreshing={
              (discovery.isRefetching && !discovery.isFetchingNextPage) ||
              (showEvents && ticketsQuery.isRefetching)
            }
            onRefresh={() => {
              setBroken(new Set());
              if (!eventOnly && !choosing) void discovery.refetch();
              if (overview && feed?.supported) void dailyQuery.refetch();
              if (sparse) void extra.refetch();
              if (showEvents) void ticketsQuery.refetch();
            }}
            tintColor={Colors.peach}
          />
        }
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <View>
            {renderPlace(item)}
            {(activity || parent === 'all' || isSearch) && <ActivityDetails place={item} />}
            <PlaceTools
              card={item}
              activity={activity?.id || intent}
              city={location.city}
              hide={overview ? () => daily.hide(item) : undefined}
            />
          </View>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListHeaderComponent={
          <View style={{ gap: 10, paddingBottom: 10 }}>
            <View style={styles.filterRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'Change city, currently ' + location.label}
                onPress={() => setLocationOpen(true)}
                style={styles.locationButton}
              >
                {showLocationPin ? (
                  <View style={styles.pin}>
                    <MapPin size={18} color={Colors.peach} />
                  </View>
                ) : null}
                <View style={{ flexShrink: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text numberOfLines={2} style={styles.locationText}>
                      {location.city}
                    </Text>
                    <ChevronDown size={15} color={Colors.ink} />
                  </View>
                  <Text style={styles.sectionSub}>
                    {location.market?.region || 'Ontario'} · {country === 'GB' ? 'UK' : 'Canada'}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={culture ? 'Change culture, currently ' + culture.label : 'Choose a culture'}
                onPress={() => setCultureOpen(true)}
                style={styles.chip}
              >
                <Svg width={24} height={24} viewBox="0 0 24 24" accessible={false}>
                  <Path d="m15 15 6 6" stroke="#FFAE76" strokeWidth={4} strokeLinecap="round" />
                  <Circle cx={10} cy={10} r={8} fill="#72D7CD" stroke="#FFE1AF" strokeWidth={1.5} />
                  <Path d="m5 6 3-2 3 1-1 3-3 1-1 3-2-3z" fill="#195C63" />
                  <Path d="m11 10 4-1 2 2-2 3-3 2-1-3z" fill="#226E68" />
                </Svg>
                <Text numberOfLines={1} style={styles.cultureText}>
                  {culture?.label || 'Culture Lens'}
                </Text>
              </Pressable>
              {culture ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear culture"
                  onPress={clear}
                  style={styles.chip}
                >
                  <X size={16} color={Colors.ink} />
                </Pressable>
              ) : null}
            </View>
            {!group && (
              <DiscoverSearch
                smart
                key={intent + location.label}
                value={search}
                city={location.city}
                market={location.market}
                onSearch={(value) => {
                  list.current?.scrollToOffset({ offset: 0, animated: false });
                  setIncludeUnknown(false);
                  setNow(Date.now());
                  setSearch(value);
                  if (value) {
                    setIntent('discover');
                    setParent('');
                    setBudget('Any');
                  }
                }}
              />
            )}
            {isSearch && feed?.understanding?.notices?.length ? (
              <View style={{ gap: 8 }}>
                {feed?.understanding?.notices?.map((notice) => (
                  <Text key={notice} style={styles.sectionSub}>
                    {notice}
                  </Text>
                ))}
              </View>
            ) : null}
            {overview && (
              <>
                <Shortcuts
                  search={(q) => {
                    select('discover');
                    setSearch(q);
                  }}
                  shuffle={daily.shuffle}
                  canShuffle={daily.ranked.filter((c) => hasPhoto(c, broken) && c.openNow !== false).length > 1}
                />
                {daily.hero && (
                  <DailyCover
                    key={daily.hero.id}
                    place={daily.hero}
                    open={() => openPlace(daily.hero)}
                    now={now}
                    fail={onUnavailable}
                    hide={() => daily.hide(daily.hero)}
                  />
                )}
                {context.sky && (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => void Linking.openURL('https://www.met.no/en').catch(() => {})}
                  >
                    <Text style={[styles.sectionSub, { fontSize: 13 }]}>
                      {context.sky.temp}°C · {context.sky.rain ? 'Precipitation likely' : 'Local forecast'} ·
                      MET Norway, CC BY 4.0 ↗
                    </Text>
                  </Pressable>
                )}
              </>
            )}
            {home ? (
              <CategoryGrid groups={groups} open={navigate} />
            ) : (
              <Back
                label={activity && group ? group.label : 'All categories'}
                go={() => (activity ? pick('') : navigate(''))}
              />
            )}
            {group && choosing ? (
              <ActivityList group={group} search={filter} edit={setFilter} select={(a) => pick(a.id)} />
            ) : null}
            {activity ? (
              <>
                <Text style={styles.sectionTitle}>{activity.label}</Text>
                <Text style={styles.sectionSub}>Near {location.city}</Text>
                <Budgets value={budget} change={setBudget} uk={country === 'GB'} />
              </>
            ) : !home && !group && !isSearch ? (
              <>
                <Text style={styles.sectionTitle}>
                  {parent === 'all' ? 'All Places' : currentCategory?.label}
                </Text>
                {parent === 'all' ? <Budgets value={budget} change={setBudget} uk={country === 'GB'} /> : null}
              </>
            ) : null}
            {!choosing && (
              <>
                {overview &&
                  daily.sections
                    .slice(0, 1)
                    .map((section) => (
                      <PlaceShelf key={lensKey + section.title} {...section} renderPlace={renderPlace} />
                    ))}
                {/* Live Show Drops & Tickets Rail - shown on main discover */}
                {overview && !ticketsQuery.isError && ticketsQuery.isSuccess && !tickets.length ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setLocationOpen(true)}
                    style={styles.chip}
                  >
                    <Text style={styles.cultureText}>No upcoming events here · Change location</Text>
                  </Pressable>
                ) : null}
                {showEvents && ticketsQuery.isError && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void ticketsQuery.refetch()}
                    style={styles.chip}
                  >
                    <Text style={styles.cultureText}>Events unavailable · Retry</Text>
                  </Pressable>
                )}
                {showEvents && tickets.length ? (
                  <View style={styles.section}>
                    <View style={styles.featureHead}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.sectionTitle}>
                          {spec?.when ? 'Events · ' + spec.when : 'Happening near you'}
                        </Text>
                        <Text style={styles.sectionSub}>Venue local time · In and around {location.city}</Text>
                      </View>
                    </View>
                    {overview && (
                      <Pressable
                        accessibilityRole="button"
                        style={{ minHeight: 44, justifyContent: 'center' }}
                        onPress={() => {
                          navigate('events');
                          pick('all-events');
                        }}
                      >
                        <Text style={styles.cultureText}>See all upcoming events →</Text>
                      </Pressable>
                    )}
                    <AppleScrollRail contentContainerStyle={styles.featureRail}>
                      {tickets.slice(0, overview ? 8 : eventLimit).map((ticket) => (
                        <Pressable
                          key={ticket.id}
                          accessibilityRole="button"
                          onPress={() => {
                            void triggerHaptic.light();
                            if (/^https:\/\//i.test(ticket.detailUrl || ''))
                              void Linking.openURL(ticket.detailUrl!).catch(() => router.push('/tickets'));
                            else router.push('/tickets');
                          }}
                          style={({ pressed }) => [styles.ticketDropCard, pressed && styles.pressed]}
                        >
                          {ticket.imageUrl?.startsWith('https://') && (
                            <View style={styles.ticketDropArt}>
                              {ticket.imageUrl?.startsWith('https://') ? (
                                <Image
                                  source={{ uri: ticket.imageUrl }}
                                  style={StyleSheet.absoluteFill}
                                  resizeMode="cover"
                                />
                              ) : null}
                            </View>
                          )}
                          <View style={styles.ticketDropCopy}>
                            {ticket.startsAt?.includes('T') &&
                              Date.parse(ticket.startsAt) - now < 21600000 &&
                              Date.parse(ticket.startsAt) > now && (
                                <Text style={styles.cultureText}>
                                  Starts in {Math.ceil((Date.parse(ticket.startsAt) - now) / 60000)} min
                                </Text>
                              )}
                            {(ticket.distanceMeters ?? 0) > 35000 && (
                              <Text style={styles.sectionSub}>Farther away · {ticket.city}</Text>
                            )}
                            <View style={styles.ticketDropMetaRow}>
                              <Text style={styles.ticketDropSchedule} numberOfLines={2}>
                                {formatEventSchedule(
                                  ticket.startsAt,
                                  ticket.statusLabel,
                                  ticket.venueTimeZone || zone,
                                )}
                              </Text>
                              {ticket.priceLabel && ticket.priceLabel.toLowerCase() !== 'see tickets' ? (
                                <Text style={styles.ticketDropPriceText}>{ticket.priceLabel}</Text>
                              ) : null}
                            </View>

                            <Text style={styles.ticketDropTitle} numberOfLines={2}>
                              {ticket.title}
                            </Text>
                            <Text style={styles.ticketDropMeta} numberOfLines={3}>
                              {[
                                ticket.subtitle || ticket.city,
                                ticket.distanceMeters != null
                                  ? distanceText(ticket.distanceMeters, country)
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </Text>
                            <Text style={styles.cultureText}>{ticket.actionLabel} ↗</Text>
                            {['GoodGym', 'City of Toronto'].includes(ticket.source) && (
                              <Text style={styles.sectionSub}>
                                {ticket.source} ·{' '}
                                {ticket.source === 'GoodGym' ? 'CC BY 4.0' : 'Open Government Licence'}
                              </Text>
                            )}
                            <AddToCalendar entry={cityEntry(ticket)} />
                          </View>
                        </Pressable>
                      ))}
                    </AppleScrollRail>
                    {!overview && tickets.length > eventLimit && (
                      <PrimaryButton
                        label="Show more events"
                        variant="secondary"
                        onPress={() => setEventLimit((n) => n + 12)}
                      />
                    )}
                  </View>
                ) : null}

                {overview && (
                  <>
                    <DailyFlow
                      cards={daily.ranked}
                      now={now}
                      city={location.city}
                      zone={zone}
                      open={openPlace}
                    />
                    {daily.sections.slice(1).map((section) => (
                      <PlaceShelf key={lensKey + section.title} {...section} renderPlace={renderPlace} />
                    ))}
                  </>
                )}
                {mainCards.some((c) => c.source === 'openstreetmap') && (
                  <Pressable
                    accessibilityRole="link"
                    style={{ minHeight: 44, justifyContent: 'center' }}
                    onPress={() =>
                      void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})
                    }
                  >
                    <Text style={[styles.sectionSub, { fontSize: 13 }]}>
                      Includes © OpenStreetMap contributors · ODbL ↗
                    </Text>
                  </Pressable>
                )}
                {eventOnly ? (
                  ticketsQuery.isLoading ? (
                    <ScreenLoading label="Finding events…" />
                  ) : !tickets.length && !ticketsQuery.isError ? (
                    <Text style={styles.empty}>
                      No upcoming events match near {location.city}. Try another city, activity or price.
                    </Text>
                  ) : null
                ) : discovery.isLoading ||
                  (sparse && !mainCards.length && extra.isPending) ||
                  (showEvents && !mainCards.length && ticketsQuery.isLoading) ? (
                  <ScreenLoading label="Finding places…" />
                ) : discovery.isError && !feed ? (
                  <ScreenMessage
                    title="Discover could not load"
                    body="Pull down to refresh or check your connection."
                    action={<PrimaryButton label="Try again" onPress={() => discovery.refetch()} />}
                  />
                ) : feed?.supported === false ? (
                  <ScreenMessage
                    title={'Could not load ' + location.city}
                    body={unsupportedLocationMessage(location, feed.reason)}
                    action={<PrimaryButton label="Change location" onPress={() => setLocationOpen(true)} />}
                  />
                ) : (
                  <>
                    {spec && (
                      <View style={styles.facets}>
                        {[
                          spec.free && (includeUnknown ? 'Free or unpriced' : 'Free'),
                          spec.open && 'Open now',
                          spec.rated && '★ 4.5+',
                          spec.affordable && 'Low price',
                          spec.when,
                          spec.indoor && 'Indoors',
                          spec.noDrinks && 'No bars',
                          spec.cap != null &&
                            'Starting under ' +
                              (country === 'GB' ? '£' : '$') +
                              Number(spec.cap.toFixed(2)) +
                              ' per person',
                        ]
                          .filter(Boolean)
                          .map((label) => (
                            <Text style={styles.facet} key={String(label)}>
                              {label}
                            </Text>
                          ))}
                      </View>
                    )}
                    {spec?.free && !spec.eventsOnly ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected: includeUnknown }}
                        style={{ minHeight: 44, justifyContent: 'center' }}
                        onPress={() => setIncludeUnknown((v) => !v)}
                      >
                        <Text style={styles.cultureText}>
                          {includeUnknown
                            ? 'Show confirmed free places only'
                            : 'Include places with unknown prices'}
                        </Text>
                      </Pressable>
                    ) : null}
                    {spec?.when && !spec.eventsOnly && mainCards.length > 0 ? (
                      <Text style={styles.sectionSub}>
                        Event dates match your search. Check opening times for other places.
                      </Text>
                    ) : null}
                    {activity && mainCards.length ? (
                      <Text style={styles.sectionTitle}>
                        {mainCards.length} {mainCards.length === 1 ? 'place' : 'places'} near {location.city}
                      </Text>
                    ) : null}
                    {extra.data && alternate && mainCards.length > primary.length ? (
                      <Text style={styles.sectionSub}>Includes nearby options within 50 km.</Text>
                    ) : null}
                    {mainCards.length ? (
                      mainTitle ? (
                        <Text style={styles.sectionTitle}>{mainTitle}</Text>
                      ) : null
                    ) : !(showEvents && tickets.length) ? (
                      <Text style={styles.empty}>
                        {feed?.liveSearch?.status === 'unavailable' ||
                        (sparse && (extra.isError || extra.data?.liveSearch?.status === 'unavailable'))
                          ? 'Live search is unavailable. Pull down to retry.'
                          : 'No confirmed matches in ' +
                            location.label +
                            (discovery.hasNextPage
                              ? ' on this page. Try loading more.'
                              : budget !== 'Any'
                                ? '. Try Any price to include unpriced places.'
                                : culture
                                  ? '. Change the activity or clear the culture lens.'
                                  : '. Try another activity or search.')}
                      </Text>
                    ) : null}
                  </>
                )}
              </>
            )}
          </View>
        }
        ListFooterComponent={
          choosing || activity?.eventsOnly ? undefined : (
            <View style={{ gap: 12, paddingTop: 14 }}>
              {discovery.isError && feed ? (
                <Text style={styles.empty}>
                  {discovery.isFetchNextPageError
                    ? 'More places could not load. Your current results are still here.'
                    : 'Could not refresh places. Your current results are still here.'}
                </Text>
              ) : null}
              {!eventOnly && discovery.hasNextPage ? (
                <PrimaryButton
                  label={discovery.isFetchNextPageError ? 'Try loading more again' : 'Load more places'}
                  variant="secondary"
                  loading={discovery.isFetchingNextPage}
                  disabled={discovery.isFetching}
                  onPress={() => {
                    if (!discovery.isFetching) void discovery.fetchNextPage();
                  }}
                />
              ) : null}
              {/* Cinema Room & Movie Trailers Rail - shown on main discover */}
              {overview && cinemaMovies.length ? (
                <View style={styles.section}>
                  <View style={styles.featureHead}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.sectionTitle}>Cinema room</Text>
                    </View>
                    <Pressable
                      style={styles.chip}
                      accessibilityRole="button"
                      onPress={() => router.push('/cinema')}
                    >
                      <Text style={styles.cultureText}>All films</Text>
                    </Pressable>
                  </View>
                  <AppleScrollRail contentContainerStyle={styles.featureRail}>
                    {cinemaMovies.slice(0, 6).map((movie) => (
                      <Pressable
                        key={movie.tmdb_id || movie.title}
                        accessibilityRole="button"
                        onPress={() => {
                          void triggerHaptic.light();
                          play(movie);
                        }}
                        style={({ pressed }) => [styles.cinemaCard, pressed && styles.pressed]}
                      >
                        <View style={styles.cinemaArt}>
                          {movie.poster_url ? (
                            <Image
                              source={{ uri: movie.poster_url }}
                              style={StyleSheet.absoluteFill}
                              resizeMode="cover"
                            />
                          ) : null}
                          <View style={styles.cinemaPlayGlyph}>
                            <Play size={11} color="white" fill="white" />
                          </View>
                          {movie.vote_average ? (
                            <View style={styles.cinemaRatingBadge}>
                              <Star size={9} color="#f5cf7e" fill="#f5cf7e" />
                              <Text style={styles.cinemaRatingText}>{movie.vote_average.toFixed(1)}</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.cinemaTitle} numberOfLines={1}>
                          {movie.title}
                        </Text>
                        <Text style={styles.cinemaMeta} numberOfLines={1}>
                          {[movie.year, movie.genres?.[0]].filter(Boolean).join(' · ')}
                        </Text>
                      </Pressable>
                    ))}
                  </AppleScrollRail>
                </View>
              ) : null}
            </View>
          )
        }
      />
      {playing ? <TrailerPlayer movie={playing} onClose={() => play(null)} /> : null}
      <LocationPicker visible={locationOpen} onClose={() => setLocationOpen(false)} />
      <CulturePicker visible={cultureOpen} onClose={() => setCultureOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  featureHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  featureRail: { gap: 14, paddingRight: 2 },
  content: { paddingHorizontal: 20, paddingBottom: 60, paddingTop: 8, gap: 0 },
  pin: {
    width: 40,
    height: 40,
    borderRadius: 15,
    backgroundColor: Colors.glassPill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facets: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  facet: {
    borderRadius: 12,
    backgroundColor: Colors.peachSubtle,
    color: Colors.peach,
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'capitalize',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  locationButton: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 6 },
  locationText: { color: Colors.ink, fontFamily: Fonts.uiBold, fontSize: 20, flexShrink: 1 },
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    minHeight: 44,
    backgroundColor: Colors.glassPill,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
  },
  cultureText: { color: Colors.peach, fontSize: 14, fontFamily: Fonts.uiSemiBold, flexShrink: 1 },
  section: {
    marginTop: 6,
    gap: 12,
  },

  sectionTitle: {
    flexShrink: 1,
    color: Colors.ink,
    fontFamily: Fonts.display,
    fontSize: 23,
    letterSpacing: -0.65,
  },
  sectionSub: {
    color: Colors.textSecondary,
    fontFamily: Fonts.ui,
    fontSize: 12,
  },
  empty: {
    color: Colors.textSecondary,
    fontFamily: Fonts.ui,
    fontSize: 14,
    lineHeight: 21,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.glassPill,
    padding: Spacing.md,
  },
  ticketDropCard: {
    width: 280,
    borderRadius: 18,
    backgroundColor: Colors.glassPill,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  ticketDropArt: {
    height: 125,
    position: 'relative',
    backgroundColor: Colors.surfaceSubtle,
  },
  ticketDropCopy: {
    padding: 12,
    gap: 4,
  },
  ticketDropMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 2,
  },
  ticketDropSchedule: {
    flex: 1,
    minWidth: 0,
    color: Colors.textSecondary,
    fontFamily: Fonts.uiMedium,
    fontSize: 13,
  },
  ticketDropPriceText: {
    color: Colors.ink,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 11,
    fontWeight: '700',
  },
  ticketDropTitle: {
    color: Colors.ink,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 14,
  },
  ticketDropMeta: {
    color: Colors.textMuted,
    fontFamily: Fonts.ui,
    fontSize: 12,
  },
  cinemaCard: {
    width: 128,
    gap: 6,
  },
  cinemaArt: {
    height: 180,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
    position: 'relative',
  },
  cinemaPlayGlyph: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(10, 9, 8, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cinemaRatingBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(10, 9, 8, 0.72)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  cinemaRatingText: {
    color: '#f5cf7e',
    fontFamily: Fonts.uiSemiBold,
    fontSize: 10,
    fontWeight: '700',
  },
  cinemaTitle: {
    color: Colors.ink,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 13,
  },
  cinemaMeta: {
    color: Colors.textMuted,
    fontFamily: Fonts.ui,
    fontSize: 11,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.985 }],
  },
});
