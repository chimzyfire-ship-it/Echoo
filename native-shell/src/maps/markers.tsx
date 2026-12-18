import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Marker, type MapStyleElement } from 'react-native-maps';
import {
  Bookmark,
  Flame,
  Moon,
  Radio,
  Sparkles,
  Ticket,
  CalendarDays,
  Coffee,
  Landmark,
  Layers,
  MapPin,
  Martini,
  Music2,
  Trees,
  Utensils,
} from 'lucide-react-native';
import { DarkColors as Colors, Fonts } from '../theme/tokens';
import { trendingCount } from './picks';
import { descriptions, type Bubble } from './bubbles';
import type { Cluster, MapItem } from './model';

export function mapStyle(dark: boolean): MapStyleElement[] {
  const ink = dark ? '#D8D3C9' : '#595651';
  const ground = dark ? '#242526' : '#F2EEE6';
  return [
    { elementType: 'geometry', stylers: [{ color: ground }] },
    { elementType: 'labels.text.fill', stylers: [{ color: ink }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: ground }] },
    { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: dark ? '#253832' : '#DAE5CF' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: dark ? '#3D3D3F' : '#FFFFFF' }] },
    {
      featureType: 'road.highway',
      elementType: 'geometry',
      stylers: [{ color: dark ? '#655344' : '#EEDABC' }],
    },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: dark ? '#122733' : '#C2DBE8' }] },
    {
      featureType: 'transit.line',
      elementType: 'geometry',
      stylers: [{ color: dark ? '#574F46' : '#D9C9B8' }],
    },
  ];
}

export function pinKind(item: MapItem) {
  const category = item.place?.category || '';
  if (item.plan || item.place?.type === 'event') return { Icon: CalendarDays, color: '#C9BFFF' };
  if (/café|cafe|coffee|bakery/i.test(category)) return { Icon: Coffee, color: '#F7D5B2' };
  if (/restaurant|food|meal|dining/i.test(category)) return { Icon: Utensils, color: '#FFAB89' };
  if (/bar|night|pub|lounge/i.test(category)) return { Icon: Martini, color: '#F9ABC7' };
  if (/park|garden|trail|hike/i.test(category)) return { Icon: Trees, color: '#9AD9BE' };
  if (/art|museum|gallery/i.test(category)) return { Icon: Landmark, color: '#ADCBF8' };
  if (/concert|music|theat/i.test(category)) return { Icon: Music2, color: '#D8AFFB' };
  return { Icon: MapPin, color: Colors.peach };
}

const badges = {
  live: { Icon: Radio, tone: '#FFA19E' },
  trending: { Icon: Flame, tone: '#FFB27D' },
  tonight: { Icon: Moon, tone: '#C8BFFF' },
  saved: { Icon: Bookmark, tone: '#E7C98E' },
  free: { Icon: Ticket, tone: '#95E5C0' },
  personal: { Icon: Sparkles, tone: '#F7D5B2' },
};

type Props = {
  saved: boolean;
  number?: number;
  group: Cluster;
  selected: boolean;
  onPress: () => void;
  bubble?: Bubble;
};
export function VenueMarker({ group, selected, onPress, saved, number, bubble }: Props) {
  const count = group.items.length;
  const item = group.items[0];
  const { Icon, color } = pinKind(item);
  const hot = count > 1 ? trendingCount(group) : 0;
  const photo = bubble?.photo;
  const reason = hot >= 2 ? 'trending' : bubble?.reason;
  const badge = reason && badges[reason];
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const tone = badge?.tone ?? (saved ? Colors.gold : count > 1 ? Colors.ink : color);
  const [tracking, setTracking] = useState(true);
  // Android snapshots native markers. Repaint on changes, including a late
  // photo response, then release the tracking cost even if an image failed.
  useEffect(() => {
    setTracking(true);
    const timer = setTimeout(() => setTracking(false), 250);
    return () => clearTimeout(timer);
  }, [count, selected, tone, Icon, photo, loaded, failed, number, reason, saved]);
  const label = [item.title, reason && descriptions[reason], saved && reason !== 'saved' && 'Saved']
    .filter(Boolean)
    .join(', ');
  const diameter = bubble ? (selected ? 54 : 48) : selected ? 42 : 34;
  const borderColor = selected ? '#FFF4E9' : tone;
  return (
    <Marker
      coordinate={{ latitude: group.latitude, longitude: group.longitude }}
      accessibilityLabel={
        count > 1 ? count + ' places here' + (hot >= 2 ? ', ' + hot + ' trending' : '') : label
      }
      zIndex={selected ? 5 : bubble ? 4 : count > 1 ? 3 : 2}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={tracking}
      onPress={onPress}
      stopPropagation
    >
      {count > 1 ? (
        <View collapsable={false} style={styles.clusterTarget}>
          <View style={[styles.cluster, hot >= 2 && styles.trendingCluster]}>
            {hot >= 2 ? <Flame size={13} color="#A14421" /> : <Layers size={13} color="#746455" />}
            <Text style={styles.clusterText} numberOfLines={1} maxFontSizeMultiplier={1.15}>
              {count} places
            </Text>
          </View>
        </View>
      ) : (
        <View collapsable={false} style={[styles.target, (bubble || badge) && styles.large]}>
          {(selected || reason === 'trending') && <View style={[styles.halo, { backgroundColor: tone }]} />}
          <View
            style={[
              styles.dot,
              {
                width: diameter,
                height: diameter,
                borderColor,
                borderWidth: selected ? 3 : 2,
                backgroundColor: selected ? tone : '#201E1D',
              },
            ]}
          >
            {number ? (
              <Text style={[styles.count, selected && { color: Colors.inkDark }]}>{number}</Text>
            ) : (
              <Icon size={bubble ? 22 : 17} strokeWidth={2.1} color={selected ? Colors.inkDark : tone} />
            )}
            {photo && failed !== photo && (
              <Image
                key={photo}
                source={{ uri: photo }}
                onLoad={() => setLoaded(photo)}
                onError={() => setFailed(photo)}
                fadeDuration={0}
                resizeMethod="resize"
                style={[
                  StyleSheet.absoluteFill,
                  { borderRadius: diameter / 2, opacity: loaded === photo ? 1 : 0 },
                ]}
              />
            )}
          </View>
          {badge && (
            <View style={[styles.badge, { backgroundColor: badge.tone }]}>
              <badge.Icon size={13} color="#211914" strokeWidth={2.4} />
            </View>
          )}
        </View>
      )}
    </Marker>
  );
}

const styles = StyleSheet.create({
  target: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  large: { width: 60, height: 60 },
  clusterTarget: { width: 116, height: 45, alignItems: 'center', justifyContent: 'center' },
  cluster: {
    flexDirection: 'row',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#D6BC9F',
    backgroundColor: '#FFF1E1',
    paddingHorizontal: 9,
    gap: 4,
    alignItems: 'center',
    minHeight: 32,
  },
  trendingCluster: { backgroundColor: '#FFD5AB', borderColor: '#D68C61' },
  clusterText: { fontFamily: Fonts.uiBold, fontSize: 11, color: '#201A15' },
  halo: { ...StyleSheet.absoluteFill, borderRadius: 32, opacity: 0.36 },
  dot: { borderRadius: 30, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  badge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 23,
    height: 23,
    borderWidth: 1.5,
    borderColor: '#201E1D',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { fontFamily: Fonts.uiBold, color: Colors.ink, fontSize: 14 },
});
