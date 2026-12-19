import { TourPressable, TourScrollView } from '@/src/components/first-use/walkthrough';
import { ActiveOutingCard } from '@/src/components/outing-actions';
import { HomeCalendar } from '@/src/calendar/shared';
import { ActivityStrip } from '@/src/components/activity-strip';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect, useIsFocused } from 'expo-router';
import { ChevronRight, ChevronDown, ArrowUpRight } from 'lucide-react-native';
import { Image, useWindowDimensions, Pressable, StyleSheet, Text, View } from 'react-native';

import { PlaceCredit } from '@/src/components/place-credit';
import { useDiscoveryImage } from '@/src/components/use-discovery-image';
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
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(new Date()),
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
    }, [location.label, culture?.slug]),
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
  const picks = featuredPlaces(pool, profile);
  const recommendation = picks.length ? picks[turn % picks.length] : undefined;
  const photos = moodPhotos(
    pool.filter((p) => p !== recommendation && p.image?.url !== recommendation?.image?.url),
    turn + rotation,
  );
  const stacked = width / fontScale < 356;
  const googleMoods =
    !stacked && [photos.eat, photos.out, photos.show].every((p) => p?.source === 'google_places');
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
      <TourScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 6 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.eyebrow} numberOfLines={1}>
              {greetingForNow(areaZone(location))}
              {displayName ? ', ' + displayName : ''}
            </Text>
            <TourPressable tour="city"
              accessibilityRole="button"
              accessibilityLabel={'Change city, currently ' + location.label}
              onPress={() => setLocationOpen(true)}
              style={styles.city}
            >
              <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
                {location.city}
              </Text>
              <ChevronDown size={21} color={Colors.peach} />
            </TourPressable>
          </View>
          <TourPressable tour="surprise" accessibilityRole="button" style={styles.surprise} onPress={surprise.start}>
            <Text style={styles.action}>Surprise me</Text>
          </TourPressable>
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
        <View style={styles.hub}>
          {(
            [
              ['Plan an outing', '/planner'],
              ['Tickets', '/tickets'],
              ['Cinema', '/cinema'],
            ] as const
          ).filter(([, url]) => url !== '/cinema' || process.env.EXPO_PUBLIC_CINEMA_ENABLED === 'true').map(([label, url], index) => (
            <TourPressable tour={url === '/planner' ? 'planner' : url === '/tickets' ? 'tickets' : 'cinema'}
              key={url}
              accessibilityRole="button"
              onPress={() => router.navigate(url)}
              style={({ pressed }) => [styles.shortcut, index > 0 && styles.divider, pressed && styles.pressed]}
            >
              <Text style={styles.link}>{label}</Text>
            </TourPressable>
          ))}
        </View>
        <HomeCalendar />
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
              grouped={googleMoods}
              stacked={stacked}
              place={photos.eat}
              onOpen={openRecommendation}
              onPress={() => openDiscover('food')}
            />
            <MoodAction
              label="Go out"
              grouped={googleMoods}
              stacked={stacked}
              place={photos.out}
              onOpen={openRecommendation}
              onPress={() => openDiscover('nightlife')}
            />
            <MoodAction
              label="Shows"
              grouped={googleMoods}
              stacked={stacked}
              place={photos.show}
              onOpen={openRecommendation}
              onPress={() => openDiscover('events')}
            />
          </View>
          {googleMoods && <PlaceCredit source="google_places" style={{ alignSelf: 'flex-end' }} />}
          <ActivityStrip home country={location.market?.country ?? 'CA'} onSelect={openDiscover} />
        </View>
      </TourScrollView>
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
  return (
    <View style={styles.feature}>
      {image?.url && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Open ' + place.title}
          onPress={() => onOpen(place)}
        >
          <Image
            key={image.url}
            source={{ uri: image.url }}
            onError={() => fail(image.url)}
            style={styles.cover}
            resizeMode="cover"
          />
        </Pressable>
      )}
      <View style={styles.featureBody}>
        <Pressable
          accessibilityRole="button"
          onPress={() => onOpen(place)}
          style={({ pressed }) => [{ flex: 1, gap: 4 }, pressed && styles.pressed]}
        >
          <Text style={styles.category}>{place.category.replace(/_/g, ' ')}</Text>
          <Text style={styles.featureName} numberOfLines={3}>
            {place.title}
          </Text>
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
            <ChevronRight color={Colors.peach} size={21} />
          </Pressable>
        )}
      </View>
      <PlaceCredit image={image} source={place.source} style={{ paddingHorizontal: 17, paddingBottom: 14 }} />
    </View>
  );
}

function MoodAction({
  grouped,
  stacked,
  label,
  place,
  onOpen,
  onPress,
}: {
  grouped: boolean;
  stacked: boolean;
  label: string;
  place?: DiscoveryCard;
  onOpen: (p: DiscoveryCard) => void;
  onPress: () => void;
}) {
  const { image, fail } = useDiscoveryImage(place);
  return (
    <View style={[styles.tile, stacked && { flexBasis: 'auto', flexShrink: 0 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          void triggerHaptic.light();
          onPress();
        }}
        style={({ pressed }) => [
          styles.moodButton,
          image && { minHeight: stacked ? 136 : 112 },
          pressed && styles.pressed,
        ]}
      >
        {image?.url && (
          <>
            <Image
              key={image.url}
              source={{ uri: image.url }}
              resizeMode="cover"
              onError={() => fail(image.url)}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              pointerEvents="none"
              colors={['transparent', 'rgba(0,0,0,.8)']}
              style={styles.shade}
            />
          </>
        )}
        <Text style={[styles.moodLabel, !image && { color: Colors.ink }]}>{label}</Text>
      </Pressable>
      {place && image && (
        <>
          <Pressable
            accessibilityLabel={'Open ' + place.title}
            accessibilityRole="button"
            onPress={() => onOpen(place)}
            style={({ pressed }) => [styles.caption, pressed && styles.pressed]}
          >
            <Text numberOfLines={2} style={styles.venue}>
              {place.title}
            </Text>
          </Pressable>
          <PlaceCredit
            grouped={grouped}
            source={place.source}
            image={image}
            style={{ paddingHorizontal: 8, paddingBottom: 10 }}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.background },
  content: {
    gap: 15,
    paddingHorizontal: 18,
    paddingBottom: 38,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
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
  feature: {
    borderRadius: 24,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: Colors.cardSolid,
    borderColor: Colors.border,
    borderWidth: 1,
  },
  cover: { width: '100%', aspectRatio: 1.92, backgroundColor: Colors.surfaceSubtle },
  featureBody: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 17,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 12,
  },
  category: { color: Colors.peach, fontFamily: Fonts.uiSemiBold, fontSize: 13, textTransform: 'capitalize' },
  featureName: { color: Colors.ink, fontFamily: Fonts.display, fontSize: 26, letterSpacing: -0.6 },
  next: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.peachSubtle,
  },
  tile: {
    flex: 1,
    minWidth: 0,
    borderRadius: 17,
    overflow: 'hidden',
    backgroundColor: Colors.cardSolid,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  moodButton: { minHeight: 62, padding: 10, justifyContent: 'flex-end' },
  shade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '54%' },
  moodLabel: { color: 'white', fontFamily: Fonts.uiSemiBold, fontSize: 17 },
  caption: { minHeight: 44, paddingHorizontal: 8, paddingVertical: 6, justifyContent: 'center' },
  venue: { color: Colors.ink, fontFamily: Fonts.uiMedium, fontSize: 13 },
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
  sectionTitle: {
    fontFamily: Fonts.display,
    fontSize: 20,
    color: Colors.ink,
    flexShrink: 1,
    letterSpacing: -0.5,
  },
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
