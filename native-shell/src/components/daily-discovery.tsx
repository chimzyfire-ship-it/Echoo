import { TourPressable } from '@/src/components/first-use/walkthrough';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  CalendarDays,
  ChevronRight,
  Clock,
  Compass,
  Moon,
  Shuffle,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Colors as C, Fonts as F } from '../theme/tokens';
import { useLibrary, SavePlace } from '../maps/saved';
import { useOutings } from './outing-actions';
import { AddToCalendar } from '../calendar/shared';
import { PlaceCredit } from './place-credit';
import { useDiscoveryImage } from './use-discovery-image';
import { cachePlace } from '../services/place-cache';
import { edgeRequest } from '../services/api';
import { distanceText, placeLink, visitInfo } from '../services/place-presentation';
import { stopId } from '../services/outing-draft';
import {
  localContext,
  emptyPreferences,
  learn,
  selections,
  shortFlow,
  type Preferences,
} from '../services/discovery-daily';
import type { DiscoveryCard as Card, EchooProfile } from '../models';

export function useDaily(
  cards: Card[],
  context: ReturnType<typeof localContext>,
  profile: EchooProfile | null | undefined,
  broken: ReadonlySet<string>,
  themeIds: Set<string>,
) {
  const { owner, data } = useOutings();
  const key = 'echoo:discovery:preferences:' + owner;
  const [turn, setTurn] = useState(0);
  const { data: library } = useLibrary();
  const [edits, setEdits] = useState<{ key: string; p: Preferences }>();
  const local = useQuery({
    queryKey: [key],
    enabled: !!owner,
    staleTime: Infinity,
    queryFn: async () => {
      const json = await AsyncStorage.getItem(key);
      return json ? (JSON.parse(json) as Preferences) : emptyPreferences;
    },
  });
  const p = edits?.key === key ? edits.p : (local.data ?? emptyPreferences);
  const visits = new Set<string>();
  for (const run of data?.history ?? [])
    run.stops.forEach((s, i) => {
      if (run.visits[i] && run.visits[i].status !== 'skipped') visits.add(s.name);
    });
  const saved = new Set(library?.rows.map((r) => r.place_id));
  function save(next: Preferences) {
    setEdits({ key, p: next });
    if (owner) void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
  }
  return {
    ...selections(cards, context, p, saved, visits, profile, broken, turn, themeIds),
    shuffle: () => setTurn((t) => t + 1),
    remember: (c: Card) => save(learn(p, c)),
    hide: (c: Card) => {
      save(learn(p, c, true));
      Alert.alert('Hidden from your daily picks', c.title, [
        { text: 'Undo', onPress: () => save(p) },
        { text: 'Done' },
      ]);
    },
  };
}

const moods = [
  ['Romantic', 'romantic restaurants'],
  ['Spontaneous', 'things to do open now'],
  ['Peaceful', 'quiet gardens and nature walks'],
  ['Adventurous', 'adventure activities'],
  ['Solo', 'art galleries and museums'],
  ['With friends', 'indoor games'],
  ['Family', 'family attractions'],
  ['On a budget', 'inexpensive things to do'],
  ['Rainy day', 'indoor activities'],
  ['I’m bored', 'unusual things to do'],
];
export function Shortcuts({
  search,
  shuffle,
  canShuffle,
}: {
  search: (s: string) => void;
  shuffle: () => void;
  canShuffle: boolean;
}) {
  const [more, setMore] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
        {(
          [
            ['Tonight', 'events tonight', Moon],
            ['Weekend', 'events this weekend', CalendarDays],
            ['Free', 'free things to do', Ticket],
            ['Nearby', 'things to do nearby', Compass],
          ] as const
        ).map(([label, q, Icon]) => (
          <Pressable key={label} accessibilityRole="button" style={s.chip} onPress={() => search(q)}>
            <Icon size={15} color={C.peach} />
            <Text style={s.label}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={s.between}>
        <TourPressable tour="mood"
          style={s.line}
          accessibilityRole="button"
          accessibilityState={{ expanded: more }}
          onPress={() => setMore(!more)}
        >
          <Sparkles size={17} color={C.peach} />
          <Text style={s.action}>Choose a mood</Text>
          <ChevronRight
            size={16}
            color={C.peach}
            style={{ transform: [{ rotate: more ? '90deg' : '0deg' }] }}
          />
        </TourPressable>
        {canShuffle && (
          <Pressable accessibilityRole="button" style={s.line} onPress={shuffle}>
            <Shuffle size={16} color={C.peach} />
            <Text style={s.action}>Surprise me</Text>
          </Pressable>
        )}
      </View>
      {more && (
        <View style={{ flexWrap: 'wrap', flexDirection: 'row', gap: 7 }}>
          {moods.map(([name, q]) => (
            <TourPressable tour={name === 'Romantic' ? 'mood-pick' : undefined} key={name} accessibilityRole="button" style={s.chip} onPress={() => search(q)}>
              <Text style={s.label}>{name}</Text>
            </TourPressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function DailyCover({
  place,
  open,
  hide,
  now,
  fail,
}: {
  place: Card;
  open: () => void;
  hide: () => void;
  now: number;
  fail: (url: string) => void;
}) {
  const { image, fail: failed, unavailable } = useDiscoveryImage(place);
  useEffect(() => {
    if (unavailable && place.image) fail(place.image.url);
  }, [unavailable, place, fail]);
  if (!image) return null;
  const rating = place.providerRating ?? place.community?.ratingAverage;
  return (
    <View style={s.cover}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Open ' + place.title} onPress={open}>
        <Image
          source={{ uri: image.url }}
          resizeMode="cover"
          style={s.photo}
          onError={() => failed(image.url)}
          fadeDuration={200}
        />
      </Pressable>
      <View style={s.caption}>
        <View style={s.between}>
          <Text style={s.kicker}>{place.trending ? 'TRENDING THIS WEEK' : 'PICK OF THE DAY'}</Text>
          <View style={s.controls}>
            <SavePlace place={place} compact />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hide this suggestion"
              style={s.dismiss}
              onPress={hide}
            >
              <X size={18} color={C.textSecondary} />
            </Pressable>
          </View>
        </View>
        <Pressable onPress={open} accessibilityRole="button" style={{ gap: 3 }}>
          <Text style={s.title} numberOfLines={2}>{place.title}</Text>
          <Text style={[s.sub, { fontSize: 13 }]}>
            {rating ? <Text style={s.score}>★ {rating.toFixed(1)} </Text> : null}
            {[
              place.category.replace(/[_-]+/g, ' '),
              distanceText(place.distanceMeters, place.country),
              visitInfo(place, now),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </Pressable>
        <PlaceCredit source={place.source} image={image} style={{ marginTop: 4 }} />
      </View>
    </View>
  );
}

export function DailyFlow({
  cards,
  now,
  city,
  zone,
  open,
}: {
  cards: Card[];
  now: number;
  city: string;
  zone: string;
  open: (c: Card) => void;
}) {
  const plan = shortFlow(cards, city, now);
  if (!plan) return null;
  const { entry, walk, stops, total } = plan;
  const time = (minutes: number) =>
    new Intl.DateTimeFormat(undefined, { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(
      entry.start + minutes * 60000,
    );
  return (
    <LinearGradient colors={[C.mint, C.mintEnd]} style={{ borderRadius: 22, padding: 16, gap: 4 }}>
      <Text style={s.heading}>Got two hours?</Text>
      <Text style={s.sub}>
        {entry.minutes} min Flow ·{' '}
        {total == null
          ? 'Check prices at each stop'
          : total === 0
            ? 'Free entry'
            : 'From ' + (stops[0].country === 'GB' ? '£' : '$') + total}
      </Text>
      {stops.map((c, i) => (
        <View key={c.id}>
          {i === 1 && (
            <Text
              style={[s.sub, { marginLeft: 8, borderLeftColor: C.gold, borderLeftWidth: 1, paddingLeft: 12 }]}
            >
              About {walk} min walking · estimate
            </Text>
          )}
          <Pressable accessibilityRole="button" onPress={() => open(c)} style={s.line}>
            <Clock color={C.peach} size={16} />
            <Text style={s.action}>{time(i ? 45 + walk : 0)}</Text>
            <Text style={[s.label, { flex: 1 }]}>{c.title}</Text>
            <ChevronRight size={16} color={C.ink} />
          </Pressable>
        </View>
      ))}
      <AddToCalendar entry={entry} />
    </LinearGradient>
  );
}

export function PlaceTools({
  card,
  city,
  activity,
  hide,
}: {
  card: Card;
  city: string;
  activity: string;
  hide?: () => void;
}) {
  const router = useRouter();
  const url = placeLink(card);
  function report() {
    const send = (reason: string) =>
      edgeRequest('discovery-ops', {
        body: { reason, city, country: card.country, activity, place: stopId(card) },
      })
        .then(() => Alert.alert('Thanks for the report'))
        .catch(() => Alert.alert('Report could not be sent', 'Try again later.'));
    Alert.alert('Report a listing', card.title, [
      { text: 'Closed', onPress: () => void send('closed') },
      { text: 'Wrong activity', onPress: () => void send('unrelated') },
      { text: 'Wrong details', onPress: () => void send('incorrect') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }
  return (
    <View style={[s.between, { paddingHorizontal: 8, flexWrap: 'wrap' }]}>
      <Pressable
        accessibilityRole="button"
        style={s.line}
        onPress={() => {
          cachePlace(card);
          router.push({ pathname: '/planner', params: { anchor: stopId(card) } });
        }}
      >
        <Text style={s.action}>+ Flow</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        style={s.line}
        onPress={() =>
          void Linking.openURL(
            card.latitude != null && card.longitude != null
              ? 'https://www.google.com/maps/dir/?api=1&destination=' + card.latitude + ',' + card.longitude
              : url,
          ).catch(() => Alert.alert('Directions unavailable'))
        }
      >
        <Text style={s.action}>Go there</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        style={s.line}
        onPress={() => void Share.share({ message: card.title + ' ' + url }).catch(() => {})}
      >
        <Text style={s.action}>Share</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        style={s.line}
        onPress={() =>
          Alert.alert(card.title, undefined, [
            ...(hide ? [{ text: 'Hide from daily picks', onPress: hide }] : []),
            { text: 'Report a problem', onPress: report },
            { text: 'Cancel', style: 'cancel' },
          ])
        }
      >
        <Text style={s.sub}>More</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  cover: {
    borderRadius: 23,
    overflow: 'hidden',
    backgroundColor: C.cardSolid,
    borderColor: C.border,
    borderWidth: 1,
  },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  line: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 44 },
  chip: {
    minHeight: 44,
    backgroundColor: C.surfaceElevated,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: C.borderLight,
    paddingHorizontal: 13,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
  },
  action: { fontFamily: F.uiSemiBold, fontSize: 15, color: C.peach },
  label: { fontFamily: F.uiMedium, fontSize: 15, color: C.ink },
  sub: { fontFamily: F.ui, fontSize: 14, color: C.textSecondary },
  heading: { fontFamily: F.display, fontSize: 24, color: C.ink },
  photo: { width: '100%', aspectRatio: 1.25, maxHeight: 460, backgroundColor: C.surfaceSubtle },
  caption: { paddingHorizontal: 14, paddingBottom: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', marginRight: -9 },
  dismiss: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.display, fontSize: 19, lineHeight: 23, color: C.ink, letterSpacing: -0.3 },
  score: { fontFamily: F.uiSemiBold, color: C.gold },
  kicker: { fontFamily: F.uiBold, fontSize: 10, letterSpacing: 1.15, color: C.peach, flexShrink: 1 },
});
