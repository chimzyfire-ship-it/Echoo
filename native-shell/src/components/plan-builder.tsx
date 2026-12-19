import { TourPressable } from '@/src/components/first-use/walkthrough';
import { PlaceCredit } from './place-credit';
import { StartOuting } from './outing-actions';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Keyboard,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowUp, CalendarPlus, ChevronDown, Map, Plus, X } from 'lucide-react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useEchooLocation } from '../providers/location-provider';
import { useCulture } from '../providers/culture-provider';
import { useOpenCalendar } from '../calendar/shared';
import { mapsUrl } from '../calendar/model';
import { Colors as C, Fonts as F } from '../theme/tokens';
import { discoveryQuery } from '../services/discovery-query';
import { filteredPlaces, rankSearch } from '../services/discover-categories';
import { cachePlace, getCachedPlace } from '../services/place-cache';
import { addStop, earlier, schedule, stopId, supportsCompanion, suggestStops } from '../services/outing-draft';
import { triggerHaptic } from '../utils/haptics';
import type { DiscoveryCard } from '../models';
import { LocationPicker } from './location-picker';
import { DiscoverSearch } from './discover-search';
import { localFirst } from '../services/place-presentation';
import { useDiscoveryImage } from './use-discovery-image';

function Result({ place, add }: { place: DiscoveryCard; add: () => void }) {
  const { image, fail } = useDiscoveryImage(place);
  const router = useRouter();
  return (
    <View style={s.result}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'View ' + place.title}
        style={[s.row, { flex: 1 }]}
        onPress={() => {
          cachePlace(place);
          router.push({ pathname: '/place/[id]', params: { id: stopId(place) } });
        }}
      >
        {image ? <Image source={{ uri: image.url }} onError={() => fail(image.url)} style={s.photo} /> : null}
        <View style={s.copy}>
          <Text style={s.name} numberOfLines={2}>
            {place.title}
          </Text>
          <Text style={s.note} numberOfLines={2}>
            {place.address || place.city}
          </Text>
          <PlaceCredit source={place?.source} image={image} />
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Add ' + place.title}
        onPress={add}
        style={s.circle}
      >
        <Plus size={20} color={C.peach} />
      </Pressable>
    </View>
  );
}

export function PlanBuilder({ anchor }: { anchor?: string }) {
  const { location } = useEchooLocation();
  const { active: culture } = useCulture();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const open = useOpenCalendar();
  const focused = useIsFocused();
  const [stops, setStops] = useState<DiscoveryCard[]>(() => {
    const first = anchor && getCachedPlace(anchor);
    return first ? [first] : [];
  });
  const [budget, setBudget] = useState('');
  const [picking, pick] = useState(!stops.length);
  const [cityOpen, city] = useState(false);
  const [category, select] = useState('discover');
  const [search, setSearch] = useState('');
  const [useLens, lens] = useState(true);
  const active = useLens ? culture : null;
  const results = useInfiniteQuery({
    ...discoveryQuery(category, search, location, active),
    enabled: focused && picking,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const matches = filteredPlaces(
    results.data?.pages.flatMap((page) => [...page.all.items, ...page.nearby.items, ...page.recommended.items]) ??
      [],
    search ? 'search' : category,
    active,
  ).filter(
    (c) =>
      (c.country ?? 'CA') === (location.market?.country ?? 'CA') &&
      !stops.some((stop) => stopId(stop) === stopId(c)) &&
      c.latitude != null &&
      c.longitude != null,
  );
  const cards = search ? rankSearch(matches, search) : localFirst(matches, location.city, new Set());
  const suggested = picking ? suggestStops(stops, cards) : [];
  const entry = schedule(stops, location.city);
  const country = stops[0]?.country ?? location.market?.country;
  const currency = country === 'GB' ? '£' : country === 'US' ? 'US$' : 'CA$';
  if (entry.stops?.[0] && budget) entry.stops[0].budget = 'Planned budget · ' + currency + budget;
  const points = entry.stops?.map((p) => p.latitude + ',' + p.longitude) ?? [];
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  const chooseCity = () => city(true);
  const cancel = () => {
    if (picking && stops.length) return pick(false);
    if (!stops.length) return close();
    Alert.alert('Close this plan?', 'Unsaved stops will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Close', onPress: close, style: 'destructive' },
    ]);
  };
  return (
    <View style={[s.root, { paddingTop: Math.max(16, insets.top), paddingBottom: Math.max(insets.bottom, 16) }]}>
      <View style={s.row}>
        <TourPressable tour="plan-close" accessibilityRole="button" accessibilityLabel="Close" onPress={cancel} style={s.circle}>
          <X size={20} color={C.ink} />
        </TourPressable>
        <Pressable
          disabled={!!stops.length}
          accessibilityRole="button"
          onPress={chooseCity}
          style={[s.row, { flex: 1, justifyContent: 'center', minHeight: 44 }]}
        >
          <Text style={[s.link, { flexShrink: 1 }]} numberOfLines={1}>
            {location.label}
          </Text>
          {!stops.length ? <ChevronDown size={16} color={C.peach} /> : null}
        </Pressable>
        <View style={{ width: 44 }} />
      </View>
      {picking ? (
        <FlatList
          key={location.label}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          data={cards}
          keyExtractor={stopId}
          initialNumToRender={5}
          windowSize={5}
          ListHeaderComponent={
            <View style={{ gap: 14, paddingVertical: 12 }}>
              <Text style={s.title}>{stops.length ? 'Add a stop' : 'Where to first?'}</Text>
              <DiscoverSearch
                key={category}
                value={search}
                onSearch={(q) => {
                  setSearch(q);
                  if (q) select('discover');
                }}
                city={location.city}
                market={location.market}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
                keyboardShouldPersistTaps="handled"
              >
                {active ? (
                  <Pressable style={s.pill} onPress={() => lens(false)} accessibilityRole="button">
                    <Text style={s.link}>{active.label} ×</Text>
                  </Pressable>
                ) : null}
                {[
                  ['discover', 'All'],
                  ['food', 'Food'],
                  ['cafes', 'Cafés'],
                  ['parks', 'Parks'],
                  ['art', 'Art'],
                  ['music', 'Music'],
                  ['nightlife', 'Nightlife'],
                ].map(([key, label]) => {
                  const on = !search && category === key;
                  return (
                    <TourPressable tour={key === 'food' ? 'plan-food' : undefined}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      key={key}
                      style={[s.pill, on && s.active]}
                      onPress={() => {
                        Keyboard.dismiss();
                        select(key);
                        setSearch('');
                      }}
                    >
                      <Text style={[s.label, on && s.dark]}>{label}</Text>
                    </TourPressable>
                  );
                })}
              </ScrollView>
              {suggested.length > Math.max(stops.length, 1) ? (
                <Pressable
                  accessibilityRole="button"
                  style={s.shortcut}
                  onPress={() => {
                    Keyboard.dismiss();
                    suggested.forEach(cachePlace);
                    setStops(suggested);
                    pick(false);
                    setSearch('');
                    select('discover');
                  }}
                >
                  <Text style={s.link}>
                    {stops.length ? 'Add nearby stops' : 'Suggest a ' + suggested.length + '-stop outing'} ↗
                  </Text>
                </Pressable>
              ) : null}
              {!stops.length && supportsCompanion(location) ? (
                <Pressable
                  accessibilityRole="button"
                  style={s.shortcut}
                  onPress={() => router.push({ pathname: '/planner', params: { mode: 'suggest' } })}
                >
                  <Text style={s.link}>Custom request ↗</Text>
                </Pressable>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <Result
              place={item}
              add={() => {
                Keyboard.dismiss();
                void triggerHaptic.selection();
                cachePlace(item);
                setStops(addStop(stops, item));
                pick(false);
                setSearch('');
                select('discover');
              }}
            />
          )}
          ListEmptyComponent={
            results.isLoading ? (
              <ActivityIndicator color={C.peach} />
            ) : (
              <Text style={s.note}>
                {results.isError ? 'Places unavailable.' : 'No matches. Try another activity.'}
              </Text>
            )
          }
          ListFooterComponent={
            results.isError || results.hasNextPage ? (
              <Pressable
                accessibilityRole="button"
                style={s.shortcut}
                disabled={results.isFetching}
                onPress={() =>
                  results.isError && !results.isFetchNextPageError
                    ? void results.refetch()
                    : void results.fetchNextPage()
                }
              >
                <Text style={s.link}>
                  {results.isFetching ? 'Loading…' : results.isError ? 'Retry' : 'More places'}
                </Text>
              </Pressable>
            ) : undefined
          }
        />
      ) : (
        <>
          <ScrollView contentContainerStyle={{ paddingVertical: 16, gap: 14 }}>
            <Text style={s.title}>Your outing</Text>
            {stops.map((stop, i) => (
              <View key={stopId(stop)} style={s.stop}>
                <Text style={s.number}>{i + 1}</Text>
                <View style={s.copy}>
                  <Text style={s.name}>{stop.title}</Text>
                  <Text style={s.note}>{stop.address || stop.city}</Text>
                  <PlaceCredit source={stop.source} />
                </View>
                {i > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Move ' + stop.title + ' earlier'}
                    style={s.circle}
                    onPress={() => setStops(earlier(stops, i))}
                  >
                    <ArrowUp size={18} color={C.peach} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'Remove ' + stop.title}
                  style={s.circle}
                  onPress={() => {
                    setStops(stops.filter((s) => s !== stop));
                    if (stops.length === 1) {
                      setBudget('');
                      pick(true);
                    }
                  }}
                >
                  <X size={17} color={C.ink} />
                </Pressable>
              </View>
            ))}
            {stops.length < 3 ? (
              <Pressable accessibilityRole="button" style={[s.row, s.shortcut]} onPress={() => pick(true)}>
                <Plus size={17} color={C.peach} />
                <Text style={s.link}>Add another stop</Text>
              </Pressable>
            ) : null}
            <View style={s.row}>
              <Text style={s.label}>Budget · {currency}</Text>
              <TextInput
                accessibilityLabel={'Optional outing budget in ' + currency}
                keyboardType="number-pad"
                placeholder="Optional"
                placeholderTextColor={C.textSecondary}
                maxLength={6}
                value={budget}
                onChangeText={(value) => setBudget(value.replace(/[^0-9]/g, ''))}
                style={[s.label, { flex: 1, minHeight: 44, textAlign: 'right' }]}
              />
            </View>
          </ScrollView>
          {points.length === stops.length && <StartOuting entry={entry} />}
          {points.length === stops.length ? (
            <Pressable
              style={[s.row, s.shortcut]}
              accessibilityRole="link"
              onPress={() => void Linking.openURL(mapsUrl(points)).catch(() => Alert.alert('Could not open maps'))}
            >
              <Map size={18} color={C.peach} />
              <Text style={s.link}>View in Google Maps</Text>
            </Pressable>
          ) : null}
          <Pressable style={[s.row, s.primary]} accessibilityRole="button" onPress={() => open(entry)}>
            <CalendarPlus size={20} color={C.inkDark} />
            <Text style={[s.label, s.dark]}>Choose date &amp; time</Text>
          </Pressable>
        </>
      )}
      <LocationPicker visible={cityOpen} onClose={() => city(false)} />
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.background, paddingHorizontal: 18, gap: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderColor: C.border,
  },
  stop: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderRadius: 20,
    gap: 6,
    backgroundColor: C.surface,
  },
  number: { fontFamily: F.display, fontSize: 22, color: C.peach, width: 24 },
  name: { fontFamily: F.uiSemiBold, fontSize: 17, color: C.ink },
  copy: { flex: 1, gap: 3 },
  photo: { width: 62, height: 68, borderRadius: 14 },
  title: { fontFamily: F.display, fontSize: 32, color: C.ink, letterSpacing: -0.8 },
  circle: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: C.glassPill,
  },
  link: { color: C.peach, fontFamily: F.uiSemiBold, fontSize: 16 },
  label: { fontFamily: F.uiSemiBold, color: C.ink, fontSize: 15 },
  dark: { color: C.inkDark },
  note: { fontFamily: F.ui, fontSize: 14, color: C.textSecondary },
  pill: {
    borderRadius: 22,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: C.glassPill,
  },
  active: { backgroundColor: C.peach },
  shortcut: { justifyContent: 'center', alignItems: 'center', minHeight: 46 },
  primary: { backgroundColor: C.peach, borderRadius: 24, minHeight: 54, justifyContent: 'center' },
});
