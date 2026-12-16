import { useDiscoveryImage, photoCredit } from './use-discovery-image';
import { LikePlace, SavePlace } from '@/src/maps/saved';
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
  const category = (place.placement?.sponsored ? 'Sponsored · ' : '') + place.category.replace(/[_-]+/g, ' ');
  const distance = place.distanceMeters;
  const location = distance == null ? place.city : place.country === 'GB'
    ? distance < 161 ? 'Under 0.1 mi away' : `${(distance / 1609.344).toFixed(1)} mi away`
    : distance < 1000
    ? `${Math.round(distance)} m away` : `${(distance / 1000).toFixed(1)} km away`;
  const rating = place.providerRating ?? place.community?.ratingAverage;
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
              <Text style={styles.heroTitle} numberOfLines={2}>{place.title}</Text>
              <Text style={styles.heroMeta} numberOfLines={2}>{place.address || placeSummary(place)}</Text>
              <View style={styles.heroBottom}>
                <View style={styles.location}><MapPin size={13} color="#e4d8cb" /><Text style={styles.heroMeta}>{location}</Text></View>
              </View>
            </View>
          </>
        ) : null}
        {!featured && rating != null && rating > 0 && Number.isFinite(rating) ? (
          <View style={styles.rating}><Star size={11} fill="#f5dfbc" color="#f5dfbc" /><Text style={styles.ratingText}>{rating.toFixed(1)}</Text></View>
        ) : null}
      </View>
      {!featured ? (
        <View style={styles.copy}>
          <Text style={styles.category} numberOfLines={1}>{category}</Text>
          <Text style={styles.title} numberOfLines={2}>{place.title}</Text>

          <Text style={styles.meta} numberOfLines={1}>{distance == null && place.address ? place.address.split(',')[0] : location}{place.startsAt ? ' · Event' : ''}</Text>
        </View>
      ) : null}
      {credit ? <Text style={styles.credit}>{credit}</Text> : null}
    </Pressable>
    <View style={styles.save}><LikePlace place={place} /><SavePlace place={place} /></View>
    </View>
  );
}
const styles = StyleSheet.create({
  save: { position: 'absolute', top: 7, right: 7, flexDirection:'row', gap:3 },
  credit: { fontFamily: Fonts.ui, color: '#c6c0b5', fontSize: 11, marginTop: 5 },
  card: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  media: { aspectRatio: 0.81, borderRadius: 17, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#34302b' },
  hero: { minHeight: 255, borderRadius: 25, justifyContent:'flex-end' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  fallbackText: { fontFamily: Fonts.display, fontSize: 19, color: '#e4d8cb' },
  copy: { paddingTop: 10, paddingHorizontal: 1, gap: 4 },
  category: { fontFamily: Fonts.uiMedium, fontSize: 11, letterSpacing: 0.7, textTransform: 'uppercase', color: '#cab292' },
  title: { fontFamily: Fonts.display, fontSize: 18, lineHeight: 22, letterSpacing: -0.4, color: Colors.ink },
  meta: { fontFamily: Fonts.ui, fontSize: 12, color: '#cec6ba', marginTop: 2 },
  heroCopy: { paddingTop: 72, paddingBottom: 20, paddingHorizontal: 20, gap: 7 },
  heroCategory: { fontFamily: Fonts.uiSemiBold, fontSize: 10, letterSpacing: 1.7, textTransform: 'uppercase', color: '#f5dfbc' },
  heroTitle: { fontFamily: Fonts.display, fontSize: 29, lineHeight: 34, letterSpacing: -0.7, color: '#fffaf3' },
  heroBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 },
  heroMeta: { fontFamily: Fonts.ui, fontSize: 13, color: '#e4d8cb', flexShrink: 1 },
  rating: { position: 'absolute', bottom: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: 'rgba(20,19,16,0.86)' },
  ratingText: { fontFamily: Fonts.uiSemiBold, fontSize: 11, color: '#fffaf3' },
});
