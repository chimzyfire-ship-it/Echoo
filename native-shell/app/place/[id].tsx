import { LikePlace, SavePlace } from '@/src/maps/saved';
import { directions, hasPoint, priceBand } from '@/src/maps/model';
import { useOpenCalendar } from '@/src/calendar/shared';
import { useEffect, useState } from 'react';
import { PlaceGallery } from '@/src/components/place-gallery';
import {
  clean,
  distanceText,
  placeLink,
  resolvePlace,
  safeLink,
  upcomingEvents,
  visitInfo,
} from '@/src/services/place-presentation';
import { supportsCompanion, schedule, stopId } from '@/src/services/outing-draft';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Linking, Platform, Share } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowUpRight, CalendarPlus, MapPin, Share2, X } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { NearbyStays } from '@/src/components/nearby-stays';
import { PrimaryButton } from '@/src/components/primary-button';
import { ScreenLoading, ScreenMessage } from '@/src/components/screen-state';
import { getPlaceDetail, type QuickPlanProfileInput } from '@/src/services/api';
import { OutingChoices } from '@/src/components/outing-choices';
import { defaultOutingChoices, generateOuting } from '@/src/services/outing';
import { cachePlace, getCachedPlace } from '@/src/services/place-cache';
import { eligibleListing, venueId } from '@/src/services/linkup';
import { useAuth } from '@/src/providers/auth-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { Colors, Fonts } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

function visit(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert('Could not open link', 'Please try again.'));
}

function DetailRow({ label, note, onPress }: { label: string; note?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [s.row, s.item, pressed && { opacity: 0.6 }]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={s.name}>{label}</Text>
        {note ? <Text style={s.note}>{note}</Text> : null}
      </View>
      <ArrowUpRight size={17} color={Colors.peach} />
    </Pressable>
  );
}

export default function PlaceDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, user } = useAuth();
  const { location } = useEchooLocation();
  const calendar = useOpenCalendar();
  const [hours, showHours] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [choices, setChoices] = useState(defaultOutingChoices);
  const [settingUpOuting, setSettingUpOuting] = useState(false);
  const { id: rawId, section } = useLocalSearchParams<{ id?: string | string[]; section?: string }>();
  const routeId = Array.isArray(rawId) ? (rawId[0] ?? '') : (rawId ?? '');
  const cached = getCachedPlace(routeId);
  const canonicalId = cached?.canonicalId || (routeId.startsWith('google:') ? '' : routeId);
  // Onboarding taste plus the active location — never invented spending
  // history, never a stale city.
  const quickPlanProfile: QuickPlanProfileInput = {
    interests: profile?.interests ?? [],
    eventStyles: profile?.eventStyles ?? [],
    audiences: profile?.audiences ?? [],
    motivations: profile?.motivations ?? [],
    budget: profile?.budget ?? '$',
    energy: profile?.energy ?? 'chill',
    city: location.city,
  };

  const detail = useQuery({
    queryKey: ['place-detail', canonicalId],
    enabled: Boolean(canonicalId) && cached?.source !== 'openstreetmap',
    queryFn: ({ signal }) => getPlaceDetail(canonicalId, signal),
    retry: (failureCount, error) => {
      const status = (error as { status?: number }).status;
      if (status === 404 || status === 422) return false;
      return failureCount < 1;
    },
  });

  const data = detail.data;
  const card = resolvePlace(routeId, cached, data);
  const quickPlan = useMutation({
    mutationFn: () => {
      if (!card || !hasPoint(card)) throw new Error('A map location is needed for this outing.');
      return generateOuting(
        { anchor: card, stopCount: choices.stopCount, profile: quickPlanProfile },
        choices,
        user?.id,
      );
    },
    onSuccess: (plan) => {
      void triggerHaptic.success();
      router.push({
        pathname: '/planner',
        params: { quickPlan: JSON.stringify(plan) },
      });
    },
  });

  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/discover'));
  if (!card)
    return (
      <View style={[s.screen, { paddingTop: insets.top }]}>
        <PrimaryButton label="Back to Discover" variant="quiet" onPress={close} />
        {detail.isLoading ? (
          <ScreenLoading label="Loading place…" />
        ) : (
          <ScreenMessage
            title="Place unavailable"
            body={canonicalId ? 'We couldn’t load the details.' : 'Find this place again in Discover.'}
            action={
              canonicalId ? <PrimaryButton label="Try again" onPress={() => detail.refetch()} /> : undefined
            }
          />
        )}
      </View>
    );

  if (settingUpOuting)
    return (
      <ScrollView
        style={s.screen}
        contentContainerStyle={{
          padding: 20,
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 24,
          gap: 18,
        }}
      >
        <PrimaryButton label="Back to place" variant="quiet" onPress={() => setSettingUpOuting(false)} />
        <Text style={s.title}>Around {card.title}</Text>
        <OutingChoices value={choices} onChange={setChoices} disabled={quickPlan.isPending} />
        {quickPlan.isError ? <Text style={s.error}>{quickPlan.error.message}</Text> : null}
        <PrimaryButton label="Build outing" loading={quickPlan.isPending} onPress={() => quickPlan.mutate()} />
      </ScrollView>
    );

  const reviewed = data?.profile?.human_review_status === 'approved' ? data.profile : null;
  const tags = [reviewed?.vibe_tags, reviewed?.good_for]
    .flatMap((v) => (Array.isArray(v) ? v.map(clean) : []))
    .filter(Boolean)
    .slice(0, 5)
    .join(' · ')
    .replace(/_/g, ' ');
  const summary = clean(reviewed?.summary) || clean(card.description);
  const band = priceBand(card);
  const price =
    band === 0
      ? 'Free'
      : band > 0
        ? (card.country === 'GB' ? '£' : '$').repeat(band)
        : clean(reviewed?.price_band);
  const rating = card.providerRating ?? card.community?.ratingAverage;
  const count = card.providerRating != null ? card.providerRatingCount : card.community?.ratingCount;
  const ratedBy = card.providerRating != null ? 'Google Maps' : 'Echoo';
  const facts = [
    rating && rating > 0
      ? '★ ' + rating.toFixed(1) + (count ? ' (' + count.toLocaleString() + ')' : '') + ' on ' + ratedBy
      : '',
    price,
    distanceText(card.distanceMeters, card.country),
  ]
    .filter(Boolean)
    .join('   ·   ');
  const status = visitInfo(card, now);
  const days = card.weekdayHours ?? [];
  const events = upcomingEvents(data?.relatedEvents ?? [], now);
  const nearby = data?.alternatives?.filter((v) => clean(v.title) && clean(v.id)) ?? [];
  const destination = hasPoint(card)
    ? {
        id: card.id,
        title: card.title,
        address: card.address || card.city,
        latitude: card.latitude,
        longitude: card.longitude,
        place: card,
      }
    : null;
  const url = placeLink(card);
  const openMap = () => {
    if (!destination) return visit(url);
    cachePlace(card);
    router.navigate({
      pathname: '/(tabs)/maps',
      params: {
        focusId: stopId(card),
        request: String(Date.now()),
        category: 'discover',
        search: '',
      },
    });
  };
  const planHere = destination && (card.country ?? 'CA') === (location.market?.country ?? 'CA');
  const stays = destination ? (
    <NearbyStays
      latitude={destination.latitude}
      longitude={destination.longitude}
      destinationName={card.title}
      initiallyOpen={section === 'stays'}
    />
  ) : null;

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <View style={[s.row, s.bar]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close place" style={s.icon} onPress={close}>
          <X color={Colors.ink} size={22} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share place"
          style={s.icon}
          onPress={() =>
            void Share.share({ message: card.title + '\n' + url }).catch(() =>
              Alert.alert('Could not share place'),
            )
          }
        >
          <Share2 size={19} color={Colors.ink} />
        </Pressable>
        <LikePlace place={card} />
        <SavePlace place={card} />
      </View>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <PlaceGallery card={card} detail={data} />
        <View style={{ gap: 7 }}>
          <Text style={s.category}>
            {[card.placement?.sponsored && 'Sponsored', card.category.replace(/[_-]+/g, ' '), card.city]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text selectable accessibilityRole="header" style={s.title}>
            {card.title}
          </Text>
          {facts ? <Text style={s.name}>{facts}</Text> : null}
          {card.source === 'openstreetmap' && safeLink(card.sourceLink) && (
            <DetailRow
              label="© OpenStreetMap contributors"
              note="View the source listing · ODbL"
              onPress={() => visit(safeLink(card.sourceLink))}
            />
          )}
          {safeLink(card.website) && (
            <DetailRow label="Website" onPress={() => visit(safeLink(card.website))} />
          )}
          {safeLink(card.bookingUrl) && (
            <DetailRow label="Book" onPress={() => visit(safeLink(card.bookingUrl))} />
          )}
          {card.phone && (
            <DetailRow
              label="Call"
              note={card.phone}
              onPress={() => visit('tel:' + card.phone!.replace(/[^+0-9]/g, ''))}
            />
          )}
          {card.source === 'google_places' && !card.providerRating ? (
            <Text style={s.note}>Google Maps</Text>
          ) : null}
          {card.startsAt && Number.isFinite(Date.parse(card.startsAt)) ? (
            <Text style={s.name}>{new Date(card.startsAt).toLocaleString()}</Text>
          ) : null}
        </View>
        {section === 'stays' ? stays : null}
        <View style={s.panel}>
          <Pressable accessibilityRole="button" style={[s.row, s.item]} onPress={openMap}>
            <MapPin size={19} color={Colors.peach} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text selectable style={s.name}>
                {card.address || card.city || card.title}
              </Text>
              <Text style={s.link}>Show on map</Text>
            </View>
          </Pressable>
          {status || days.length ? (
            <View style={{ paddingVertical: 12, gap: 6 }}>
              {status ? <Text style={s.name}>{status}</Text> : null}
              {status && card.checkedAt ? (
                <Text style={s.note}>
                  Google Maps · Checked {Math.floor((now - card.checkedAt) / 60000) || 'under 1'} min ago
                </Text>
              ) : null}
              {days.length ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: hours }}
                  style={s.toggle}
                  onPress={() => showHours(!hours)}
                >
                  <Text style={s.link}>
                    {hours ? 'Hide hours' : 'Weekly hours'} {hours ? '−' : '+'}
                  </Text>
                </Pressable>
              ) : null}
              {hours
                ? days.map((day) => (
                    <Text key={day} style={s.note}>
                      {day}
                    </Text>
                  ))
                : null}
            </View>
          ) : null}
          {data?.pulse?.items.map((item) => (
            <View key={item.label + item.value} style={s.item}>
              <Text style={s.note}>{item.label}</Text>
              <Text selectable style={s.name}>
                {item.value}
              </Text>
            </View>
          ))}
        </View>
        {summary && ![card.title, card.address, card.city].includes(summary) ? (
          <Text selectable style={s.body}>
            {summary}
          </Text>
        ) : null}
        {tags ? <Text style={s.link}>{tags}</Text> : null}
        {detail.isError ? (
          <DetailRow label="Some details didn’t load" note="Tap to retry" onPress={() => detail.refetch()} />
        ) : null}
        <View>
          {planHere ? (
            <DetailRow
              label="Plan around this place"
              note="Add up to two more stops"
              onPress={() => {
                cachePlace(card);
                router.push({ pathname: '/planner', params: { anchor: stopId(card) } });
              }}
            />
          ) : null}
          {planHere &&
          supportsCompanion(location) &&
          (card.source !== 'google_places' || card.region === 'Ontario') ? (
            <DetailRow label="Suggest an outing" onPress={() => setSettingUpOuting(true)} />
          ) : null}
          {destination ? (
            <DetailRow
              label="Ride there"
              note="Open Uber"
              onPress={() =>
                visit(
                  'https://m.uber.com/ul/?action=setPickup&dropoff[latitude]=' +
                    destination.latitude +
                    '&dropoff[longitude]=' +
                    destination.longitude +
                    '&dropoff[nickname]=' +
                    encodeURIComponent(card.title),
                )
              }
            />
          ) : null}
          {eligibleListing(card) && (
            <PrimaryButton
              label="Link Up here"
              variant="quiet"
              onPress={() => {
                cachePlace(card);
                router.push({
                  pathname: '/(tabs)/link-up',
                  params: { venue: venueId(card), request: String(Date.now()) },
                });
              }}
            />
          )}
        </View>
        {events.length ? (
          <View>
            <Text style={s.heading}>Coming up</Text>
            {events.map((event) => {
              const ticket = safeLink(event.ticket_url);
              const start = Date.parse(clean(event.starts_at));
              return (
                <View key={clean(event.id) || clean(event.title) + start}>
                  <DetailRow
                    label={clean(event.title)}
                    note={[new Date(start).toLocaleString(), clean(event.price_label), 'Add to calendar']
                      .filter(Boolean)
                      .join(' · ')}
                    onPress={() =>
                      calendar({
                        ...schedule([card], card.city),
                        title: clean(event.title),
                        kind: 'Event',
                        start,
                      })
                    }
                  />
                  {ticket ? (
                    <PrimaryButton variant="quiet" label="View tickets" onPress={() => visit(ticket)} />
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
        {data?.parking?.length ? (
          <View>
            <Text style={s.heading}>Nearby parking</Text>
            {data.parking
              .filter(hasPoint)
              .slice(0, 3)
              .map((p) => (
                <DetailRow
                  key={p.id}
                  label={p.name}
                  note={[p.address, p.walkingMinutes + ' min walk', p.rateSummary].filter(Boolean).join(' · ')}
                  onPress={() => visit(directions({ ...p, title: p.name }, Platform.OS === 'ios'))}
                />
              ))}
          </View>
        ) : null}
        {section !== 'stays' ? stays : null}
        {nearby.length ? (
          <View>
            <Text style={s.heading}>Around here</Text>
            {nearby.map((other) => (
              <DetailRow
                key={clean(other.id)}
                label={clean(other.title)}
                note={[clean(other.category), distanceText(Number(other.distanceMeters ?? NaN), card.country)]
                  .filter(Boolean)
                  .join(' · ')}
                onPress={() => router.push({ pathname: '/place/[id]', params: { id: clean(other.id) } })}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>
      <View style={[s.row, s.dock, { paddingBottom: Math.max(12, insets.bottom) }]}>
        <View style={{ flex: 1 }}>
          <PrimaryButton
            label="Calendar"
            size="sm"
            variant="secondary"
            icon={<CalendarPlus size={17} color={Colors.ink} />}
            onPress={() => calendar(schedule([card], card.city))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <PrimaryButton
            label={destination ? 'Directions' : 'View map'}
            size="sm"
            onPress={() => visit(destination ? directions(destination, Platform.OS === 'ios') : url)}
          />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  bar: { paddingHorizontal: 16, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: Colors.glassPill,
  },
  content: { paddingHorizontal: 18, paddingBottom: 28, gap: 18 },
  panel: { backgroundColor: Colors.surface, borderRadius: 20, paddingHorizontal: 16 },
  item: {
    paddingVertical: 15,
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  toggle: { minHeight: 44, justifyContent: 'center' },
  category: { fontFamily: Fonts.uiSemiBold, color: Colors.peach, fontSize: 14, textTransform: 'capitalize' },
  title: { fontFamily: Fonts.display, fontSize: 33, letterSpacing: -0.7, color: Colors.ink },
  heading: { fontFamily: Fonts.display, fontSize: 24, color: Colors.ink },
  name: { fontFamily: Fonts.uiSemiBold, fontSize: 16, color: Colors.ink },
  body: { fontFamily: Fonts.ui, fontSize: 16, lineHeight: 24, color: Colors.ink },
  note: { fontFamily: Fonts.ui, fontSize: 14, lineHeight: 20, color: Colors.textSecondary },
  link: { fontFamily: Fonts.uiSemiBold, fontSize: 14, color: Colors.peach },
  error: { fontFamily: Fonts.ui, fontSize: 14, color: Colors.error },
  dock: {
    backgroundColor: Colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: 14,
  },
});
