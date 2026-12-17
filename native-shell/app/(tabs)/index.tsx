import { HomeTourInvite } from '@/src/components/first-use/walkthrough';
import { ActiveOutingCard } from '@/src/components/outing-actions';
import { HomeCalendar } from '@/src/calendar/shared';
import { ActivityStrip } from '@/src/components/activity-strip';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect, useIsFocused } from 'expo-router';
import { ChevronRight, ChevronDown, ArrowUpRight } from 'lucide-react-native';
import { Image, useWindowDimensions, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useDiscoveryImage, photoCredit } from '@/src/components/use-discovery-image';
import { moodPhotos, areaZone } from '@/src/services/browse';
import { discoveryQuery } from '@/src/services/discovery-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocationPicker } from '@/src/components/location-picker';
import { unsupportedLocationMessage } from '@/src/services/location';
import type { DiscoveryCard, DiscoveryFeed, EchooProfile } from '@/src/models';
import { useAuth } from '@/src/providers/auth-provider';
import { useCulture } from '@/src/providers/culture-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { useSurprise } from '@/src/providers/surprise-provider';

import { matchesCulture, filteredPlaces } from '@/src/services/discover-categories';
import { cachePlace } from '@/src/services/place-cache';
import { surpriseScore } from '@/src/services/surprise';
import { Colors, Fonts } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

function greetingForNow(zone: string) {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(new Date())
  );
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function feedCards(feed?: DiscoveryFeed) {
  return feed ? [...feed.recommended.items, ...feed.nearby.items, ...feed.all.items] : [];
}

function featuredPlaces(cards: DiscoveryCard[], profile: EchooProfile | null) {
  const organic = cards.filter((p) => !p.placement?.sponsored);
  const photos = organic.filter((p) => p.image?.url);
  const ranked = (photos.length ? photos : organic)
    .map((place) => ({ place, score: profile ? surpriseScore(place, profile) : 0 }))
    .sort((a, b) => b.score - a.score);
  return ranked.slice(0, 6).map((item) => item.place);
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
  const [turn, rotate] = useState(0);
  const [rotation, setRotation] = useState(0);
  useFocusEffect(
    useCallback(() => {
      rotate(0);
      setRotation((value) => value + 1);
    }, [location.label, culture?.slug])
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
    culture
  );
  const picks = featuredPlaces(pool, profile);
  const recommendation = picks.length ? picks[turn % picks.length] : undefined;
  const photos = moodPhotos(
    pool.filter((p) => p !== recommendation && p.image?.url !== recommendation?.image?.url),
    turn + rotation
  );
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
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 6 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.eyebrow} numberOfLines={1}>
              {greetingForNow(areaZone(location))}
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
          <Pressable accessibilityRole="button" style={styles.surprise} onPress={surprise.start}>
            <Text style={styles.action}>Surprise me</Text>
          </Pressable>
        </View>
        <ActiveOutingCard />
        {recommendation ? (
          <FeaturedPlace
            place={recommendation}
            onOpen={openRecommendation}
            next={picks.length > 1 ? () => rotate((value) => value + 1) : undefined}
          />
        ) : discovery.isLoading ? (
          <View style={styles.loadingCard}>
            <Text style={styles.loadingTitle}>Finding places in {location.city}…</Text>
          </View>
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
              onPress={() => (feed?.supported === false ? setLocationOpen(true) : router.push('/(tabs)/discover'))}
              style={styles.browseButton}
            >
              <Text style={styles.browseButtonText}>
                {feed?.supported === false ? 'Change city' : 'Open Discover'}
              </Text>
              <ChevronRight size={16} color={Colors.background} />
            </Pressable>
          </View>
        )}
        <View style={styles.hub}>
          {(
            [
              ['Plan an outing', '/planner'],
              ['Tickets', '/tickets'],
              ['Cinema', '/cinema'],
            ] as const
          ).map(([label, url], index) => (
            <Pressable
              key={url}
              accessibilityRole="button"
              onPress={() => router.navigate(url)}
              style={({ pressed }) => [styles.shortcut, index > 0 && styles.divider, pressed && styles.pressed]}
            >
              <Text style={styles.link}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <HomeCalendar />
        <HomeTourInvite />
        <View style={{ gap: 14 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Discover more places"
            style={styles.header}
            onPress={() => openDiscover('discover')}
          >
            <Text style={styles.sectionTitle}>Explore {location.city}</Text>
            <ArrowUpRight size={19} color={Colors.peach} />
          </Pressable>
          <View style={{ flexDirection: stacked ? 'column' : 'row', gap: 10 }}>
            <MoodAction
              label="Eat"
              stacked={stacked}
              place={photos.eat}
              onOpen={openRecommendation}
              onPress={() => openDiscover('food')}
            />
            <MoodAction
              label="Go out"
              stacked={stacked}
              place={photos.out}
              onOpen={openRecommendation}
              onPress={() => openDiscover('nightlife')}
            />
            <MoodAction
              label="Shows"
              stacked={stacked}
              place={photos.show}
              onOpen={openRecommendation}
              onPress={() => openDiscover('events')}
            />
          </View>
          <ActivityStrip home country={location.market?.country ?? 'CA'} onSelect={openDiscover} />
        </View>
      </ScrollView>
      <LocationPicker visible={locationOpen} onClose={() => setLocationOpen(false)} />
    </View>
  );
}

function FeaturedPlace({
  place,
  onOpen,
  next,
}: {
  place: DiscoveryCard;
  onOpen: (place: DiscoveryCard) => void;
  next?: () => void;
}) {
  const { image, fail } = useDiscoveryImage(place);
  const credit = photoCredit(image) || (place.source === 'google_places' ? 'Google Maps' : '');
  return (
    <View style={styles.feature}>
      {image?.url && (
        <Image
          source={{ uri: image.url }}
          key={image.url}
          onError={() => fail(image.url)}
          style={styles.cover}
          resizeMode="cover"
        />
      )}
      <LinearGradient
        pointerEvents="none"
        colors={['#100e0b09', '#100e0b33', '#100e0bf5']}
        locations={[0, 0.32, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => onOpen(place)}
        style={({ pressed }) => [styles.featureBody, image && { minHeight: 252 }, pressed && styles.pressed]}
      >
        <Text style={styles.category}>{place.category.replace(/_/g, ' ')}</Text>
        <Text style={styles.featureName} numberOfLines={2}>
          {place.title}
        </Text>
        {credit ? <Text style={styles.credit}>{credit}</Text> : null}
      </Pressable>
      {next && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next recommendation"
          style={styles.next}
          onPress={() => {
            void triggerHaptic.selection();
            next();
          }}
        >
          <ChevronRight color="#fff" size={21} />
        </Pressable>
      )}
    </View>
  );
}

function MoodAction({
  stacked,
  label,
  place,
  onOpen,
  onPress,
}: {
  stacked: boolean;
  label: string;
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
        style={({ pressed }) => [styles.moodButton, image && { minHeight: 88 }, pressed && styles.pressed]}
      >
        <Text style={styles.moodLabel}>{label}</Text>
      </Pressable>
      {place && image ? (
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
          </View>
          {credit ? <Text style={styles.credit}>{credit}</Text> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.background },
  content: { gap: 15, paddingHorizontal: 18, paddingBottom: 38, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  city: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 44, gap: 6 },
  eyebrow: { color: Colors.textSecondary, fontFamily: Fonts.ui, fontSize: 15 },
  title: { fontFamily: Fonts.uiSemiBold, flexShrink: 1, color: Colors.ink, fontSize: 31, letterSpacing: -1 },
  surprise: {
    paddingHorizontal: 14,
    minHeight: 44,
    borderRadius: 24,
    justifyContent: 'center',
    backgroundColor: Colors.peachSubtle,
    maxWidth: '46%',
  },
  action: { fontFamily: Fonts.uiSemiBold, fontSize: 14, color: Colors.peach },
  feature: { borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#41362c' },
  cover: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  featureBody: { justifyContent: 'flex-end', padding: 20, paddingTop: 68, gap: 5 },
  category: { color: '#fff0dc', fontFamily: Fonts.uiMedium, fontSize: 14, textTransform: 'capitalize' },
  featureName: { color: '#fff', fontFamily: Fonts.display, fontSize: 28, letterSpacing: -0.7 },
  next: {
    position: 'absolute',
    right: 14,
    top: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#15131199',
  },
  tile: { flex: 1, minWidth: 0, borderRadius: 17, overflow: 'hidden', backgroundColor: '#302822' },
  moodButton: { flexGrow: 1, minHeight: 62, padding: 10, justifyContent: 'flex-end' },
  moodLabel: {
    color: 'white',
    fontFamily: Fonts.uiSemiBold,
    fontSize: 17,
    textShadowColor: '#000a',
    textShadowRadius: 6,
  },
  caption: { minHeight: 48, paddingHorizontal: 10, paddingBottom: 10, gap: 4 },
  venue: { flexShrink: 1, color: 'white', fontFamily: Fonts.uiMedium, fontSize: 13 },
  credit: { color: '#f6eee4', fontSize: 11 },
  hub: { flexDirection: 'row', alignItems: 'center' },
  shortcut: {
    flexGrow: 1,
    flexShrink: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 4,
  },
  divider: { borderLeftColor: Colors.borderLight, borderLeftWidth: StyleSheet.hairlineWidth },
  link: { color: Colors.ink, fontFamily: Fonts.uiMedium, textAlign: 'center', fontSize: 15 },
  sectionTitle: { fontFamily: Fonts.display, fontSize: 20, color: Colors.ink, flexShrink: 1, letterSpacing: -0.5 },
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
