import {AddToCalendar} from '@/src/calendar/shared';
import {cityEntry} from '@/src/calendar/model';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import {
  ChevronRight,
  ChevronDown,
  Check,
  Film,
  MapPin,
  Play,
  SlidersHorizontal,
  Sparkles,
  Star,
  Ticket as TicketIcon,
  X,
} from 'lucide-react-native';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppleScrollRail } from '@/src/components/apple-scroll-rail';
import { DiscoverSearch } from '@/src/components/discover-search';
import { CultureFab } from '@/src/components/culture-fab';
import { CulturePicker } from '@/src/components/culture-picker';
import { LocationPicker } from '@/src/components/location-picker';
import { EditorialPlaceCard } from '@/src/components/editorial-place-card';
import { PrimaryButton } from '@/src/components/primary-button';
import { ScreenLoading, ScreenMessage } from '@/src/components/screen-state';
import type { DiscoveryCard, DiscoveryFeed, DiscoveryIntent, MovieItem } from '@/src/models';
import { useCulture } from '@/src/providers/culture-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { getDiscovery, getMoviesFeed, getTicketsForSale } from '@/src/services/api';
import { DISCOVER_CATEGORIES as CATEGORIES, discoveryCategoryRequest, matchesDiscoveryCategory } from '@/src/services/discover-categories';
import { cultureQueryFor, cultureQueryForIntent } from '@/src/services/culture';
import { cachePlace } from '@/src/services/place-cache';
import { unsupportedLocationMessage } from '@/src/services/location';
import { Colors, Fonts, Spacing } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

function formatEventSchedule(startsAt: string | null, fallback: string) {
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
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
  if (!hasTime) return day;

  const time = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  return `${day} · ${time}`;
}

export default function DiscoverScreen() {
  const router = useRouter();
  const { intent: requestedIntent } = useLocalSearchParams<{ intent?: string | string[] }>();
  const { location } = useEchooLocation();
  const { active: culture } = useCulture();
  const [search, setSearch] = useState('');
  const [intent, setIntent] = useState('discover');
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [cultureOpen, setCultureOpen] = useState(false);
  const [deferredSearch, setDeferredSearch] = useState('');
  useEffect(() => {
    const timer=setTimeout(() => setDeferredSearch(search.trim()), search.trim() ? 300 : 0);
    return () => clearTimeout(timer);
  }, [search]);
  const categoryRequest = discoveryCategoryRequest(intent, deferredSearch);
  const activeIntent = categoryRequest.intent;
  const incomingIntent = Array.isArray(requestedIntent) ? requestedIntent[0] : requestedIntent;

  useEffect(() => {
    if (!CATEGORIES.some((category) => category.key === incomingIntent)) return;
    setSearch('');
    setDeferredSearch('');
    if (incomingIntent === 'tickets') {
      router.push('/tickets');
    } else if (incomingIntent === 'cinema') {
      router.push('/cinema');
    } else {
      setIntent(incomingIntent as DiscoveryIntent);
    }
  }, [incomingIntent, router]);

  const discovery = useInfiniteQuery({
    staleTime: 0,
    queryKey: [
      'discover',
      activeIntent,
      intent,
      deferredSearch,
      location.market, location.city,
      location.latitude,
      location.longitude,
      culture?.slug ?? '',
    ],
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: DiscoveryFeed, _pages, _lastParam, pageParams) => {
      const cursor = lastPage.all.nextCursor;
      return lastPage.all.hasMore && cursor && !pageParams.includes(cursor) ? cursor : undefined;
    },
    queryFn: ({ signal, pageParam }) =>
      getDiscovery(
        {
          intent: activeIntent,
          query: deferredSearch || (categoryRequest.query
            ? cultureQueryFor(categoryRequest.query, culture)
            : cultureQueryForIntent(categoryRequest.intent, '', culture)),
          location,
          cultureSlug: deferredSearch ? undefined : culture?.slug,
          cursor: pageParam,
        },
        signal
      ),
  });

  const ticketsQuery = useQuery({
    queryKey: ['discover-tickets-for-sale', location.market, location.city],
    queryFn: ({ signal }) => getTicketsForSale(location.city, signal, location.market),
    staleTime: 120_000,
  });

  const cinemaQuery = useQuery({
    queryKey: ['discover-cinema-feed'],
    queryFn: ({ signal }) => getMoviesFeed(signal),
    staleTime: 120_000,
  });

  const cinemaMovies: MovieItem[] = [
    ...(cinemaQuery.data?.now_playing?.movies ?? []),
    ...(cinemaQuery.data?.date_night?.movies ?? []),
    ...(cinemaQuery.data?.trending?.movies ?? []),
  ].filter((m, index, movies) => Boolean(m.poster_url) && movies.findIndex(other => (other.tmdb_id || other.title) === (m.tmdb_id || m.title)) === index);

  function openPlace(place: DiscoveryCard) {
    cachePlace(place);
    router.push({ pathname: '/place/[id]', params: { id: place.canonicalId || place.id } });
  }

  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const featureWidth = Math.min(width - 66, 440);
  const isSearch = Boolean(deferredSearch);
  const feed = discovery.data?.pages[0];
  const seen = new Set<string>();
  const allCards = (discovery.data?.pages.flatMap((page) => page.all.items) ?? []).filter((place) => {
    const key = `${place.type}:${place.canonicalId || place.id}`;
    if (seen.has(key) || (!isSearch && !matchesDiscoveryCategory(place, intent))) return false;
    seen.add(key);
    return true;
  });
  const nearbyCards = feed?.nearby.items.filter((place) => isSearch || matchesDiscoveryCategory(place, intent)) ?? [];
  const featuredIds = new Set(isSearch ? [] : nearbyCards.map(place => place.id));
  const recommendedCards = isSearch ? [] : (feed?.recommended.items ?? [])
    .filter(place => !featuredIds.has(place.id) && matchesDiscoveryCategory(place, intent))
    .slice(0, 4);
  for (const place of recommendedCards) featuredIds.add(place.id);
  const mainCards = allCards.filter(place => !featuredIds.has(place.id));
  const currentCategory = CATEGORIES.find((c) => c.key === intent);
  const featureTitle = currentCategory?.headline || 'Worth going out for';
  const featureSub = currentCategory?.subhead
    ? `${currentCategory.subhead} ${feed?.location.label || location.label}`
    : `Around ${feed?.location.label || location.label}`;

  const mainTitle = isSearch
    ? `Results for “${deferredSearch}”`
    : intent === 'discover'
    ? 'Keep wandering'
    : `More in ${currentCategory?.label || 'this vibe'}`;
  const mainSub = isSearch
    ? location.label
    : intent === 'discover'
    ? 'More places. More possibilities.'
    : `Curated picks across ${location.label}`;

  return (
    <View style={styles.screen}>
      <LinearGradient pointerEvents="none" colors={['#302c25', '#1d1e1b', '#1d1e1b']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingTop: Math.max(insets.top, 44) + 6 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={discovery.isRefetching} onRefresh={() => void discovery.refetch()} tintColor={Colors.peach} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.filterRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Change location, currently ${location.label}`} onPress={() => setLocationOpen(true)} style={styles.locationButton}>
            <MapPin size={15} color={Colors.peach} />
            <Text style={styles.locationText} numberOfLines={1}>{location.label}</Text>
            <SlidersHorizontal size={14} color={Colors.textSecondary} />
          </Pressable>
          {culture ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Culture lens: ${culture.label}. Tap to change.`} onPress={() => setCultureOpen(true)} style={styles.cultureButton}>
              <Text style={styles.cultureText} numberOfLines={1}>{culture.label}</Text>
              <X size={13} color={Colors.peach} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.topCopy}>
          <Text style={styles.kicker}>DISCOVER</Text>
          <Text style={styles.title}>{culture ? `Discover ${culture.label} culture.` : 'Your next good find.'}</Text>
        </View>

        <DiscoverSearch value={search} city={location.city} market={location.market} onSearch={setSearch} />

        {isSearch ? <View style={{ gap: 8 }}>
          {culture ? <Text style={{ fontFamily: Fonts.ui, color: Colors.textSecondary, fontSize: 13 }}>Your search takes priority over the {culture.label} lens.</Text> : null}
          {discovery.data?.pages[0]?.understanding?.notices.map((notice) => <Text key={notice} style={{ fontFamily: Fonts.ui, color: Colors.textSecondary, fontSize: 13, lineHeight: 19 }}>{notice}</Text>)}
        </View> : null}
        <View style={styles.activityPicker}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Activities: ${isSearch || intent === 'discover' ? 'All activities' : currentCategory?.label}. ${categoriesExpanded ? 'Collapse' : 'Show all'} filters`}
            accessibilityState={{ expanded: categoriesExpanded }}
            onPress={() => { void triggerHaptic.light(); setCategoriesExpanded((value) => !value); }}
            style={({ pressed }) => [styles.activityToggle, pressed && styles.pressed]}
          >
            <SlidersHorizontal size={16} color={Colors.peach} />
            <Text style={styles.activityLabel}>{isSearch || intent === 'discover' ? 'All activities' : currentCategory?.label}</Text>
            <ChevronDown size={17} color={Colors.peach} style={{ transform: [{ rotate: categoriesExpanded ? '180deg' : '0deg' }] }} />
          </Pressable>
        {categoriesExpanded ? <View style={styles.filters}>
          {CATEGORIES.map((category) => {
            const isSelected = !isSearch && intent === category.key;
            return (
              <Pressable
                key={category.key}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => {
                  void triggerHaptic.light();
                  setSearch('');
                  setDeferredSearch('');
                  setIntent(isSelected ? 'discover' : category.key);
                }}
                style={({ pressed }) => [styles.categoryTab, isSelected && styles.categoryTabActive, pressed && styles.pressed]}
              >
                <Text style={[styles.categoryLabel, isSelected && styles.categoryLabelActive]}>
                  {category.key === 'discover' ? 'All' : category.label}
                </Text>
                {isSelected ? <Check size={14} color={Colors.inkDark} /> : null}
              </Pressable>
            );
          })}
        </View> : null}
        </View>

        {discovery.isLoading ? (
          <ScreenLoading label="Finding what is good nearby." />
        ) : discovery.isError && !feed ? (
          <ScreenMessage
            title="Discover could not load"
            body={discovery.error instanceof Error ? discovery.error.message : 'Try again in a moment.'}
            action={<PrimaryButton label="Try again" onPress={() => discovery.refetch()} />}
          />
        ) : feed?.supported === false ? (
          <ScreenMessage
            title={`Discovery unavailable for ${location.city}`}
            body={unsupportedLocationMessage(location, feed.reason)}
          />
        ) : (
          <>
            {!isSearch && nearbyCards.length ? (
              <View style={styles.section}>
                <View style={styles.featureHead}><View style={{ flex: 1, gap: 4 }}><Text style={styles.sectionTitle}>{featureTitle}</Text><Text style={styles.sectionSub}>{featureSub}</Text></View></View>
                <AppleScrollRail snapToInterval={featureWidth + 14} decelerationRate="fast" contentContainerStyle={styles.featureRail}>
                  {nearbyCards.map((place) => <View key={place.id} style={{ width: featureWidth }}><EditorialPlaceCard place={place} featured onPress={() => openPlace(place)} /></View>)}
                </AppleScrollRail>
              </View>
            ) : null}

            {/* Live Show Drops & Tickets Rail - shown on main discover */}
            {!isSearch && intent === 'discover' && ticketsQuery.data?.length ? (
              <View style={styles.section}>
                <View style={styles.featureHead}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.sectionTitle}>Live show drops</Text>
                    <Text style={styles.sectionSub}>Upcoming events around {location.label}</Text>
                  </View>
                </View>
                <AppleScrollRail contentContainerStyle={styles.featureRail}>
                  {ticketsQuery.data.slice(0, 6).map((ticket) => (
                    <Pressable
                      key={ticket.id}
                      accessibilityRole="button"
                      onPress={() => {
                        void triggerHaptic.light();
                        if (/^https:\/\//i.test(ticket.detailUrl || '')) void Linking.openURL(ticket.detailUrl!).catch(() => router.push('/tickets'));
                        else router.push('/tickets');
                      }}
                      style={({ pressed }) => [styles.ticketDropCard, pressed && styles.pressed]}
                    >
                      <View style={styles.ticketDropArt}>
                        {ticket.imageUrl ? (
                          <Image source={{ uri: ticket.imageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                        ) : (
                          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#282622' }]} />
                        )}
                      </View>
                      <View style={styles.ticketDropCopy}>
                        <View style={styles.ticketDropMetaRow}>
                          <Text style={styles.ticketDropSchedule} numberOfLines={1}>
                            {formatEventSchedule(ticket.startsAt, ticket.statusLabel)}
                          </Text>
                          {ticket.priceLabel && ticket.priceLabel.toLowerCase() !== 'see tickets' ? (
                            <Text style={styles.ticketDropPriceText}>{ticket.priceLabel}</Text>
                          ) : null}
                        </View>
                        <AddToCalendar entry={cityEntry(ticket)} />
                        <Text style={styles.ticketDropTitle} numberOfLines={1}>
                          {ticket.title}
                        </Text>
                        <Text style={styles.ticketDropMeta} numberOfLines={1}>
                          {ticket.subtitle || ticket.city}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </AppleScrollRail>
              </View>
            ) : null}

            {/* Cinema Room & Movie Trailers Rail - shown on main discover */}
            {!isSearch && intent === 'discover' && cinemaMovies.length ? (
              <View style={styles.section}>
                <View style={styles.featureHead}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.sectionTitle}>Cinema room</Text>
                    <Text style={styles.sectionSub}>Trailers worth planning a night around</Text>
                  </View>
                </View>
                <AppleScrollRail contentContainerStyle={styles.featureRail}>
                  {cinemaMovies.slice(0, 6).map((movie) => (
                    <Pressable
                      key={movie.tmdb_id || movie.title}
                      accessibilityRole="button"
                      onPress={() => {
                        void triggerHaptic.light();
                        router.push('/cinema');
                      }}
                      style={({ pressed }) => [styles.cinemaCard, pressed && styles.pressed]}
                    >
                      <View style={styles.cinemaArt}>
                        {movie.poster_url ? (
                          <Image source={{ uri: movie.poster_url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                        ) : (
                          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#262420' }]} />
                        )}
                        <View style={styles.cinemaPlayGlyph}>
                          <Play size={11} color={Colors.ink} fill={Colors.ink} />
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

            {!isSearch && recommendedCards.length ? (
              <DiscoverySection title="Picked for you" subtitle="Your next good find" cards={recommendedCards} onOpen={openPlace} />
            ) : null}
            {mainCards.length || !featuredIds.size ? <DiscoverySection
              title={mainTitle}
              subtitle={mainSub}
              cards={mainCards}
              onOpen={openPlace}
              emptyBody={feed?.liveSearch?.status === "unavailable"
                ? `Live place search is unavailable right now, and Echoo’s saved listings have no matching results in ${location.label}. Pull down to try again.`
                : `No matching places found in ${location.label}${isSearch ? ` for "${deferredSearch}"` : ""}. Try another search or change your city.`}
            /> : null}
            {discovery.isError ? <Text style={styles.empty}>{discovery.isFetchNextPageError ? 'More places could not load. Your current results are still here.' : 'Could not refresh places. Your current results are still here.'}</Text> : null}
            {discovery.hasNextPage ? <PrimaryButton
              label={discovery.isFetchNextPageError ? 'Try loading more again' : 'Load more places'}
              variant="secondary"
              loading={discovery.isFetchingNextPage}
              disabled={discovery.isFetching}
              onPress={() => { if (!discovery.isFetching) void discovery.fetchNextPage(); }}
            /> : null}
          </>
        )}
      </ScrollView>
      <LocationPicker visible={locationOpen} onClose={() => setLocationOpen(false)} />
      <CultureFab onOpenPicker={() => setCultureOpen(true)} />
      <CulturePicker visible={cultureOpen} onClose={() => setCultureOpen(false)} />
    </View>
  );
}

function DiscoverySection({
  title,
  subtitle,
  cards,
  onOpen,
  emptyBody,
  featured = false,
}: {
  title: string;
  subtitle: string;
  cards: DiscoveryCard[];
  onOpen: (place: DiscoveryCard) => void;
  emptyBody?: string;
  featured?: boolean;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionSub}>{subtitle}</Text>
      </View>
      {cards.length ? (
        <View style={styles.grid}>
          {featured && cards[0] ? <View style={styles.heroCell}><EditorialPlaceCard place={cards[0]} featured onPress={() => onOpen(cards[0])} /></View> : null}
          {(featured ? cards.slice(1) : cards).map((place) => (
            <View key={place.id} style={styles.gridCell}>
              <EditorialPlaceCard place={place} onPress={() => onOpen(place)} />
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>{emptyBody || 'No verified cards are available for this lane yet.'}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#1d1e1b',
  },
  featureHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  featureRail: { gap: 14, paddingRight: 2 },
  swipeHint: { fontFamily: Fonts.uiMedium, fontSize: 9, letterSpacing: 1.2, color: Colors.peach },
  content: {
    padding: 22,
    paddingBottom: 110,
    gap: 16,
  },
  topCopy: {
    gap: 10,
    marginTop: 0,
  },
  kicker: {
    color: 'rgba(248, 245, 239, 0.55)',
    fontFamily: Fonts.uiSemiBold,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {
    color: Colors.ink,
    fontFamily: Fonts.display,
    fontSize: 31,
    fontWeight: '600',
    letterSpacing: -0.7,
    lineHeight: 37,
  },
  locationButton: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 0,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  cultureButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(248, 245, 239, 0.14)',
    backgroundColor: 'rgba(248, 245, 239, 0.035)',
    paddingHorizontal: 11,
  },
  cultureText: {
    color: Colors.peachLight,
    fontFamily: Fonts.uiMedium,
    fontSize: 12,
    maxWidth: 110,
  },
  locationText: {
    color: Colors.peachLight,
    fontFamily: Fonts.uiMedium,
    fontSize: 13,
    maxWidth: 220,
  },
  searchBox: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(248, 245, 239, 0.10)',
    backgroundColor: 'rgba(248, 245, 239, 0.06)',
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    color: Colors.ink,
    fontFamily: Fonts.ui,
    fontSize: 15,
    paddingVertical: 0,
  },
  clearSearch: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  heroCell: { width: '100%', marginBottom: 2 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 2 },
  activityPicker: { gap: 12 },
  activityToggle: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 24, borderWidth: 1, borderColor: Colors.peachBorder, backgroundColor: Colors.glassPill, maxWidth: '100%' },
  activityLabel: { fontFamily: Fonts.uiMedium, fontSize: 14, color: Colors.peach, flexShrink: 1 },
  categoryTab: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center', paddingHorizontal: 13, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: Colors.borderLight, backgroundColor: Colors.glassPill },
  categoryTabActive: { borderColor: Colors.peach, backgroundColor: Colors.peach },
  categoryLabel: { fontFamily: Fonts.uiMedium, fontSize: 14, color: Colors.textPrimary },
  categoryLabelActive: { color: Colors.inkDark, fontFamily: Fonts.uiSemiBold },
  section: {
    marginTop: 6,
    gap: 18,
  },
  sectionHead: {
    gap: 2,
  },
  sectionTitle: {
    color: Colors.ink,
    fontFamily: Fonts.display,
    fontSize: 25,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  sectionSub: {
    color: 'rgba(248, 245, 239, 0.52)',
    fontFamily: Fonts.ui,
    fontSize: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 24,
  },
  gridCell: {
    width: '47%',
    flexGrow: 1,
    maxWidth: '49%',
  },
  empty: {
    color: Colors.textSecondary,
    fontFamily: Fonts.ui,
    fontSize: 14,
    lineHeight: 21,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(248, 245, 239, 0.08)',
    backgroundColor: 'rgba(248, 245, 239, 0.035)',
    padding: Spacing.md,
  },
  seeAllLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    backgroundColor: 'rgba(247, 213, 178, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(247, 213, 178, 0.2)',
  },
  seeAllText: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 11,
    color: Colors.peach,
  },
  ticketDropCard: {
    width: 220,
    borderRadius: 18,
    backgroundColor: 'rgba(248, 245, 239, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(248, 245, 239, 0.09)',
    overflow: 'hidden',
  },
  ticketDropArt: {
    height: 125,
    position: 'relative',
    backgroundColor: '#262420',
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
    color: 'rgba(248, 245, 239, 0.66)',
    fontFamily: Fonts.uiMedium,
    fontSize: 10,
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
    backgroundColor: '#262420',
    borderWidth: 1,
    borderColor: 'rgba(248, 245, 239, 0.08)',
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
