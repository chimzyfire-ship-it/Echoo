import { uberUrl } from './flow';
import { distanceText } from '../services/place-presentation';
import { cost as admission } from '../services/activities';
import { EventCredit } from '../components/event-credit';
import { PlaceCredit } from '../components/place-credit';
import { useRouter } from 'expo-router';
import { Alert, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarPlus, ChevronRight, LocateFixed, Navigation } from 'lucide-react-native';
import { useOpenCalendar } from '../calendar/shared';
import { dayKey } from '../calendar/model';
import { useDiscoveryImage } from '../components/use-discovery-image';
import { cachePlace } from '../services/place-cache';
import { Colors, Fonts } from '../theme/tokens';
import { opening, priceBand, directions, type MapItem } from './model';
import { pinKind } from './markers';
import { LikePlace, SavePlace } from './saved';

type Props = {
  highlight?: string;
  item: MapItem;
  locate?: () => void;
  distance: boolean;
  pinDistance?: number;
  preview?: boolean;
  zone: string;
  toggleFlow?: (item: MapItem) => void;
  stop?: number;
};
export function PlaceRow({
  item,
  locate,
  distance,
  highlight,
  preview,
  pinDistance,
  zone,
  toggleFlow,
  stop,
}: Props) {
  const router = useRouter();
  const calendar = useOpenCalendar();
  const { place, plan, title, address, latitude, longitude } = item;
  const { image, fail } = useDiscoveryImage(place);
  const { Icon, color } = pinKind(item);
  const meters = place?.distanceMeters;
  const far =
    pinDistance !== undefined
      ? distanceText(pinDistance, place?.country) + ' from pin'
      : distance
        ? distanceText(meters ?? null, place?.country)
        : '';
  const band = place ? priceBand(place) : -1;
  const currency = place?.country === 'GB' ? '£' : '$';
  const rating = place?.providerRating ?? place?.community?.ratingAverage;
  const price =
    place && admission(place) === 'Free'
      ? 'Free'
      : place?.minPrice && place.minPrice > 0
        ? 'From ' + currency + place.minPrice
        : band > 0
          ? currency.repeat(band)
          : '';
  const start =
    place?.type === 'event' && place.startsAt && Number.isFinite(Date.parse(place.startsAt))
      ? place.startsAt.includes('T')
        ? new Date(place.startsAt).toLocaleString(undefined, {
            timeZone: place.venueTimeZone || zone,
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })
        : place.startsAt
      : '';
  const facts = place
    ? [rating ? '★ ' + rating.toFixed(1) : '', price, start || opening(place, Date.now())]
        .filter(Boolean)
        .join(' · ')
    : '';
  const label = plan
    ? new Date(plan.start).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : [
        place?.placement?.sponsored ? 'Sponsored' : highlight,
        place?.category?.replace(/_/g, ' ') || 'Dropped pin',
        far,
      ]
        .filter(Boolean)
        .join(' · ');

  function add() {
    if (plan) return calendar(undefined, dayKey(plan.start));
    calendar({
      id: '',
      title,
      url: listing ? place?.bookingUrl : undefined,
      location: address,
      kind: place?.type === 'event' ? 'Event' : 'Place',
      start: Date.parse(place?.startsAt || ''),
      minutes: 60,
      stops: [
        {
          placeId: place?.canonicalId || place?.id,
          category: place?.category,
          name: title,
          address,
          latitude,
          longitude,
        },
      ],
    });
  }
  const listing = place?.source === 'event_feed';
  function open() {
    if (listing && place.bookingUrl) {
      void Linking.openURL(place.bookingUrl).catch(() => Alert.alert('Could not open this event'));
      return;
    }
    if (!place) return add();
    cachePlace(place);
    router.push({ pathname: '/place/[id]', params: { id: item.id } });
  }
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Pressable
          onPress={open}
          accessibilityRole="button"
          style={[s.row, { flex: 1 }]}
          accessibilityLabel={place ? 'View ' + title : 'Open calendar for ' + title}
        >
          {image ? (
            <Image
              source={{ uri: image.url }}
              accessibilityLabel={image.alt}
              onError={() => fail(image.url)}
              style={[s.cover, preview && s.hero]}
            />
          ) : (
            <View style={s.cover}>
              <Icon size={26} color={color} />
            </View>
          )}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.label} numberOfLines={1}>
              {label}
            </Text>
            <Text style={s.title} numberOfLines={2}>
              {title}
            </Text>
            <Text style={s.sub} numberOfLines={1}>
              {plan?.title || address}
            </Text>
            {!!facts && <Text style={s.facts}>{facts}</Text>}
          </View>
          {listing && <Text style={s.label}>Details ↗</Text>}
          {!place && <ChevronRight size={16} color={Colors.textSecondary} />}
        </Pressable>
        {place && !listing && (
          <View>
            <SavePlace place={place} />
            <LikePlace place={place} />
          </View>
        )}
      </View>
      <PlaceCredit source={place?.source} image={image} grouped={preview} />
      <EventCredit source={place?.eventSource} />
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Pressable
          style={[s.action, { backgroundColor: Colors.peach }]}
          accessibilityRole="button"
          onPress={() =>
            void Linking.openURL(directions(item, Platform.OS === 'ios')).catch(() =>
              Alert.alert(
                'Directions unavailable',
                'Open your preferred maps app and search for ' + title + '.',
              ),
            )
          }
        >
          <Navigation size={15} color={Colors.inkDark} />
          <Text style={[s.actionText, { color: Colors.inkDark }]}>Go there</Text>
        </Pressable>
        {place && (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={'Open Uber for ' + title}
            style={s.ride}
            onPress={() => void Linking.openURL(uberUrl(item)).catch(() => Alert.alert('Could not open Uber'))}
          >
            <Text style={s.actionText}>Uber</Text>
          </Pressable>
        )}
        {place && toggleFlow && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: !!stop }}
            accessibilityLabel={stop ? 'Remove ' + title + ' from Flow' : 'Add ' + title + ' to Flow'}
            style={[s.ride, !!stop && { backgroundColor: Colors.peachSubtle }]}
            onPress={() => toggleFlow(item)}
          >
            <Text style={s.actionText}>{stop ? 'Stop ' + stop : '+ Flow'}</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={plan ? 'View plan' : 'Add to calendar'}
          style={place ? s.icon : s.action}
          onPress={add}
        >
          <CalendarPlus size={16} color={Colors.ink} />
          {!place && <Text style={s.actionText}>{plan ? 'View plan' : 'Calendar'}</Text>}
        </Pressable>
        {locate ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Locate ' + title + ' on map'}
            style={s.icon}
            onPress={locate}
          >
            <LocateFixed size={19} color={Colors.peach} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { paddingHorizontal: 16, paddingBottom: 14, gap: 9 },
  hero: { width: '33%', maxWidth: 150, height: 101, borderRadius: 18 },
  facts: { fontFamily: Fonts.uiMedium, color: Colors.ink, fontSize: 13, marginTop: 3 },
  ride: {
    minWidth: 50,
    minHeight: 44,
    backgroundColor: Colors.glassPill,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  icon: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  cover: {
    height: 70,
    width: 70,
    borderRadius: 17,
    backgroundColor: Colors.peachSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: {
    fontFamily: Fonts.uiSemiBold,
    color: Colors.peach,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
  },
  title: { fontFamily: Fonts.display, color: Colors.ink, fontSize: 18 },
  sub: { fontFamily: Fonts.ui, color: Colors.textSecondary, fontSize: 13 },
  action: {
    flexGrow: 1,
    minWidth: 100,
    minHeight: 44,
    paddingVertical: 6,
    backgroundColor: Colors.glassPill,
    borderRadius: 15,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { fontFamily: Fonts.uiSemiBold, color: Colors.ink, fontSize: 14, flexShrink: 1 },
});
