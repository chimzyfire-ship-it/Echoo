import { ActiveOutingCard } from '@/src/components/outing-actions';
import { HomeCalendar } from '@/src/calendar/shared';
import { ActivityStrip } from '@/src/components/activity-strip';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect, useIsFocused } from 'expo-router';
import {
  ChevronRight,
  ChevronDown,
  Dice5,
  ArrowUpRight,
  Ticket,
  Film,
  Route,
  Shuffle,
  Utensils,
  Music,
  Moon,
  type LucideIcon,
} from 'lucide-react-native';

import { Image, useWindowDimensions, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useDiscoveryImage, photoCredit } from '@/src/components/use-discovery-image';
import { moodPhotos } from '@/src/services/browse';
import { discoveryQuery } from '@/src/services/discovery-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocationPicker } from '@/src/components/location-picker';
import { unsupportedLocationMessage } from '@/src/services/location';
import { EditorialPlaceCard } from '@/src/components/editorial-place-card';
import type { DiscoveryCard, DiscoveryFeed, EchooProfile } from '@/src/models';
import { useAuth } from '@/src/providers/auth-provider';
import { useCulture } from '@/src/providers/culture-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { useSurprise } from '@/src/providers/surprise-provider';

import { matchesCulture, filteredPlaces } from '@/src/services/discover-categories';
import { cachePlace } from '@/src/services/place-cache';
import { surpriseScore, timeContext } from '@/src/services/surprise';
import { Colors, Fonts } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

function greetingForNow() {
  const hour = new Date().getHours();
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function feedCards(feed?: DiscoveryFeed) {
  return feed ? [...feed.recommended.items, ...feed.nearby.items, ...feed.all.items] : [];
}

function pickRecommendation(
  feed: DiscoveryFeed | undefined,
  profile: EchooProfile | null,
  lens: Parameters<typeof matchesCulture>[1],
) {
  if (!feed) return null;

  const seen = new Set<string>();
  const recommended = new Set(feed.recommended.items.map((item) => item.canonicalId || item.id));
  const candidates = [...feed.recommended.items, ...feed.nearby.items, ...feed.all.items].filter((place) => {
    const key = place.canonicalId || place.id;
    if (!matchesCulture(place, lens) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (!candidates.length) return null;
  if (!profile) return candidates[0];

  return candidates.sort((left, right) => {
    const leftScore = surpriseScore(left, profile) + (recommended.has(left.canonicalId || left.id) ? 0.14 : 0);
    const rightScore = surpriseScore(right, profile) + (recommended.has(right.canonicalId || right.id) ? 0.14 : 0);
    return rightScore - leftScore;
  })[0];
}

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const { profile } = useAuth();
  const { location } = useEchooLocation();
  const [locationOpen, setLocationOpen] = useState(false);
  const { active: culture } = useCulture();
  const surprise = useSurprise();
  const focused = useIsFocused();
  const [turn, rotate] = useState(() => Math.floor(Math.random() * 10000));
  useFocusEffect(
    useCallback(() => {
      rotate((i) => i + 1);
    }, []),
  );

  // All three queries share their pages with Discover and Maps. Only top up
  // missing cover categories once the city feed has returned.
  const options = { enabled: focused, retry: false, staleTime: 5 * 60000, refetchOnWindowFocus: false };
  const discovery = useInfiniteQuery({ ...discoveryQuery('discover', '', location, culture), ...options });
  const feed = discovery.data?.pages[0];
  const base = filteredPlaces(feedCards(feed), 'discover', culture);
  const initial = moodPhotos(base, 0);
  const food = useInfiniteQuery({
    ...discoveryQuery('food', '', location, culture),
    ...options,
    enabled: focused && !!feed?.supported && !initial.eat,
  });
  const music = useInfiniteQuery({
    ...discoveryQuery('music', '', location, culture),
    ...options,
    enabled: focused && !!feed?.supported && !initial.show,
  });
  const pool = filteredPlaces(
    [...base, ...feedCards(food.data?.pages[0]), ...feedCards(music.data?.pages[0])],
    'discover',
    culture,
  );
  const photos = moodPhotos(pool, turn);
  const recommendation = pickRecommendation(feed, profile, culture);
  const stacked = width < 340 || fontScale > 1.3;
  const displayName = profile?.displayName?.trim().split(/\s+/)[0] || '';

  function openDiscover(intent: string) {
    router.navigate({ pathname: '/(tabs)/discover', params: { intent, request: String(Date.now()) } });
  }

  function openRecommendation(place: DiscoveryCard) {
    void triggerHaptic.light();
    cachePlace(place);
    router.push({ pathname: '/place/[id]', params: { id: place.canonicalId || place.id } });
  }

  return (
    <View style={styles.page}>
      <LinearGradient colors={['#302823', '#151413', '#111110']} style={StyleSheet.absoluteFill} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 6 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.eyebrow} numberOfLines={1}>
              {greetingForNow()}
              {displayName ? ', ' + displayName : ''}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Change city, currently ' + location.label}
              onPress={() => setLocationOpen(true)}
              style={styles.city}
            >
              <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
                {location.city}
              </Text>
              <ChevronDown size={21} color={Colors.peach} />
            </Pressable>
          </View>
          <Pressable
            accessibilityLabel="Shuffle featured places"
            accessibilityRole="button"
            style={styles.shuffle}
            onPress={() => {
              void triggerHaptic.selection();
              rotate((i) => i + 1);
            }}
          >
            <Shuffle size={19} color={Colors.peach} />
          </Pressable>
        </View>
        <ActiveOutingCard />
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: stacked ? 'column' : 'row', gap: 10 }}>
            <MoodAction
              stacked={stacked}
              label="Surprise me"
              icon={Dice5}
              place={photos.surprise}
              onOpen={openRecommendation}
              onPress={surprise.start}
            />
            <MoodAction
              stacked={stacked}
              label="Go out"
              icon={Moon}
              place={photos.out}
              onOpen={openRecommendation}
              onPress={() => openDiscover('nightlife')}
            />
          </View>
          <View style={{ flexDirection: stacked ? 'column' : 'row', gap: 10 }}>
            <MoodAction
              stacked={stacked}
              label="Eat"
              icon={Utensils}
              place={photos.eat}
              onOpen={openRecommendation}
              onPress={() => openDiscover('food')}
            />
            <MoodAction
              stacked={stacked}
              label="See a show"
              icon={Music}
              place={photos.show}
              onOpen={openRecommendation}
              onPress={() => openDiscover('events')}
            />
          </View>
        </View>
        <View style={styles.hub}>
          {(
            [
              ['Tickets', Ticket, '/tickets'],
              ['Cinema', Film, '/cinema'],
              ['Plan', Route, '/planner'],
            ] as const
          ).map(([label, Icon, url]) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              onPress={() => {
                void triggerHaptic.selection();
                router.navigate(url);
              }}
              style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}
            >
              <Icon size={21} color={Colors.peach} strokeWidth={1.8} />
              <Text style={styles.link}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <HomeCalendar />
        <View style={{ gap: 12 }}>
          <Text style={styles.sectionTitle}>Around {location.city}</Text>
          <ActivityStrip home country={location.market?.country ?? 'CA'} onSelect={openDiscover} />
        </View>
        <View style={{ gap: 14 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="See all recommendations"
            style={styles.header}
            onPress={() => openDiscover('discover')}
          >
            <Text style={styles.sectionTitle}>A pick for {timeContext().label}</Text>
            <ArrowUpRight size={20} color={Colors.peach} />
          </Pressable>
          {discovery.isLoading ? (
            <View style={styles.loadingCard}>
              <Text style={styles.loadingTitle}>Finding a good move nearby.</Text>
              <Text style={styles.loadingBody}>Using your location and the taste you set during onboarding.</Text>
            </View>
          ) : recommendation ? (
            <EditorialPlaceCard
              place={recommendation}
              featured
              onPress={() => openRecommendation(recommendation)}
            />
          ) : (
            <View style={styles.loadingCard}>
              <Text style={styles.loadingTitle}>
                {discovery.isError
                  ? 'Discovery could not load'
                  : feed?.supported === false
                    ? `Could not load places in ${location.city}`
                    : `No matching places in ${location.city} yet`}
              </Text>
              <Text style={styles.loadingBody}>
                {discovery.isError
                  ? discovery.error.message
                  : feed?.supported === false
                    ? unsupportedLocationMessage(location, feed.reason)
                    : 'No recommendation was returned for your current filters. Try another search in Discover.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  feed?.supported === false ? setLocationOpen(true) : router.push('/(tabs)/discover')
                }
                style={styles.browseButton}
              >
                <Text style={styles.browseButtonText}>
                  {feed?.supported === false ? 'Change city' : 'Open Discover'}
                </Text>
                <ChevronRight size={16} color={Colors.background} />
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
      <LocationPicker visible={locationOpen} onClose={() => setLocationOpen(false)} />
    </View>
  );
}

function MoodAction({
  stacked,
  label,
  icon: Icon,
  place,
  onOpen,
  onPress,
}: {
  stacked: boolean;
  label: string;
  icon: LucideIcon;
  place?: DiscoveryCard;
  onOpen: (p: DiscoveryCard) => void;
  onPress: () => void;
}) {
  const { image, fail } = useDiscoveryImage(place);
  const credit = photoCredit(image) || (place?.source === 'google_places' ? 'Google Maps' : '');
  return (
    <View style={[styles.tile, stacked && { flexBasis: 'auto', flexShrink: 0 }]}>
      {image?.url ? (
        <Image
          key={image.url}
          source={{ uri: image.url }}
          resizeMode="cover"
          onError={() => fail(image.url)}
          style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
        />
      ) : null}
      <LinearGradient
        pointerEvents="none"
        colors={image ? ['#100f0c88', '#100f0c11', '#0c0b09ed'] : ['#41382e', '#2b2521', '#211e1b']}
        locations={[0, 0.36, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          void triggerHaptic.light();
          onPress();
        }}
        style={({ pressed }) => [styles.moodButton, pressed && styles.pressed]}
      >
        <View style={styles.symbol}>
          <Icon size={18} color={Colors.ink} />
        </View>
        <Text style={styles.moodLabel}>{label}</Text>
      </Pressable>
      {place ? (
        <Pressable
          accessibilityLabel={'Open ' + place.title}
          accessibilityRole="button"
          onPress={() => onOpen(place)}
          style={({ pressed }) => [styles.caption, pressed && styles.pressed]}
        >
          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            <Text numberOfLines={1} style={styles.venue}>
              {place.title}
            </Text>
            <ArrowUpRight color={Colors.peach} size={14} />
          </View>
          {credit ? <Text style={styles.credit}>{credit}</Text> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#141311' },
  content: { gap: 15, paddingHorizontal: 18, paddingBottom: 38, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  city: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44, alignSelf: 'flex-start' },
  shuffle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.glassPill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { fontWeight: '500', fontSize: 15, color: Colors.peach },
  title: { fontWeight: '700', flexShrink: 1, color: Colors.ink, fontSize: 32, letterSpacing: -1 },
  tile: {
    flexGrow: 1,
    flexBasis: 0,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 164,
    borderRadius: 22,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: '#2d2622',
  },
  moodButton: {
    flexGrow: 1,
    minHeight: 106,
    padding: 12,
    paddingBottom: 3,
    justifyContent: 'space-between',
    gap: 20,
  },
  symbol: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#11100eb3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodLabel: {
    color: 'white',
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.7,
    textShadowColor: '#000a',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },
  caption: { minHeight: 49, paddingHorizontal: 12, paddingBottom: 11, gap: 3 },
  venue: { flexShrink: 1, color: Colors.ink, fontSize: 13, fontWeight: '500' },
  credit: { color: '#eee8de', fontSize: 11 },
  hub: { flexDirection: 'row', gap: 8 },
  shortcut: {
    flex: 1,
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 5,
    borderRadius: 16,
    backgroundColor: Colors.glassPill,
  },
  link: { flexShrink: 1, color: Colors.ink, fontWeight: '500', fontSize: 14 },
  sectionTitle: { fontWeight: '700', fontSize: 20, color: Colors.ink, flexShrink: 1, letterSpacing: -0.5 },
  pressed: { opacity: 0.6 },
  loadingCard: { backgroundColor: Colors.glassPill, padding: 18, gap: 10, borderRadius: 20 },
  loadingTitle: { fontFamily: Fonts.uiSemiBold, fontSize: 17, color: Colors.ink },
  loadingBody: { fontFamily: Fonts.ui, fontSize: 15, color: Colors.textSecondary },
  browseButton: {
    backgroundColor: Colors.peach,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 23,
    minHeight: 46,
    justifyContent: 'center',
  },
  browseButtonText: { fontFamily: Fonts.uiSemiBold, fontSize: 15, color: Colors.inkDark },
});
