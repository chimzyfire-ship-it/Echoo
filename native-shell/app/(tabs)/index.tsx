import { TourPressable, TourScrollView } from '@/src/components/first-use/walkthrough';
import { ActiveOutingCard } from '@/src/components/outing-actions';
import { HomeCalendar } from '@/src/calendar/shared';
import { ActivityStrip } from '@/src/components/activity-strip';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { featuredVenues, photoVenues } from '@/src/services/featured-venues';
import type { DiscoveryCard, DiscoveryFeed, DiscoveryImage } from '@/src/models';
import { useAuth } from '@/src/providers/auth-provider';
import { useCulture } from '@/src/providers/culture-provider';
import { useEchooLocation } from '@/src/providers/location-provider';

import { filteredPlaces } from '@/src/services/discover-categories';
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

function photoKey(place: DiscoveryCard) {
  return [place.id, place.image?.url, ...(place.gallery ?? []).map((photo) => photo.url)].join('|');
}

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const { profile } = useAuth();
  const { location } = useEchooLocation();
  const [locationOpen, setLocationOpen] = useState(false);
  const { active: culture } = useCulture();
  const focused = useIsFocused();
  const [turn, rotate] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const [rotation, setRotation] = useState(0);
  useFocusEffect(
    useCallback(() => {
      rotate(0);
      setFailed([]);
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
  const local = useMemo(() => featuredVenues(location), [location]);
  const live = photoVenues(pool, location.market?.country ?? 'CA')
    .filter((place) => !failed.includes(photoKey(place)))
    .map((place) => ({ place, score: profile ? surpriseScore(place, profile) : 0 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((item) => item.place);
  const picks = live.length ? live : local;
  const recommendation = picks[turn % picks.length];
  const skipBroken = useCallback((key: string) => {
    setFailed((current) => (current.includes(key) ? current : [...current, key]));
  }, []);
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
            <TourPressable
              tour="city"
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
        </View>
        <ActiveOutingCard />
        <FeaturedPlace
          key={JSON.stringify([location.market?.country, location.label, culture?.slug])}
          place={recommendation}
          fallback={local[0]}
          onOpen={openRecommendation}
          skipBroken={skipBroken}
          next={picks.length > 1 ? () => rotate((value) => value + 1) : undefined}
        />
        <View style={styles.hub}>
          {(
            [
              ['Plan an outing', '/planner'],
              ['Tickets', '/tickets'],
              ['Cinema', '/cinema'],
            ] as const
          )
            .filter(([, url]) => url !== '/cinema' || process.env.EXPO_PUBLIC_CINEMA_ENABLED === 'true')
            .map(([label, url], index) => (
              <TourPressable
                tour={url === '/planner' ? 'planner' : url === '/tickets' ? 'tickets' : 'cinema'}
                key={url}
                accessibilityRole="button"
                onPress={() => router.navigate(url)}
                style={({ pressed }) => [
                  styles.shortcut,
                  index > 0 && styles.divider,
                  pressed && styles.pressed,
                ]}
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
              artwork={require('../../assets/moods/eat.jpg')}
              grouped={googleMoods}
              stacked={stacked}
              place={photos.eat}
              onOpen={openRecommendation}
              onPress={() => openDiscover('food')}
            />
            <MoodAction
              label="Go out"
              artwork={require('../../assets/moods/go-out.jpg')}
              grouped={googleMoods}
              stacked={stacked}
              place={photos.out}
              onOpen={openRecommendation}
              onPress={() => openDiscover('nightlife')}
            />
            <MoodAction
              label="Shows"
              artwork={require('../../assets/moods/watch.jpg')}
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
  fallback,
  onOpen,
  skipBroken,
  next,
}: {
  place: DiscoveryCard;
  fallback: DiscoveryCard;
  onOpen: (place: DiscoveryCard) => void;
  skipBroken: (key: string) => void;
  next?: () => void;
}) {
  const { width } = useWindowDimensions();
  // Keep the previous card mounted and tappable until the next photo decodes.
  // A changing market remounts the stack with that country's own venue.
  const [shown, setShown] = useState({ place: fallback, image: fallback.image! });
  const visible = shown.place;
  const layers = photoKey(visible) === photoKey(place) ? [visible] : [visible, place];

  return (
    <View>
      <View style={[styles.feature, { minHeight: Math.min(396, Math.max(246, (width - 36) * 0.81)) }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={['Open ' + visible.title, visible.city, visible.category].join(', ')}
          onPress={() => onOpen(visible)}
          style={styles.featureTarget}
        >
          {layers.map((item, index) => (
            <VenuePhoto
              key={photoKey(item)}
              place={item}
              active={index === 0}
              onLoad={setShown}
              skipBroken={skipBroken}
            />
          ))}
          <LinearGradient
            colors={['transparent', 'rgba(6,8,11,0.48)', 'rgba(6,8,11,0.91)']}
            locations={[0, 0.55, 1]}
            style={[styles.featureBody, next && { paddingRight: 72 }]}
          >
            <Text style={styles.featureName} numberOfLines={2}>
              {visible.title}
            </Text>
            <Text style={styles.category} numberOfLines={1}>
              {[visible.city, visible.category.replace(/_/g, ' ')].filter(Boolean).join('  ·  ')}
            </Text>
          </LinearGradient>
        </Pressable>
        {next && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next recommendation"
            style={({ pressed }) => [styles.next, pressed && styles.pressed]}
            onPress={() => {
              void triggerHaptic.selection();
              next();
            }}
          >
            <ChevronRight color="#fff" size={21} />
          </Pressable>
        )}
      </View>
      <PlaceCredit image={shown.image} source={visible.source} style={{ marginTop: 5, marginHorizontal: 5 }} />
    </View>
  );
}

// Isolate failed gallery URLs and signed photo renewals to one venue.
function VenuePhoto({
  place,
  active,
  onLoad,
  skipBroken,
}: {
  place: DiscoveryCard;
  active: boolean;
  onLoad: (selection: { place: DiscoveryCard; image: DiscoveryImage }) => void;
  skipBroken: (key: string) => void;
}) {
  const { image, fail, unavailable } = useDiscoveryImage(place);
  useEffect(() => {
    if (unavailable) skipBroken(photoKey(place));
  }, [place, skipBroken, unavailable]);
  if (!image) return null;
  return (
    <Image
      key={image.url}
      source={place.source === 'editorial' && image.asset ? image.asset : { uri: image.url }}
      resizeMode="cover"
      fadeDuration={0}
      style={[styles.cover, { opacity: active ? 1 : 0 }]}
      onLoad={() => {
        if (!active) onLoad({ place, image });
      }}
      onError={() => fail(image.url)}
    />
  );
}

function MoodAction({
  artwork,
  grouped,
  stacked,
  label,
  place,
  onOpen,
  onPress,
}: {
  artwork: number;
  grouped: boolean;
  stacked: boolean;
  label: string;
  place?: DiscoveryCard;
  onOpen: (p: DiscoveryCard) => void;
  onPress: () => void;
}) {
  const { image, fail } = useDiscoveryImage(place);
  const [loaded, setLoaded] = useState('');
  const ready = !!image && loaded === image.url;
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
          { minHeight: stacked ? 136 : 112 },
          pressed && styles.pressed,
        ]}
      >
        <Image source={artwork} resizeMode="cover" style={StyleSheet.absoluteFill} />
        {image && (
          <Image
            key={image.url}
            source={{ uri: image.url }}
            resizeMode="cover"
            fadeDuration={0}
            onLoad={() => setLoaded(image.url)}
            onError={() => { setLoaded(''); fail(image.url); }}
            style={[StyleSheet.absoluteFill, { opacity: ready ? 1 : 0 }]}
          />
        )}
        <LinearGradient
          pointerEvents="none"
          colors={['transparent', 'rgba(0,0,0,.8)']}
          style={styles.shade}
        />
        <Text style={styles.moodLabel}>{label}</Text>
      </Pressable>
      {place && ready && (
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
  feature: {
    borderRadius: 24,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: Colors.cardSolid,
  },
  featureTarget: { flexGrow: 1, justifyContent: 'flex-end' },
  cover: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  featureBody: { paddingTop: 62, paddingBottom: 18, paddingHorizontal: 18, gap: 3 },
  category: { color: '#f2f2f2', fontFamily: Fonts.ui, fontSize: 13, textTransform: 'capitalize' },
  featureName: { color: '#fff', fontFamily: Fonts.uiSemiBold, fontSize: 19, letterSpacing: -0.4 },
  next: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.17)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.48)',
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
});
