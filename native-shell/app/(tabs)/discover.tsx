import {AddToCalendar} from '@/src/calendar/shared';
import {cityEntry} from '@/src/calendar/model';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState, useRef, useMemo } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import {
  Globe2,
  ChevronDown,
  Check,

  Map as MapIcon,
  MapPin,
  Play,
  SlidersHorizontal,

  Star,

  X,
} from 'lucide-react-native';
import {
  FlatList, Modal, Image,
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
import { ActivityStrip } from '@/src/components/activity-strip';
import { CulturePicker } from '@/src/components/culture-picker';
import { LocationPicker } from '@/src/components/location-picker';
import { EditorialPlaceCard } from '@/src/components/editorial-place-card';
import { PrimaryButton } from '@/src/components/primary-button';
import { ScreenLoading, ScreenMessage } from '@/src/components/screen-state';
import type { DiscoveryCard, MovieItem } from '@/src/models';
import { useCulture } from '@/src/providers/culture-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { getMoviesFeed, getTicketsForSale } from '@/src/services/api';
import { DISCOVER_CATEGORIES as CATEGORIES, filteredPlaces, rankSearch } from '@/src/services/discover-categories';
import { discoveryQuery } from '@/src/services/discovery-query';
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
  const { intent: requestedIntent, request } = useLocalSearchParams<{ request?: string; intent?: string | string[] }>();
  const { location } = useEchooLocation();
  const { active: culture, clear } = useCulture();
  const [search, setSearch] = useState('');
  const incoming = Array.isArray(requestedIntent) ? requestedIntent[0] : requestedIntent;
  const initial = CATEGORIES.find(c => c.key === incoming)?.key;
  const [intent, setIntent] = useState(initial ?? 'discover');
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [cultureOpen, setCultureOpen] = useState(false);
  const list = useRef<FlatList<DiscoveryCard>>(null);
  const deferredSearch = search.trim().replace(/\s+/g,' ');
  const overview = !culture && !deferredSearch && intent === 'discover';
  const showEvents = overview || (!culture && !search && intent === 'events');
  function select(key: string) {
    list.current?.scrollToOffset({offset: 0, animated: false});
    setSearch('');
    setIntent(key);
    setCategoriesExpanded(false);
  }
  useEffect(() => { if (initial) select(initial); }, [initial, request]);

  useEffect(() => { list.current?.scrollToOffset({offset:0,animated:false}); }, [location.label, culture?.slug]);
  const discovery = useInfiniteQuery(discoveryQuery(intent, deferredSearch, location, culture));

  const ticketsQuery = useQuery({
    enabled: showEvents,
    queryKey: ['discover-tickets-for-sale', location.market, location.city],
    queryFn: ({ signal }) => getTicketsForSale(location.city, signal, location.market),
    staleTime: 120_000,
  });

  const cinemaQuery = useQuery({
    enabled: overview,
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
  const { width, fontScale } = useWindowDimensions();
  const featureWidth = Math.min(width - 58, 450);
  const isSearch = Boolean(deferredSearch);
  const feed = discovery.data?.pages[0];
  const nearbyCards = overview ? filteredPlaces(feed?.nearby.items ?? [], 'discover') : [];
  const idOf = (card: DiscoveryCard) => card.canonicalId || card.id;
  const featuredIds = new Set(nearbyCards.map(idOf));
  const recommendedCards = overview ? filteredPlaces(feed?.recommended.items ?? [], 'discover')
    .filter(place => !featuredIds.has(idOf(place))).slice(0, 4) : [];
  recommendedCards.forEach(place => featuredIds.add(idOf(place)));
  const mainCards = useMemo(() => rankSearch(filteredPlaces((discovery.data?.pages ?? []).flatMap(page =>
    [...page.all.items, ...page.nearby.items, ...page.recommended.items]),
    isSearch ? 'search' : intent, culture).filter(place => !featuredIds.has(idOf(place))),deferredSearch), [discovery.data, intent, culture, deferredSearch]);
  const currentCategory = CATEGORIES.find((c) => c.key === intent);
  const featureTitle = overview ? 'Nearby picks' : currentCategory?.label;
  const mainTitle = isSearch ? 'Results for “' + deferredSearch + '”' : overview ? 'More to explore' : culture ? culture.label + ' · ' + mainCards.length + ' matches' : undefined;
  const columns = fontScale > 1.25 || width < 350 ? 1 : width >= 1000 ? 4 : width >= 760 ? 3 : 2;
  const country = location.market?.country ?? 'CA';
  function choose(key: string) {
    void triggerHaptic.selection();
    select(key);
  }

  return (
    <View style={styles.screen}>
      <LinearGradient pointerEvents="none" colors={['#241F1B', '#141312', '#111110']} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
      <FlatList
        ref={list} key={columns} numColumns={columns} data={mainCards}
        keyExtractor={place => place.canonicalId || place.id}
        style={{ marginTop: insets.top }}
        contentContainerStyle={styles.content}
        columnWrapperStyle={columns > 1 ? { gap: 14 } : undefined}
        initialNumToRender={4} windowSize={5} maxToRenderPerBatch={6}
        keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={discovery.isRefetching && !discovery.isFetchingNextPage}
          onRefresh={() => { void discovery.refetch(); if (showEvents) void ticketsQuery.refetch(); }} tintColor={Colors.peach} />}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => <View style={{ width: (width - 40 - (columns - 1) * 14) / columns }}>
          <EditorialPlaceCard place={item} featured={mainCards.length===1 || columns===1} onPress={() => openPlace(item)} />
        </View>}
        ListHeaderComponent={<View style={{ gap: 16 }}>
        <View style={styles.filterRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={'Change city, currently ' + location.label}
            onPress={() => setLocationOpen(true)} style={styles.locationButton}>
            <MapPin size={16} color={Colors.peach} />
            <Text style={styles.locationText} numberOfLines={1}>{location.label}</Text>
            <ChevronDown size={15} color={Colors.peach} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Show these results on Maps"
            onPress={() => router.navigate({ pathname: '/(tabs)/maps', params: { category: intent, search: deferredSearch, focusId: '', request: String(Date.now()) } })}
            style={[styles.chip,{ backgroundColor: Colors.peach }]}>
            <MapIcon size={17} color={Colors.inkDark} /><Text style={[styles.categoryLabel,styles.categoryLabelActive]}>Map</Text>
          </Pressable>
        </View>
        <View style={styles.filterRow}>
          <Text accessibilityRole="header" style={styles.title}>Discover</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose a culture" onPress={() => setCultureOpen(true)} style={styles.chip}>
            <Globe2 size={17} color={Colors.peach} /><Text numberOfLines={1} style={styles.cultureText}>{culture?.label || 'Culture'}</Text>
          </Pressable>
          {culture ? <Pressable accessibilityRole="button" accessibilityLabel="Clear culture" onPress={clear} style={styles.chip}><X size={16} color={Colors.ink}/></Pressable> : null}
        </View>
        <DiscoverSearch key={intent + location.label} value={search} city={location.city} market={location.market} onSearch={value => {setSearch(value); if (value) setIntent('discover');}} />
        {isSearch ? <View style={{ gap: 8 }}>

          {feed?.understanding?.notices?.map(notice => <Text key={notice} style={styles.sectionSub}>{notice}</Text>)}
        </View> : null}
        <View style={{ gap: 4 }}>
          <View style={styles.filterRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Change activity" onPress={() => setCategoriesExpanded(true)}
              style={[styles.filterRow, { minHeight:44, flex:1 }]}>
              <Text style={[styles.sectionTitle,{flexShrink:1}]}>{overview || isSearch || intent === 'discover' ? 'Activities' : currentCategory?.label}</Text>
              <View style={{flexDirection:'row', alignItems:'center',gap:7}}>
                <SlidersHorizontal size={16} color={Colors.peach}/><Text style={styles.cultureText}>{overview ? 'See all' : 'Change'}</Text>
              </View>
            </Pressable>
            {!overview && (isSearch || intent !== 'discover') ? <Pressable accessibilityRole="button" accessibilityLabel="Clear activity and search" style={styles.chip} onPress={() => choose('discover')}><X color={Colors.ink} size={16}/></Pressable> : null}
          </View>
          {overview ? <ActivityStrip country={country} active="discover" onSelect={choose} /> : null}
        </View>

        {discovery.isLoading ? (
          <ScreenLoading label="Finding places…" />
        ) : discovery.isError && !feed ? (
          <ScreenMessage title="Discover could not load" body="Check your connection and try again."
            action={<PrimaryButton label="Try again" onPress={() => discovery.refetch()} />} />
        ) : feed?.supported === false ? (
          <ScreenMessage title={'Discovery unavailable for ' + location.city} body={unsupportedLocationMessage(location, feed.reason)} />
        ) : (
          <>
            {!isSearch && nearbyCards.length ? (
              <View style={styles.section}>
                <View style={styles.featureHead}><View style={{ flex: 1, gap: 4 }}><Text style={styles.sectionTitle}>{featureTitle}</Text></View></View>
                <AppleScrollRail bleedMargin={20} snapToInterval={featureWidth + 14} decelerationRate="fast" contentContainerStyle={styles.featureRail}>
                  {nearbyCards.map((place) => <View key={place.id} style={{ width: featureWidth }}><EditorialPlaceCard place={place} featured onPress={() => openPlace(place)} /></View>)}
                </AppleScrollRail>
              </View>
            ) : null}

            {/* Live Show Drops & Tickets Rail - shown on main discover */}
            {showEvents && ticketsQuery.data?.length ? (
              <View style={styles.section}>
                <View style={styles.featureHead}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.sectionTitle}>Coming up</Text>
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

                        <Text style={styles.ticketDropTitle} numberOfLines={1}>
                          {ticket.title}
                        </Text>
                        <Text style={styles.ticketDropMeta} numberOfLines={1}>
                          {ticket.subtitle || ticket.city}
                        </Text>
                        <AddToCalendar entry={cityEntry(ticket)} />
                      </View>
                    </Pressable>
                  ))}
                </AppleScrollRail>
              </View>
            ) : null}

            {/* Cinema Room & Movie Trailers Rail - shown on main discover */}
            {overview && cinemaMovies.length ? (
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
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Picked for you</Text>
                <AppleScrollRail bleedMargin={20} contentContainerStyle={styles.featureRail}>
                  {recommendedCards.map(place => <View key={place.id} style={{width: 172}}>
                    <EditorialPlaceCard place={place} onPress={() => openPlace(place)} />
                  </View>)}
                </AppleScrollRail>
              </View>
            ) : null}
            {mainCards.length ? (mainTitle ? <Text style={styles.sectionTitle}>{mainTitle}</Text> : null) : !featuredIds.size && !(showEvents && ticketsQuery.data?.length) ?
              <Text style={styles.empty}>{feed?.liveSearch?.status === 'unavailable' ?
                'Live search is unavailable. Pull down to retry.' :
                'No confirmed matches in ' + location.label + (discovery.hasNextPage ? ' on this page. Try loading more.' : culture ? '. Change the activity or clear the culture lens.' : '. Try another activity or search.')}</Text> : null}
          </>
        )}
        </View>}
        ListFooterComponent={<View style={{ gap: 12 }}>
            {discovery.isError ? <Text style={styles.empty}>{discovery.isFetchNextPageError ? 'More places could not load. Your current results are still here.' : 'Could not refresh places. Your current results are still here.'}</Text> : null}
            {discovery.hasNextPage ? <PrimaryButton
              label={discovery.isFetchNextPageError ? 'Try loading more again' : 'Load more places'}
              variant="secondary"
              loading={discovery.isFetchingNextPage}
              disabled={discovery.isFetching}
              onPress={() => { if (!discovery.isFetching) void discovery.fetchNextPage(); }}
            /> : null}
        </View>}
      />
      <Modal visible={categoriesExpanded} transparent animationType="slide" onRequestClose={() => setCategoriesExpanded(false)}>
        <View style={{ flex:1, justifyContent:'flex-end', backgroundColor:'#0008' }}>
          <Pressable accessibilityLabel="Dismiss activities" style={StyleSheet.absoluteFill} onPress={() => setCategoriesExpanded(false)} />
          <View style={{ maxHeight:'85%', backgroundColor:'#1c1a18', borderTopLeftRadius:30, borderTopRightRadius:30, padding:20 }}>
            <View style={[styles.filterRow,{ marginBottom:16 }]}>
              <Text style={styles.sectionTitle}>All activities</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close activities" style={styles.chip} onPress={() => setCategoriesExpanded(false)}><X size={18} color={Colors.ink}/></Pressable>
            </View>
            <ScrollView contentContainerStyle={{flexDirection:'row', flexWrap:'wrap', gap:9, paddingBottom:insets.bottom+18}}>
              {CATEGORIES.map(({ key, label }) => {
                const selected = !isSearch && intent === key;
                return <Pressable key={key} accessibilityRole="button" accessibilityState={{selected}} onPress={() => choose(key)}
                  style={[styles.chip,selected && {backgroundColor:Colors.peach}]}>
                  {selected ? <Check size={14} color={Colors.inkDark}/> : null}
                  <Text style={[styles.categoryLabel, selected && styles.categoryLabelActive]}>{key === 'discover' ? 'All places' : label}</Text>
                </Pressable>;
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <LocationPicker visible={locationOpen} onClose={() => setLocationOpen(false)} />
      <CulturePicker visible={cultureOpen} onClose={() => setCultureOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex:1, backgroundColor:'#151413' },
  featureHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  featureRail: { gap: 14, paddingRight: 2 },
  content: { paddingHorizontal: 20, paddingBottom: 40, paddingTop: 8, gap: 20 },
  title: { color: Colors.ink, fontFamily: Fonts.display, fontSize: 35, letterSpacing: -1, flexShrink:1 },
  locationButton: { flex:1, flexDirection:'row', alignItems:'center', minHeight:44, gap:6 },
  locationText: { color: Colors.peach, fontFamily: Fonts.uiSemiBold, fontSize: 16, flexShrink:1 },
  filterRow: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:8 },
  chip: { paddingHorizontal:14, minHeight:44, backgroundColor:Colors.glassPill, borderRadius:24, flexDirection:'row', alignItems:'center', gap:7, flexShrink:1 },
  cultureText: { color: Colors.peach, fontSize:14, fontFamily:Fonts.uiMedium, flexShrink:1 },
  categoryLabel: { fontFamily: Fonts.uiMedium, fontSize: 14, color: Colors.textPrimary },
  categoryLabelActive: { color: Colors.inkDark, fontFamily: Fonts.uiSemiBold },
  section: {
    marginTop: 6,
    gap: 12,
  },

  sectionTitle: {
    flexShrink:1,
    color: Colors.ink,
    fontFamily: Fonts.display,
    fontSize: 23,
    fontWeight: '600',
    letterSpacing: -0.4,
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
    borderColor: 'rgba(248, 245, 239, 0.08)',
    backgroundColor: 'rgba(248, 245, 239, 0.035)',
    padding: Spacing.md,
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
