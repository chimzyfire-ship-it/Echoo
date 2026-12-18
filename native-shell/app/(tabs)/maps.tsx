import { TourPressable, useWalkthrough } from '@/src/components/first-use/walkthrough';
import { isDark } from '@/src/theme/appearance';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Tabs, useIsFocused, useLocalSearchParams } from 'expo-router';
import {
  Dices,
  Route,
  Sparkles,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Bookmark,
  CalendarDays,
  ChevronDown,
  Coffee,
  Compass,
  Frame,
  Landmark,
  List,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Martini,
  Moon,
  Music2,
  Search,
  Sun,
  Trees,
  Utensils,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MapView, { Polyline, Marker, PROVIDER_GOOGLE, type LatLng, type Region } from 'react-native-maps';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { eventPins, surprisePool, trendingCount } from '@/src/maps/picks';
import { getTicketsForSale } from '@/src/services/api';
import { FlowSheet } from '@/src/maps/flow-sheet';
import { flowEntry, toggleStop } from '@/src/maps/flow';
import { useOpenCalendar } from '@/src/calendar/shared';
import { matchesMood, suggestedMood, type Mood } from '@/src/maps/moods';
import { MoodSheet } from '@/src/maps/mood-sheet';
import { localContext } from '@/src/services/discovery-daily';
import { displayAfter, type Display } from '@/src/maps/display';
import { tabBarStyle } from '@/src/theme/tab-bar';
import { mapBubbles, descriptions } from '@/src/maps/bubbles';
import { areaZone } from '@/src/services/browse';
import { activeEvent } from '@/src/services/activities';
import { PlaceCredit } from '@/src/components/place-credit';
import { FilterSheet } from '@/src/maps/filter-sheet';
import { SwipeCard } from '@/src/maps/swipe-card';
import { passesFilters, type Filters } from '@/src/maps/model';
import { dayKey } from '@/src/calendar/model';
import { readEntries } from '@/src/calendar/storage';
import { LocationPicker } from '@/src/components/location-picker';
import { mapStyle, VenueMarker } from '@/src/maps/markers';
import {
  areaIssue,
  bounds,
  canPlot,
  cityRegion,
  clusterRegion,
  clusters,
  fitRegion,
  hasPoint,
  inside,
  planStops,
  plotItems,
  regionAround,
  uniquePlaces,
  type Cluster,
  type MapItem,
} from '@/src/maps/model';
import { PlaceRow } from '@/src/maps/place-row';
import { ResultsSheet } from '@/src/maps/results-sheet';
import { useSavedPlaces } from '@/src/maps/saved';
import type { DiscoveryCard, EchooLocation, SearchArea } from '@/src/models';
import { useAuth } from '@/src/providers/auth-provider';
import { useCulture } from '@/src/providers/culture-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { DISCOVER_CATEGORIES, filteredPlaces } from '@/src/services/discover-categories';
import { discoveryQuery } from '@/src/services/discovery-query';
import { getCachedPlace } from '@/src/services/place-cache';
import { Colors, Fonts } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

const extra = Constants.expoConfig?.extra;
const expoGo = Constants.appOwnership === 'expo';
const google =
  Platform.OS === 'android' ? expoGo || !!extra?.androidMapsConfigured : !expoGo && !!extra?.iosMapsConfigured;
const hasMap = google || Platform.OS === 'ios';
const layers = [
  ['discover', 'All', Compass],
  ['food', 'Food', Utensils],
  ['cafes', 'Cafés', Coffee],
  ['nightlife', 'Nightlife', Martini],
  ['events', 'Events', CalendarDays],
  ['parks', 'Parks', Trees],
  ['music', 'Music', Music2],
  ['art', 'Art', Landmark],
  ['saved', 'Saved here', Bookmark],
  ['plans', 'My plans', CalendarDays],
] as const;

type Shortcut = { request?: string; search?: string; category?: string; focusId?: string };

export default function MapsScreen() {
  const params = useLocalSearchParams<Shortcut>();
  return <MapLaunch key={params.request} params={params} />;
}

function MapLaunch({ params }: { params: Shortcut }) {
  const { location } = useEchooLocation();
  const { user } = useAuth();
  const scope = JSON.stringify([
    user?.id,
    location.city,
    location.market,
    location.latitude,
    location.longitude,
  ]);
  // A shortcut from Discover or a place is consumed once. A later city switch
  // cannot bring back an earlier venue even when the route params survive.
  const [launchScope] = useState(scope);
  const valid = launchScope === scope;
  const focus = valid && typeof params.focusId === 'string' ? getCachedPlace(params.focusId) : null;
  return (
    <MapExplorer
      key={scope}
      location={location}
      focus={focus}
      search={valid && typeof params.search === 'string' ? params.search.slice(0, 160) : ''}
      category={
        valid && DISCOVER_CATEGORIES.some((c) => c.key === params.category) ? params.category! : 'discover'
      }
    />
  );
}

type Inputs = { location: EchooLocation; focus: DiscoveryCard | null; search: string; category: string };

function MapExplorer({ location, focus, search, category }: Inputs) {
  const insets = useSafeAreaInsets();
  const active = useIsFocused();
  const reduced = useReducedMotion();
  const { user, profile } = useAuth();
  const zone = areaZone(location);
  const { active: culture } = useCulture();
  const { useDeviceLocation, isResolving } = useEchooLocation();
  const country = location.market?.country || 'CA';
  const map = useRef<MapView>(null);
  const home = useMemo(() => cityRegion(location), [location]);
  const [target, setTarget] = useState(() =>
    focus && (focus.country || 'CA') === country ? uniquePlaces([focus])[0] : undefined,
  );
  const [initial] = useState(() => (target && canPlot(target, google) ? regionAround(target) : home));
  const [region, setRegion] = useState(initial);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [area, setArea] = useState<SearchArea>();
  const [cityOpen, setCityOpen] = useState(false);
  const [expanded, setExpanded] = useState(!hasMap || !!(target && !canPlot(target, google)));
  const touring = !!useWalkthrough()?.step;
  const [display, setDisplay] = useState<Display>('browse');
  const full = !touring && hasMap && display !== 'browse';
  const quiet = full && display === 'quiet';
  const header = !full || display === 'search' || expanded;
  const tabOptions = useMemo(
    () => ({
      tabBarStyle: full ? { display: 'none' as const } : tabBarStyle(insets.bottom),
    }),
    [full, insets.bottom],
  );
  const [dark, setDark] = useState(isDark);
  const style = useMemo(() => mapStyle(dark), [dark]);
  const [layer, setLayer] = useState(category);
  const [mood, setMood] = useState<Mood>();
  const [moodsOpen, setMoodsOpen] = useState(false);
  const [draft, setDraft] = useState(search);
  const [term, setTerm] = useState(search);
  const [pin, setPin] = useState<MapItem>();
  const [selected, setSelected] = useState<string | undefined>(target?.id);
  const calendar = useOpenCalendar();
  const [flow, setFlow] = useState<MapItem[]>([]);
  const [flowOpen, showFlow] = useState(false);
  const [group, setGroup] = useState<string[]>();
  const saved = useSavedPlaces();
  const savedIds = useMemo(() => new Set(saved.data), [saved.data]);
  const plans = layer === 'plans';
  const bookmarks = layer === 'saved';
  const browsing = !plans && !bookmarks;
  const agenda = useQuery({
    queryKey: ['agenda', user?.id],
    enabled: !!user && plans && active,
    queryFn: () => readEntries(user!.id),
    staleTime: 30_000,
    retry: false,
  });
  // Reuse already-loaded local places while a mood search is in flight.
  const base = useInfiniteQuery({ ...discoveryQuery('discover', '', location, culture, area), enabled: false });
  const feed = useInfiniteQuery({
    ...discoveryQuery(
      browsing ? layer : 'discover',
      browsing ? mood?.query || term : '',
      location,
      culture,
      area,
    ),
    enabled: active && browsing && !target,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchInterval:
      active && browsing && !target
        ? layer === 'events' || mood?.key === 'late' || mood?.key === 'spontaneous'
          ? 240000
          : 900000
        : false,
  });
  const eventMarket = useMemo(
    () =>
      area && location.market
        ? { ...location.market, lat: (area.north + area.south) / 2, lng: (area.west + area.east) / 2 }
        : location.market,
    [area, location.market],
  );
  const includeEvents = active && !target && !term && !mood && (layer === 'discover' || layer === 'events');
  const events = useQuery({
    queryKey: ['tickets-for-sale', eventMarket, location.city, '', undefined, undefined],
    enabled: includeEvents,
    queryFn: ({ signal }) => getTicketsForSale(location.city, signal, eventMarket),
    staleTime: 120000,
    refetchInterval: includeEvents ? 300000 : false,
    retry: false,
  });
  const [filters, setFilters] = useState<Filters>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const [day, setDay] = useState('');
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    tick(Date.now());
    const timer = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, [active]);
  const context = useMemo(() => localContext(now, zone, base.data?.pages[0]?.weather), [now, zone, base.data]);
  const allItems = useMemo(() => {
    if (plans) return planStops(agenda.data ?? [], home, now);
    const cards = [...(feed.data?.pages ?? []), ...(mood ? (base.data?.pages ?? []) : [])].flatMap((page) => [
      ...page.all.items,
      ...page.nearby.items,
      ...page.recommended.items,
    ]);
    if (includeEvents) {
      const seen = new Set(
        cards
          .filter((c) => c.type === 'event')
          .map((c) => c.title.toLowerCase() + '|' + Date.parse(c.startsAt || '') + '|' + c.city),
      );
      for (const row of eventPins(events.data ?? [], country)) {
        const key = row.title.toLowerCase() + '|' + Date.parse(row.startsAt || '') + '|' + row.city;
        if (!seen.has(key)) {
          cards.push(row);
          seen.add(key);
        }
      }
    }
    if (bookmarks) {
      const local = bounds({ ...home, latitudeDelta: 0.9, longitudeDelta: 1.5 });
      const known = (saved.data ?? []).map(getCachedPlace).filter((p): p is DiscoveryCard => !!p);
      return uniquePlaces([...cards, ...known]).filter(
        (item) => savedIds.has(item.id) && item.place?.country === country && inside(item, local),
      );
    }
    const filtered = filteredPlaces(
      mood ? cards.filter((c) => matchesMood(c, mood.key, now)) : cards,
      term ? 'search' : layer,
      culture,
    );
    return uniquePlaces(target?.place ? [target.place, ...filtered] : filtered, area);
  }, [
    now,
    includeEvents,
    events.data,
    mood,
    base.data,
    culture,
    agenda.data,
    area,
    bookmarks,
    country,
    feed.data,
    home,
    layer,
    plans,
    saved.data,
    savedIds,
    target,
    term,
  ]);
  const days = plans ? [...new Set(allItems.map((i) => dayKey(i.plan!.start)))] : [];
  const currentDay = days.includes(day) ? day : days[0];
  const origin = area
    ? { latitude: (area.north + area.south) / 2, longitude: (area.east + area.west) / 2 }
    : home;
  const items = useMemo(
    () =>
      plans
        ? allItems.filter((i) => dayKey(i.plan!.start) === currentDay)
        : allItems.filter(
            (i) =>
              (i.place?.type !== 'event' || activeEvent(i.place, now, zone)) &&
              passesFilters(i, filters, origin, now),
          ),
    [plans, allItems, currentDay, now, zone, filters, origin.latitude, origin.longitude],
  );
  const pins = useMemo(() => plotItems(items, google), [items]);
  const mappedFlow = useMemo(() => (plans ? [] : plotItems(flow, google)), [plans, flow]);
  const routeIds = useMemo(() => new Set(mappedFlow.map((s) => s.id)), [mappedFlow]);
  const groups = useMemo(
    () =>
      clusters(
        pins.filter((p) => !routeIds.has(p.id)),
        region,
        size.width,
        size.height,
      ),
    [pins, region, size, routeIds],
  );
  const current = bounds(region);
  const visible = pins.filter((item) => inside(item, current));
  const choice =
    pin && inside(pin, current)
      ? pin
      : (visible.find((item) => item.id === selected) ??
        mappedFlow.find((item) => item.id === selected && inside(item, current)) ??
        (full ? undefined : visible[0]));
  useEffect(() => {
    if (!active || !full) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (expanded) showList(false);
      else if (choice) {
        setPin(undefined);
        setSelected(undefined);
      } else setDisplay((d) => displayAfter(d, 'back'));
      return true;
    });
    return () => back.remove();
  }, [active, full, expanded, choice]);
  const surprises = surprisePool(visible, now, choice?.id);
  function roll() {
    const pick = surprises[Math.floor(Math.random() * surprises.length)];
    if (!pick) return;
    choose(pick, false);
    animate(regionAround(pick, Math.min(0.02, region.latitudeDelta)));
  }
  const bubbles = useMemo(
    () => mapBubbles(groups, region, size, choice?.id, now, zone, savedIds, profile),
    [groups, region, size, choice?.id, now, zone, savedIds, profile],
  );
  const reason = choice && bubbles.get(choice.id)?.reason;
  const openData = [...visible, ...mappedFlow].some((i) => i.place?.source === 'openstreetmap');
  function toggleFlow(item: MapItem) {
    const next = toggleStop(flow, item);
    if (next === flow) {
      Alert.alert('Your Flow has three stops', 'Remove a stop before adding another.');
      return;
    }
    void triggerHaptic.selection();
    setFlow(next);
  }
  function rowProps(item: MapItem) {
    return {
      item,
      zone,
      distance,
      stop: flow.findIndex((s) => s.id === item.id) + 1,
      toggleFlow: item.place?.type === 'place' ? toggleFlow : undefined,
    };
  }
  const rows = group ? items.filter((item) => group.includes(item.id)) : items;
  const partial = pins.length < items.length;
  const providerDown = browsing && feed.data?.pages[0]?.liveSearch?.status === 'unavailable';
  const result = plans ? agenda : bookmarks ? saved : feed;
  const error = result.isError || (browsing && feed.data?.pages[0]?.supported === false);
  const more = browsing && feed.hasNextPage && !group;
  const issue = areaIssue(region, country);
  const distance = location.mode === 'gps' && !area && !bookmarks;
  const caption = layer === 'discover' ? 'Places' : DISCOVER_CATEGORIES.find((c) => c.key === layer)?.label;
  const trendingHere = group
    ? rows.filter((r) => r.place?.trending && !r.place.placement?.sponsored).length
    : 0;
  const heading = group
    ? trendingHere >= 2
      ? trendingHere + ' trending here'
      : 'At this spot'
    : plans
      ? 'Upcoming stops'
      : bookmarks
        ? 'Saved here'
        : mood?.label || term || caption;
  const count = expanded ? rows.length : visible.length;
  const title =
    (plans && pins.length > 1 ? 'Stop order' : heading || 'Places') +
    ' · ' +
    count +
    (expanded ? ' results' : ' on map') +
    (!expanded && partial ? ' · ' + items.length + ' in list' : '');

  function animate(destination: Region) {
    map.current?.animateToRegion(destination, reduced ? 0 : 280);
  }
  function clearSelection() {
    setSelected(undefined);
    setTarget(undefined);
    setPin(undefined);
    setGroup(undefined);
  }
  function setMode(action: Parameters<typeof displayAfter>[1]) {
    Keyboard.dismiss();
    setDisplay((d) => displayAfter(d, action));
    if (action === 'tap' || action === 'pan' || action === 'expand') {
      setPin(undefined);
      setSelected(undefined);
    }
  }
  function changeLayer(key: string, query = '') {
    void triggerHaptic.selection();
    Keyboard.dismiss();
    clearSelection();
    setMode('select');
    setMood(undefined);
    setLayer(key);
    setFilters({});
    setDraft(query);
    setTerm(query);
    if (key === 'plans' || key === 'saved') {
      setArea(undefined);
      animate(home);
    }
  }
  function chooseMood(next?: Mood) {
    setMoodsOpen(false);
    changeLayer('discover');
    setMood(next);
  }
  function showList(value: boolean) {
    setGroup(undefined);
    setMode('select');
    setExpanded(value || !hasMap);
  }
  function choose(item: MapItem, center: boolean) {
    void triggerHaptic.selection();
    setSelected(item.id);
    setPin(undefined);
    showList(false);
    if (center) animate(regionAround(item));
  }
  function selectCluster(cluster: Cluster) {
    if (cluster.items.length === 1) return choose(cluster.items[0], false);
    if (trendingCount(cluster) >= 2) void triggerHaptic.selection();
    const next = clusterRegion(cluster, region);
    if (next) return animate(next);
    setGroup(cluster.items.map((item) => item.id));
    setExpanded(true);
  }
  function drop(point: LatLng) {
    if (!hasPoint(point)) return;
    void triggerHaptic.light();
    setMode('select');
    setPin({
      ...point,
      id: 'pin',
      title: 'Pinned spot',
      address: point.latitude.toFixed(5) + ', ' + point.longitude.toFixed(5),
    });
  }
  function fit() {
    const next = fitRegion(pins);
    if (next) {
      setPin(undefined);
      animate(next);
    }
  }
  function resetCity() {
    clearSelection();
    setArea(undefined);
    animate(home);
  }
  async function locate() {
    if (location.mode === 'gps') return resetCity();
    if (!(await useDeviceLocation())) setCityOpen(true);
  }
  function submitArea() {
    if (issue === 'Change country') return setCityOpen(true);
    if (issue) return animate(regionAround(region, 0.16));
    clearSelection();
    const next = bounds(region);
    if (JSON.stringify(next) === JSON.stringify(area)) void feed.refetch();
    else setArea(next);
    if (!google && !full) setExpanded(true);
  }

  function refresh() {
    void result.refetch();
    if (includeEvents) void events.refetch();
  }
  const message =
    result.isLoading || (includeEvents && events.isLoading)
      ? 'Finding places…'
      : includeEvents && events.isError && !items.length
        ? 'Event listings are unavailable. Try again.'
        : error
          ? area
            ? 'Area search unavailable. Return to city results or retry.'
            : 'Could not load results. Try again.'
          : providerDown && !items.length
            ? 'Live search is temporarily unavailable.'
            : allItems.length && !items.length
              ? 'No matches. Adjust your filters or load more from the list.'
              : mood
                ? 'No verified matches for this mood here. Try another mood or area.'
                : bookmarks
                  ? 'Save a place to find it here when it’s loaded in this city.'
                  : plans
                    ? 'Add a nearby place to your calendar to see it here.'
                    : 'No matches here. Try a different category or area.';
  const notice = (
    <View style={s.notice}>
      <Text style={s.note}>{message}</Text>
      {mood && !result.isLoading && (
        <Pressable onPress={() => chooseMood()} accessibilityRole="button" style={s.button}>
          <Text style={s.retry}>Clear mood</Text>
        </Pressable>
      )}
      {error || providerDown || (includeEvents && events.isError) ? (
        <Pressable accessibilityRole="button" style={s.button} onPress={refresh}>
          <Text style={s.retry}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
  const empty = items.length ? (
    <Pressable style={s.notice} accessibilityRole="button" onPress={() => setExpanded(true)}>
      <Text style={s.note}>
        {partial
          ? 'Open the list for more places and directions.'
          : 'No pins in view. Open the list to find a result.'}
      </Text>
    </Pressable>
  ) : (
    notice
  );

  return (
    <View
      style={[
        s.screen,
        { paddingTop: header ? Math.max(insets.top, 8) : 0, paddingBottom: full ? insets.bottom : 0 },
      ]}
    >
      <Tabs.Screen options={tabOptions} />
      {header && (
        <>
          <View style={s.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Change location, currently ' + location.label}
              onPress={() => setCityOpen(true)}
              style={s.city}
            >
              <MapPin color={Colors.peach} size={20} />
              <Text style={s.cityName} numberOfLines={1}>
                {location.city}
              </Text>
              <ChevronDown color={Colors.peach} size={17} />
            </Pressable>
            {area ? (
              <Pressable onPress={resetCity} accessibilityRole="button" style={s.button}>
                <Text style={s.retry}>Reset area</Text>
              </Pressable>
            ) : null}
            {hasMap && !expanded && (
              <Pressable
                accessibilityLabel={full ? 'Exit full screen' : 'Enter full screen'}
                accessibilityRole="button"
                style={s.button}
                onPress={() => setMode(full ? 'exit' : 'expand')}
              >
                {full ? <Minimize2 size={20} color={Colors.ink} /> : <Maximize2 size={20} color={Colors.ink} />}
              </Pressable>
            )}
            {hasMap ? (
              <Pressable onPress={() => showList(!expanded)} accessibilityRole="button" style={s.toggle}>
                {expanded ? <MapIcon size={17} color={Colors.ink} /> : <List size={18} color={Colors.ink} />}
                <Text style={s.text}>{expanded ? 'Map' : 'List'}</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={s.search}>
            <Search size={19} color={Colors.textSecondary} />
            <TextInput
              autoFocus={full && !expanded}
              style={s.input}
              value={draft}
              onChangeText={setDraft}
              returnKeyType="search"
              maxLength={160}
              accessibilityLabel="Search places"
              autoCorrect={false}
              placeholderTextColor={Colors.textSecondary}
              onSubmitEditing={() => changeLayer('discover', draft.trim())}
              placeholder={area ? 'Search this area' : 'Find a place or activity'}
            />
            {draft || term ? (
              <Pressable
                style={s.button}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => changeLayer('discover')}
              >
                <X size={18} color={Colors.ink} />
              </Pressable>
            ) : null}
            {!plans ? (
              <TourPressable
                tour="filters"
                accessibilityLabel="Filter map results"
                accessibilityRole="button"
                style={s.button}
                onPress={() => setFilterOpen(true)}
              >
                <SlidersHorizontal
                  size={20}
                  color={Object.values(filters).some((v) => v != null) ? Colors.gold : Colors.ink}
                />
              </TourPressable>
            ) : null}
            {result.isFetching ? <ActivityIndicator color={Colors.peach} /> : null}
          </View>
          <View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.layers}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={mood ? 'Change mood, ' + mood.label : 'Choose a mood'}
                accessibilityState={{ selected: !!mood }}
                style={[
                  s.chip,
                  {
                    backgroundColor: Colors.peachSubtle,
                    borderWidth: 1,
                    borderColor: mood ? Colors.peach : Colors.peachBorder,
                  },
                ]}
                onPress={() => setMoodsOpen(true)}
              >
                <Sparkles size={16} color={Colors.peach} />
                <Text style={[s.text, { color: Colors.peach }]}>{mood?.label || 'Mood'}</Text>
              </Pressable>
              {layers.map(([key, label, Icon]) => {
                const on = key === layer && !term && !mood;
                return (
                  <TourPressable
                    tour={key === 'food' ? 'map-food' : key === 'discover' ? 'map-all' : undefined}
                    key={key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={[s.chip, on && s.active]}
                    onPress={() => changeLayer(key)}
                  >
                    <Icon size={16} color={on ? Colors.inkDark : Colors.peach} />
                    <Text style={[s.text, on && { color: Colors.inkDark }]}>{label}</Text>
                  </TourPressable>
                );
              })}
            </ScrollView>
          </View>
          {plans && days.length ? (
            <View>
              <ScrollView horizontal contentContainerStyle={s.layers}>
                {days.map((d) => (
                  <Pressable
                    key={d}
                    accessibilityRole="button"
                    style={[s.chip, d === currentDay && s.active]}
                    onPress={() => {
                      setDay(d);
                      clearSelection();
                      const fit = fitRegion(allItems.filter((i) => dayKey(i.plan!.start) === d));
                      if (fit) animate(fit);
                    }}
                  >
                    <Text style={[s.text, d === currentDay && { color: Colors.inkDark }]}>
                      {new Date(d + 'T12:00:00').toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </>
      )}
      {moodsOpen && (
        <MoodSheet
          chosen={mood}
          suggested={suggestedMood(context.hour, !!context.sky?.rain)}
          choose={chooseMood}
          close={() => setMoodsOpen(false)}
        />
      )}
      {filterOpen ? (
        <FilterSheet
          value={filters}
          change={(f) => {
            setFilters(f);
            setGroup(undefined);
            setPin(undefined);
          }}
          close={() => setFilterOpen(false)}
          uk={country === 'GB'}
          count={items.length}
          origin={area ? 'area centre' : location.mode === 'gps' ? 'your location' : 'city centre'}
        />
      ) : null}
      {!!flow.length && !plans && (
        <Pressable
          style={[s.flow, !header && { marginTop: insets.top + 5 }]}
          accessibilityRole="button"
          onPress={() => showFlow(true)}
        >
          <Route size={17} color={Colors.peach} />
          <Text style={s.text}>My Flow · {flow.length}/3</Text>
          <Text style={[s.retry, { marginLeft: 'auto' }]}>Review</Text>
        </Pressable>
      )}
      {flowOpen && !!flow.length && (
        <FlowSheet
          stops={flow}
          change={setFlow}
          close={() => showFlow(false)}
          calendar={() => {
            showFlow(false);
            calendar(flowEntry(flow, location.city));
          }}
          fit={
            hasMap && mappedFlow.length === flow.length
              ? () => {
                  showFlow(false);
                  showList(false);
                  setSelected(undefined);
                  setPin(undefined);
                  const next = fitRegion(mappedFlow);
                  if (next) animate(next);
                }
              : undefined
          }
        />
      )}
      <ResultsSheet
        expanded={expanded}
        fixed={!hasMap}
        setExpanded={showList}
        title={title}
        map={
          hasMap ? (
            <>
              <View
                style={{ flex: 1 }}
                onLayout={(e) =>
                  setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })
                }
              >
                <MapView
                  ref={map}
                  provider={google ? PROVIDER_GOOGLE : undefined}
                  style={StyleSheet.absoluteFill}
                  initialRegion={initial}
                  userInterfaceStyle={dark ? 'dark' : 'light'}
                  customMapStyle={google ? style : undefined}
                  toolbarEnabled={false}
                  moveOnMarkerPress={false}
                  pitchEnabled={false}
                  rotateEnabled={false}
                  showsPointsOfInterests={!google}
                  onLongPress={(e) => drop(e.nativeEvent.coordinate)}
                  onPanDrag={full && !quiet ? () => setMode('pan') : undefined}
                  onPress={(e) => {
                    if (e.nativeEvent.action === 'marker-press') return;
                    if (full) setMode(choice ? 'pan' : 'tap');
                    else setPin(undefined);
                  }}
                  onRegionChangeComplete={setRegion}
                >
                  {location.mode === 'gps' && hasPoint(location) ? (
                    <Marker
                      coordinate={{ latitude: location.latitude, longitude: location.longitude }}
                      title="Your last location"
                      pinColor="#478DEF"
                    />
                  ) : null}
                  {plans && pins.length > 1 ? (
                    <Polyline
                      coordinates={pins.map(({ latitude, longitude }) => ({ latitude, longitude }))}
                      strokeColor={Colors.gold}
                      strokeWidth={3}
                      lineDashPattern={[6, 6]}
                    />
                  ) : null}
                  {mappedFlow.length > 1 && mappedFlow.length === flow.length && (
                    <Polyline
                      coordinates={mappedFlow}
                      strokeColor={Colors.gold}
                      strokeWidth={3}
                      lineDashPattern={[6, 6]}
                    />
                  )}
                  {mappedFlow.map((item) => (
                    <VenueMarker
                      key={'flow-' + item.id}
                      number={flow.findIndex((s) => s.id === item.id) + 1}
                      group={{ latitude: item.latitude, longitude: item.longitude, items: [item] }}
                      selected={choice?.id === item.id}
                      saved={savedIds.has(item.id)}
                      onPress={() => choose(item, false)}
                    />
                  ))}
                  {groups.map((cluster) => (
                    <VenueMarker
                      bubble={bubbles.get(cluster.items[0].id)}
                      saved={cluster.items.some((i) => savedIds.has(i.id))}
                      number={plans ? pins.indexOf(cluster.items[0]) + 1 : undefined}
                      key={cluster.items[0].id}
                      group={cluster}
                      selected={cluster.items.some((i) => i.id === choice?.id)}
                      onPress={() => selectCluster(cluster)}
                    />
                  ))}
                  {pin ? (
                    <Marker
                      coordinate={{ latitude: pin.latitude, longitude: pin.longitude }}
                      title={pin.title}
                      pinColor="#F77F6A"
                    />
                  ) : null}
                </MapView>
                {full && !header && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Exit full screen"
                    style={[s.tool, s.exit, { top: flow.length && !plans ? 8 : insets.top + 8 }]}
                    onPress={() => setMode('exit')}
                  >
                    <Minimize2 color={Colors.ink} size={20} />
                  </Pressable>
                )}
                {!quiet && (
                  <Animated.View
                    pointerEvents="box-none"
                    style={StyleSheet.absoluteFill}
                    entering={reduced ? undefined : FadeIn.duration(160)}
                    exiting={reduced ? undefined : FadeOut.duration(140)}
                  >
                    {full && !header && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Search and change category"
                        style={[s.tool, s.find, { top: flow.length && !plans ? 8 : insets.top + 8 }]}
                        onPress={() => setMode('search')}
                      >
                        <Search size={20} color={Colors.peach} />
                      </Pressable>
                    )}
                    {browsing ? (
                      <View
                        pointerEvents="box-none"
                        style={[
                          s.areaRow,
                          !header && { top: flow.length && !plans ? 9 : insets.top + 9, left: 62, right: 62 },
                        ]}
                      >
                        <Pressable
                          accessibilityRole="button"
                          style={s.area}
                          onPress={submitArea}
                          disabled={feed.isFetching}
                        >
                          <Search size={15} color={Colors.inkDark} />
                          <Text numberOfLines={1} style={[s.text, { color: Colors.inkDark, flexShrink: 1 }]}>
                            {issue || 'Search this area'}
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}
                    {browsing && surprises.length > 0 && size.height > 210 && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Surprise me in this area"
                        onPress={roll}
                        style={[s.tool, s.roll, { bottom: pins.length > visible.length ? 90 : 38 }]}
                      >
                        <Dices size={22} color={Colors.peach} />
                      </Pressable>
                    )}
                    {pins.length > visible.length && size.height > 170 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Fit all results on map"
                        onPress={fit}
                        style={[s.tool, s.fit]}
                      >
                        <Frame size={17} color={Colors.peach} />
                        <Text style={s.text}>Fit results</Text>
                      </Pressable>
                    ) : null}
                    <View style={s.tools}>
                      {full && !header && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Choose a mood"
                          style={s.tool}
                          onPress={() => setMoodsOpen(true)}
                        >
                          <Sparkles size={20} color={Colors.peach} />
                        </Pressable>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={dark ? 'Day map' : 'Night map'}
                        style={s.tool}
                        onPress={() => setDark(!dark)}
                      >
                        {dark ? (
                          <Sun color={Colors.peach} size={20} />
                        ) : (
                          <Moon color={Colors.peach} size={20} />
                        )}
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Use my location"
                        style={s.tool}
                        disabled={isResolving}
                        onPress={locate}
                      >
                        {isResolving ? (
                          <ActivityIndicator color={Colors.ink} />
                        ) : (
                          <LocateFixed color={Colors.info} size={22} />
                        )}
                      </Pressable>
                    </View>
                  </Animated.View>
                )}
              </View>
              {openData && (
                <PlaceCredit source="openstreetmap" style={{ paddingHorizontal: 16, paddingVertical: 3 }} />
              )}
            </>
          ) : null
        }
        preview={
          choice ? (
            <SwipeCard
              {...rowProps(choice)}
              highlight={reason && descriptions[reason]}
              items={pins}
              select={(i) => choose(i, true)}
            />
          ) : full && !error && items.length ? null : (
            empty
          )
        }
      >
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          key={[layer, term, group?.[0], area?.north, area?.west].join('-')}
          initialNumToRender={4}
          windowSize={5}
          ListHeaderComponent={
            <>
              {!hasMap ? (
                <Text style={s.banner}>
                  Map view is unavailable in this build. Open directions from any result.
                </Text>
              ) : null}
              {partial ? (
                <Text style={s.banner}>
                  Some results are available in the list only. Press and hold the map to drop your own pin.
                </Text>
              ) : null}
              {items.length && (providerDown || error) ? (
                <Text style={s.banner}>Some results are unavailable. Pull down to retry.</Text>
              ) : null}
            </>
          }
          refreshing={result.isRefetching || (includeEvents && events.isRefetching)}
          onRefresh={refresh}
          renderItem={({ item }) => (
            <View style={s.listRow}>
              <PlaceRow
                {...rowProps(item)}
                locate={hasMap && canPlot(item, google) ? () => choose(item, true) : undefined}
              />
            </View>
          )}
          ListEmptyComponent={notice}
          ListFooterComponent={
            more ? (
              <Pressable
                accessibilityRole="button"
                style={s.more}
                onPress={() => void feed.fetchNextPage()}
                disabled={feed.isFetching}
              >
                <Text style={s.retry}>
                  {feed.isFetchingNextPage
                    ? 'Loading…'
                    : feed.isFetchNextPageError
                      ? 'Retry more places'
                      : 'Load more places'}
                </Text>
              </Pressable>
            ) : undefined
          }
        />
      </ResultsSheet>
      <LocationPicker visible={cityOpen} onClose={() => setCityOpen(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  flow: {
    minHeight: 44,
    marginHorizontal: 14,
    marginBottom: 5,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.peachSubtle,
    borderRadius: 16,
    paddingHorizontal: 14,
  },
  screen: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 52, gap: 8 },
  city: { flexDirection: 'row', flex: 1, gap: 6, minHeight: 44, alignItems: 'center' },
  cityName: { fontFamily: Fonts.display, fontSize: 25, color: Colors.ink, flexShrink: 1 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 6,
  },
  text: { fontFamily: Fonts.uiSemiBold, fontSize: 14, color: Colors.ink },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.glassPill,
    borderRadius: 17,
    marginHorizontal: 16,
    paddingHorizontal: 13,
    gap: 9,
  },
  input: { flex: 1, minHeight: 46, paddingVertical: 7, color: Colors.ink, fontFamily: Fonts.ui, fontSize: 16 },
  layers: { gap: 7, paddingHorizontal: 16, paddingVertical: 10 },
  chip: {
    flexDirection: 'row',
    borderRadius: 22,
    paddingHorizontal: 14,
    gap: 6,
    minHeight: 40,
    alignItems: 'center',
    backgroundColor: Colors.glassPill,
  },
  active: { backgroundColor: Colors.peach },
  areaRow: { position: 'absolute', top: 12, left: 0, right: 0, alignItems: 'center' },
  area: {
    minHeight: 42,
    borderRadius: 23,
    paddingHorizontal: 16,
    gap: 7,
    backgroundColor: Colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 3,
  },
  exit: { position: 'absolute', right: 14, backgroundColor: Colors.cardSolid },
  find: { position: 'absolute', left: 14, backgroundColor: Colors.cardSolid },
  roll: { position: 'absolute', left: 12, backgroundColor: Colors.cardSolid },
  fit: {
    position: 'absolute',
    left: 12,
    bottom: 38,
    paddingHorizontal: 13,
    width: 'auto',
    flexDirection: 'row',
    gap: 6,
  },
  tools: { position: 'absolute', bottom: 32, right: 12, gap: 9 },
  tool: {
    width: 45,
    height: 45,
    borderRadius: 23,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.borderLight,
    elevation: 3,
  },
  button: { minHeight: 44, minWidth: 40, alignItems: 'center', justifyContent: 'center' },
  retry: { fontFamily: Fonts.uiSemiBold, fontSize: 14, color: Colors.peach },
  notice: {
    paddingHorizontal: 18,
    paddingBottom: 14,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  note: { fontFamily: Fonts.ui, color: Colors.textSecondary, flex: 1, fontSize: 15, lineHeight: 20 },
  banner: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    fontFamily: Fonts.ui,
    fontSize: 14,
    color: Colors.textSecondary,
  },
  listRow: { borderTopWidth: 1, borderColor: Colors.border, paddingTop: 14 },
  more: { paddingVertical: 18, alignItems: 'center' },
});
