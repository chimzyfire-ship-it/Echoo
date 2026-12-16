import {CalendarIcon,HomeCalendar} from '@/src/calendar/shared';
import { ActivityStrip } from '@/src/components/activity-strip';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  ChevronRight, ChevronDown, Dice5, ArrowUpRight, Ticket, Film, Route, Map,
  MapPin,
} from 'lucide-react-native';
import type { ImageSourcePropType } from 'react-native';
import { Image, useWindowDimensions, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BrandMark } from '@/src/components/brand-mark';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocationPicker } from '@/src/components/location-picker';
import { unsupportedLocationMessage } from '@/src/services/location';
import { EditorialPlaceCard } from '@/src/components/editorial-place-card';
import type { DiscoveryCard, DiscoveryFeed, EchooProfile } from '@/src/models';
import { useAuth } from '@/src/providers/auth-provider';
import { useCulture } from '@/src/providers/culture-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { useSurprise } from '@/src/providers/surprise-provider';
import { getDiscovery } from '@/src/services/api';
import { matchesCulture } from '@/src/services/discover-categories';
import { cachePlace } from '@/src/services/place-cache';
import { surpriseScore, timeContext } from '@/src/services/surprise';
import { Colors, Fonts } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';



const ENERGY_QUERIES: Record<EchooProfile['energy'], string> = {
  chill: 'cozy dinner cafes cinemas galleries',
  hype: 'live music nightlife social events',
  curious: 'galleries food events neighbourhood discoveries',
};

const BUDGET_QUERIES: Record<EchooProfile['budget'], string> = {
  $: 'good value casual',
  $$: 'well reviewed dinner',
  $$$: 'special occasion',
};

function greetingForNow() {
  const hour = new Date().getHours();
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function homeQuery(profile: EchooProfile | null, cultureLabel?: string) {
  const taste = [
    ...(profile?.interests ?? []),
    ...(profile?.eventStyles ?? []),
    ...(profile?.motivations ?? []),
  ]
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(' ');
  const context = [
    timeContext().query,
    profile ? ENERGY_QUERIES[profile.energy] : '',
    profile ? BUDGET_QUERIES[profile.budget] : '',
    taste,
  ]
    .filter(Boolean)
    .join(' ');
  return cultureLabel ? `${cultureLabel} culture ${context}` : context;
}

function pickRecommendation(feed: DiscoveryFeed | undefined, profile: EchooProfile | null, lens: Parameters<typeof matchesCulture>[1]) {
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
  const profileKey = [
    profile?.energy,
    profile?.budget,
    profile?.tone,
    ...(profile?.interests ?? []),
    ...(profile?.eventStyles ?? []),
    ...(profile?.motivations ?? []),
  ].join('|');
  const recommendationQuery = homeQuery(profile, culture?.label);

  const discovery = useQuery({
    staleTime: 120000, retry: false,
    queryKey: [
      'home-recommendation',
      recommendationQuery,
      profileKey,
      location.market, location.city,
      location.latitude,
      location.longitude,
      culture?.slug ?? '',
    ],
    queryFn: ({ signal }) =>
      getDiscovery(
        {
          intent: 'discover',
          query: recommendationQuery,
          location,
          cultureSlug: culture?.slug,
        },
        signal,
      ),
  });

  const recommendation = pickRecommendation(discovery.data, profile, culture);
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
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 6 }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <BrandMark size="small" />
          <Pressable accessibilityRole="button" accessibilityLabel={'Change city, currently ' + location.label}
            onPress={() => setLocationOpen(true)} style={styles.city}>
            <MapPin size={15} color={Colors.peach} />
            <Text numberOfLines={1} style={styles.cityText}>{location.city}</Text>
            <ChevronDown size={15} color={Colors.peach} />
          </Pressable>
          <CalendarIcon />
        </View>
        <View style={{ gap: 4 }}>
          <Text style={styles.eyebrow}>{greetingForNow()}{displayName ? ', ' + displayName : ''}</Text>
          <Text accessibilityRole="header" style={styles.title}>What’s the mood?</Text>
        </View>
        <View style={{ gap: 10 }}>
          <MoodAction label="Surprise me" imageSource={require('@/assets/moods/surprise.jpg')} accent onPress={surprise.start} />
          <View style={{ flexDirection: width < 350 || fontScale > 1.25 ? 'column' : 'row', gap: 9 }}>
            <MoodAction label="Go out" imageSource={require('@/assets/moods/go-out.jpg')} onPress={() => openDiscover('nightlife')} />
            <MoodAction label="Eat" imageSource={require('@/assets/moods/eat.jpg')} onPress={() => openDiscover('food')} />
            <MoodAction label="See a show" imageSource={require('@/assets/moods/watch.jpg')} onPress={() => openDiscover('events')} />
          </View>
        </View>
        <View style={styles.hub}>
          {([
            ['Tickets', Ticket, '/tickets'], ['Cinema', Film, '/cinema'],
            ['Plan', Route, '/planner'], ['Map', Map, '/(tabs)/maps'],
          ] as const).map(([label, Icon, url]) => (
            <Pressable key={label} accessibilityRole="button" onPress={() => { void triggerHaptic.selection(); router.navigate(url); }}
              style={({pressed}) => [styles.shortcut, pressed && styles.pressed]}>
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
          <Pressable accessibilityRole="button" accessibilityLabel="See all recommendations" style={styles.header} onPress={() => openDiscover('discover')}>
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
                  {discovery.isError ? 'Discovery could not load'
                    : discovery.data?.supported === false
                    ? `Could not load places in ${location.city}`
                    : `No matching places in ${location.city} yet`}
                </Text>
                <Text style={styles.loadingBody}>
                  {discovery.isError ? discovery.error.message
                    : discovery.data?.supported === false ? unsupportedLocationMessage(location, discovery.data.reason)
                    : 'No recommendation was returned for your current filters. Try another search in Discover.'}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => discovery.data?.supported === false ? setLocationOpen(true) : router.push('/(tabs)/discover')}
                  style={styles.browseButton}
                >
                  <Text style={styles.browseButtonText}>{discovery.data?.supported === false ? 'Change city' : 'Open Discover'}</Text>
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
  label,
  imageSource,
  accent = false,
  onPress,
}: {
  label: string;
  imageSource: ImageSourcePropType;
  accent?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        void triggerHaptic.light();
        onPress();
      }}
      style={({ pressed }) => [
        styles.moodAction,
        accent && styles.moodActionAccent,
        pressed && styles.moodActionPressed,
      ]}
    >
      <Image source={imageSource} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} resizeMode="cover" fadeDuration={0} />
      <LinearGradient colors={accent ? ['#19120DDB', '#19120D30'] : ['#18151205', '#120D09EE']}
        start={{ x: 0, y: 0 }} end={accent ? { x: 1, y: 0.4 } : { x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      {accent ? (
        <View style={styles.hero}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.heroLabel}>{label}</Text>
            <Text style={styles.subtitle}>Roll for a place to try</Text>
          </View>
          <View style={styles.dice}><Dice5 size={28} color={Colors.inkDark} /></View>
        </View>
      ) : <Text style={styles.moodLabel}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#141311' },
  content: { gap: 19, paddingHorizontal: 20, paddingBottom: 36, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  city: { flexDirection: 'row', gap: 6, flexShrink: 1, alignItems: 'center', minHeight: 44, paddingHorizontal: 14, borderRadius: 24, backgroundColor: Colors.glassPill },
  cityText: { flexShrink: 1, fontSize: 15, fontFamily: Fonts.uiSemiBold, color: Colors.ink },
  eyebrow: { fontFamily: Fonts.uiMedium, fontSize: 16, color: Colors.peach },
  title: { fontFamily: Fonts.display, color: Colors.ink, fontSize: 34, letterSpacing: -1 },
  moodAction: { flexGrow: 1, flexBasis: 0, minHeight: 114, padding: 11, borderRadius: 19, borderCurve: 'continuous', justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: '#332C25' },
  moodActionAccent: { flexBasis: 'auto', minHeight: 146, padding: 20, borderRadius: 26 },
  moodActionPressed: { opacity: 0.82, transform: [{ scale: 0.982 }] },
  hero: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  dice: { backgroundColor: Colors.peach, width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '10deg' }] },
  heroLabel: { color: Colors.ink, fontFamily: Fonts.display, fontSize: 29, letterSpacing: -0.8 },
  subtitle: { fontFamily: Fonts.uiMedium, color: Colors.ink, fontSize: 15 },
  moodLabel: { color: Colors.ink, fontFamily: Fonts.uiSemiBold, fontSize: 17, letterSpacing: -0.3 },
  hub: { flexDirection: 'row', gap: 6 },
  shortcut: { flex: 1, minHeight: 56, gap: 7, alignItems: 'center', justifyContent: 'center' },
  link: { color: Colors.ink, fontFamily: Fonts.uiMedium, fontSize: 14 },
  sectionTitle: { fontFamily: Fonts.display, fontSize: 24, color: Colors.ink, flexShrink: 1, letterSpacing: -0.5 },
  pressed: { opacity: 0.6 },
  loadingCard: { backgroundColor: Colors.glassPill, padding: 18, gap: 10, borderRadius: 20 },
  loadingTitle: { fontFamily: Fonts.uiSemiBold, fontSize: 17, color: Colors.ink },
  loadingBody: { fontFamily: Fonts.ui, fontSize: 15, color: Colors.textSecondary },
  browseButton: { backgroundColor: Colors.peach, flexDirection: 'row', alignItems: 'center', borderRadius: 23, minHeight: 46, justifyContent: 'center' },
  browseButtonText: { fontFamily: Fonts.uiSemiBold, fontSize: 15, color: Colors.inkDark },
});
