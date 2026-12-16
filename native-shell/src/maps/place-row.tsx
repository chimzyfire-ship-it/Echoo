import { useRouter } from 'expo-router';
import { Alert, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarPlus, ChevronRight, LocateFixed, Navigation } from 'lucide-react-native';
import { useOpenCalendar } from '../calendar/shared';
import { dayKey } from '../calendar/model';
import { photoCredit, useDiscoveryImage } from '../components/use-discovery-image';
import { cachePlace } from '../services/place-cache';
import { Colors, Fonts } from '../theme/tokens';
import { opening,priceBand,directions, type MapItem } from './model';
import { pinKind } from './markers';
import { LikePlace, SavePlace } from './saved';

export function PlaceRow({ item, locate, distance }: { item: MapItem; locate?: () => void; distance: boolean }) {
  const router = useRouter();
  const calendar = useOpenCalendar();
  const { place, plan, title, address, latitude, longitude } = item;
  const { image, fail } = useDiscoveryImage(place);
  const { Icon, color } = pinKind(item);
  const credit = photoCredit(image) || (place?.source === 'google_places' ? 'Google Maps' : '');
  const meters = place?.distanceMeters;
  const far = distance && meters != null && meters >= 0
    ? place?.country === 'GB' ? (meters / 1609.344).toFixed(1) + ' mi'
      : meters < 1000 ? Math.round(meters) + ' m' : (meters / 1000).toFixed(1) + ' km'
    : '';
  const cost = place ? priceBand(place) : -1;
  const facts = place ? [place.providerRating ? '★ '+place.providerRating.toFixed(1)+' Google' : '',cost===0?'Free':cost>0?(place.country==='GB'?'£':'$').repeat(cost):'',opening(place,Date.now())].filter(Boolean).join(' · ') : '';
  const label = plan ? new Date(plan.start).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) :
    [place?.placement?.sponsored ? 'Sponsored' : '', place?.category || 'Dropped pin', far].filter(Boolean).join(' · ');

  function add() {
    if (plan) return calendar(undefined, dayKey(plan.start));
    calendar({ id: '', title, location: address, kind: place?.type === 'event' ? 'Event' : 'Place',
      start: Date.parse(place?.startsAt || ''), minutes: 60, stops: [{ placeId: place?.canonicalId || place?.id, category: place?.category, name: title, address, latitude, longitude }] });
  }
  function open() {
    if (!place) return add();
    cachePlace(place);
    router.push({ pathname: '/place/[id]', params: { id: item.id } });
  }
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Pressable onPress={open} accessibilityRole="button" style={[s.row, { flex: 1 }]}
          accessibilityLabel={place ? 'View ' + title : 'Open calendar for ' + title}>
          {image ? <Image source={{ uri: image.url }} accessibilityLabel={image.alt} onError={() => fail(image.url)} style={s.cover} />
            : <View style={s.cover}><Icon size={26} color={color} /></View>}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.label} numberOfLines={1}>{label}</Text>
            <Text style={s.title} numberOfLines={2}>{title}</Text>
            <Text style={s.sub} numberOfLines={1}>{plan?.title || address}</Text>
          </View>
          <ChevronRight size={16} color={Colors.textSecondary} />
        </Pressable>
        {place ? <SavePlace place={place} /> : null}
      </View>
      {facts ? <Text style={s.sub}>{facts}</Text>:null}
      {credit ? <Text style={s.credit}>{credit}</Text> : null}
      <View style={[s.row,{flexWrap:'wrap'}]}>
        <Pressable style={[s.action, { backgroundColor: Colors.peach }]} accessibilityRole="button"
          onPress={() => void Linking.openURL(directions(item, Platform.OS === 'ios')).catch(() =>
            Alert.alert('Directions unavailable', 'Open your preferred maps app and search for ' + title + '.'))}>
          <Navigation size={15} color={Colors.inkDark} />
          <Text style={[s.actionText, { color: Colors.inkDark }]}>Directions</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={s.action} onPress={add}>
          <CalendarPlus size={16} color={Colors.ink} />
          <Text style={s.actionText}>{plan ? 'View plan' : 'Calendar'}</Text>
        </Pressable>
        {place ? <LikePlace place={place} /> : null}
        {locate ? <Pressable accessibilityRole="button" accessibilityLabel={'Locate ' + title + ' on map'} style={[s.action, { flex: 0, width: 44 }]} onPress={locate}>
          <LocateFixed size={19} color={Colors.peach} />
        </Pressable> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { paddingHorizontal: 16, paddingBottom: 14, gap: 9 },
  row: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  cover: { height: 70, width: 70, borderRadius: 17, backgroundColor: Colors.peachSubtle, justifyContent: 'center', alignItems: 'center' },
  label: { fontFamily: Fonts.uiSemiBold, color: Colors.peach, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.9 },
  title: { fontFamily: Fonts.display, color: Colors.ink, fontSize: 18 },
  sub: { fontFamily: Fonts.ui, color: Colors.textSecondary, fontSize: 13 },
  credit: { fontFamily: Fonts.uiMedium, color: Colors.textSecondary, fontSize: 12 },
  action: { flex: 1, minHeight: 44, paddingVertical: 6, backgroundColor: Colors.glassPill, borderRadius: 15, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontFamily: Fonts.uiSemiBold, color: Colors.ink, fontSize: 14, flexShrink: 1 },
});
