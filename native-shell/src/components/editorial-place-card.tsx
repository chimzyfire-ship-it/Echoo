import { useDiscoveryImage, photoCredit } from './use-discovery-image';
import { SavePlace } from '@/src/maps/saved';
import { LinearGradient } from 'expo-linear-gradient';
import { MapPin, Star } from 'lucide-react-native';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { DiscoveryCard } from '@/src/models';
import { placeSummary } from '@/src/services/place-summary';
import { Colors, Fonts } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

/** Photo-led cards scoped to Home and Discover. */
export function EditorialPlaceCard({ place, onPress, featured = false }: {
  place: DiscoveryCard; onPress: () => void; featured?: boolean;
}) {
  const { image, fail } = useDiscoveryImage(place);
  const url = image?.url;
  const credit = photoCredit(image) || (place.source === 'google_places' ? 'Google Maps' : '');
  const category = place.category.replace(/[_-]+/g, ' ');
  const distance = place.distanceMeters;
  const location = distance == null ? place.city : place.country === 'GB'
    ? distance < 161 ? 'Under 0.1 mi away' : `${(distance / 1609.344).toFixed(1)} mi away`
    : distance < 1000
    ? `${Math.round(distance)} m away` : `${(distance / 1000).toFixed(1)} km away`;
  const rating = place.community?.ratingAverage;
  return (
    <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${place.title}`}
      onPress={() => { void triggerHaptic.light(); onPress(); }}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={[styles.media, featured && styles.hero]}>
        {url ? (
          <Image source={{ uri: url }} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
            onError={() => fail(url)} />
        ) : (
          <LinearGradient colors={['#615447', '#302d29']} style={styles.fallback}>
            {!featured ? (
              <>
                <MapPin size={32} strokeWidth={1} color={Colors.peach} />
                <Text style={styles.fallbackText}>{place.city}</Text>
              </>
            ) : null}
          </LinearGradient>
        )}
        {featured ? (
          <>
            <LinearGradient colors={['transparent', 'rgba(16,15,13,0.25)', 'rgba(16,15,13,0.94)']}
              locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />
            <View style={styles.heroCopy}>
              <Text style={styles.heroCategory}>{category}</Text>
              <Text style={styles.heroTitle} numberOfLines={3}>{place.title}</Text>
              <Text style={styles.heroMeta} numberOfLines={2}>{placeSummary(place)}</Text>
              <View style={styles.heroBottom}>
                <View style={styles.location}><MapPin size={13} color="#e4d8cb" /><Text style={styles.heroMeta}>{location}</Text></View>
              </View>
            </View>
          </>
        ) : null}
        {rating != null && rating > 0 && Number.isFinite(rating) ? (
          <View style={styles.rating}><Star size={11} fill="#f5dfbc" color="#f5dfbc" /><Text style={styles.ratingText}>{rating.toFixed(1)}</Text></View>
        ) : null}
      </View>
      {!featured ? (
        <View style={styles.copy}>
          <Text style={styles.category} numberOfLines={1}>{category}</Text>
          <Text style={styles.title} numberOfLines={2}>{place.title}</Text>
          <Text style={styles.meta} numberOfLines={2}>{placeSummary(place)}</Text>
          <Text style={styles.meta} numberOfLines={1}>{location}{place.startsAt ? ' · Event' : ''}</Text>
        </View>
      ) : null}
      {credit ? <Text style={styles.credit}>{credit}</Text> : null}
    </Pressable>
    <View style={styles.save}><SavePlace place={place} /></View>
    </View>
  );
}
const styles = StyleSheet.create({
  save: { position: 'absolute', top: 9, left: 9, backgroundColor: 'rgba(20,19,16,0.84)', borderRadius: 22 },
  credit: { fontFamily: Fonts.ui, color: '#c6c0b5', fontSize: 11, marginTop: 5 },
  card: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  media: { aspectRatio: 0.92, borderRadius: 19, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#34302b' },
  hero: { aspectRatio: 1.12, borderRadius: 25 },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  fallbackText: { fontFamily: Fonts.display, fontSize: 19, color: '#e4d8cb' },
  copy: { paddingTop: 12, paddingHorizontal: 2, gap: 5 },
  category: { fontFamily: Fonts.uiMedium, fontSize: 10, letterSpacing: 1.2, textTransform: 'uppercase', color: '#cab292' },
  title: { fontFamily: Fonts.display, fontSize: 19, lineHeight: 24, letterSpacing: -0.4, color: Colors.ink },
  meta: { fontFamily: Fonts.ui, fontSize: 12, color: '#b9b3a9', marginTop: 2 },
  heroCopy: { position: 'absolute', bottom: 20, left: 22, right: 22, gap: 8 },
  heroCategory: { fontFamily: Fonts.uiSemiBold, fontSize: 10, letterSpacing: 1.7, textTransform: 'uppercase', color: '#f5dfbc' },
  heroTitle: { fontFamily: Fonts.display, fontSize: 29, lineHeight: 34, letterSpacing: -0.7, color: '#fffaf3' },
  heroBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 },
  heroMeta: { fontFamily: Fonts.ui, fontSize: 13, color: '#e4d8cb', flexShrink: 1 },
  rating: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: 'rgba(20,19,16,0.86)' },
  ratingText: { fontFamily: Fonts.uiSemiBold, fontSize: 11, color: '#fffaf3' },
});
