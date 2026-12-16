import { useEffect } from 'react';
import { priceHint } from '../services/browse';
import { distanceText } from '../services/place-presentation';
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
export function EditorialPlaceCard({
  place,
  onPress,
  featured = false,
  listRow = false,
  compact = false,
  textOnly = false,
  onUnavailable,
}: {
  place: DiscoveryCard;
  onPress: () => void;
  featured?: boolean;
  listRow?: boolean;
  compact?: boolean;
  textOnly?: boolean;
  onUnavailable?: (url: string) => void;
}) {
  const { image, fail, unavailable } = useDiscoveryImage(place);
  useEffect(() => {
    if (unavailable && place.image?.url) onUnavailable?.(place.image.url);
  }, [unavailable, place.image?.url, onUnavailable]);
  const url = textOnly ? undefined : image?.url;
  const credit = photoCredit(url ? image : null) || (place.source === 'google_places' ? 'Google Maps' : '');
  const category = (place.placement?.sponsored ? 'Sponsored · ' : '') + place.category.replace(/[_-]+/g, ' ');
  const distance = place.distanceMeters;
  const near = distanceText(distance, place.country);
  const location = near ? near + ' away' : place.city;
  const rating = place.providerRating ?? place.community?.ratingAverage;
  if (listRow) {
    const price = priceHint(place);
    const meta = [rating && rating > 0 ? '★ ' + rating.toFixed(1) : '', category, price, near]
      .filter(Boolean)
      .join('  ·  ');
    const street = place.address?.split(',')[0];
    return (
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void triggerHaptic.light();
            onPress();
          }}
          style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
        >
          {url ? <Image source={{ uri: url }} style={styles.thumbnail} onError={() => fail(url)} /> : null}
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.rowName} numberOfLines={2}>
              {place.title}
            </Text>
            <Text style={styles.rowMeta} numberOfLines={2}>
              {meta}
            </Text>
            {street && street !== place.title ? (
              <Text style={styles.meta} numberOfLines={1}>
                {street}
              </Text>
            ) : null}
            {credit ? <Text style={styles.rowCredit}>{credit}</Text> : null}
          </View>
        </Pressable>
        <View>
          <LikePlace place={place} compact />
          <SavePlace place={place} compact />
        </View>
      </View>
    );
  }
  if (!url || !/^https?:\/\//i.test(url)) {
    const line = [
      place.address?.split(',')[0] || place.city,
      near,
      rating && rating > 0 ? '★ ' + rating.toFixed(1) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <View style={styles.listing}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Open ' + place.title}
          onPress={() => {
            void triggerHaptic.light();
            onPress();
          }}
          style={({ pressed }) => [styles.listingCopy, pressed && styles.pressed]}
        >
          <Text style={styles.category} numberOfLines={1}>
            {category}
          </Text>
          <Text style={styles.title} numberOfLines={3}>
            {place.title}
          </Text>
          {line ? (
            <Text style={styles.meta} numberOfLines={2}>
              {line}
            </Text>
          ) : null}
          {credit ? <Text style={styles.credit}>{credit}</Text> : null}
        </Pressable>
        <LikePlace place={place} />
        <SavePlace place={place} />
      </View>
    );
  }
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${place.title}`}
        onPress={() => {
          void triggerHaptic.light();
          onPress();
        }}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      >
        <View style={[styles.media, compact && styles.tile, featured && styles.hero]}>
          <Image
            source={{ uri: url }}
            resizeMode="cover"
            style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
            onError={() => fail(url)}
          />
          {featured ? (
            <>
              <LinearGradient
                colors={['transparent', 'rgba(16,15,13,0.25)', 'rgba(16,15,13,0.94)']}
                locations={[0, 0.35, 1]}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.heroCopy}>
                <Text style={styles.heroCategory}>{category}</Text>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {place.title}
                </Text>
                <Text style={styles.heroMeta} numberOfLines={2}>
                  {place.address || placeSummary(place)}
                </Text>
                <View style={styles.heroBottom}>
                  <View style={styles.location}>
                    <MapPin size={13} color="#e4d8cb" />
                    <Text style={styles.heroMeta}>{location}</Text>
                  </View>
                </View>
              </View>
            </>
          ) : null}
          {!featured && rating != null && rating > 0 && Number.isFinite(rating) ? (
            <View style={[styles.rating, compact && styles.smallRating]}>
              <Star size={11} fill="#f5dfbc" color="#f5dfbc" />
              <Text style={styles.ratingText}>{rating.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
        {!featured ? (
          <View style={[styles.copy, compact && { paddingTop: 7, gap: 2 }]}>
            <Text style={[styles.category, compact && styles.smallCategory]} numberOfLines={1}>
              {category}
            </Text>
            <Text style={[styles.title, compact && styles.smallTitle]} numberOfLines={2}>
              {place.title}
            </Text>

            <Text style={styles.meta} numberOfLines={1}>
              {compact
                ? near || place.city
                : distance == null && place.address
                  ? place.address.split(',')[0]
                  : location}
              {place.startsAt ? ' · Event' : ''}
            </Text>
          </View>
        ) : null}
        {credit ? <Text style={styles.credit}>{credit}</Text> : null}
      </Pressable>
      <View
        style={[styles.save, compact && { top: 0, left: 0, right: 0, justifyContent: 'space-between', gap: 0 }]}
        pointerEvents="box-none"
      >
        <LikePlace place={place} compact={compact} />
        <SavePlace place={place} compact={compact} />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 10,
    paddingRight: 3,
    paddingVertical: 6,
    borderRadius: 21,
    backgroundColor: '#252320',
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  thumbnail: { width: 70, height: 70, borderRadius: 16, borderCurve: 'continuous' },
  rowName: { fontWeight: '600', fontSize: 16, color: Colors.ink, letterSpacing: -0.25 },
  rowMeta: { fontWeight: '500', fontSize: 13, color: Colors.peach, textTransform: 'capitalize' },
  rowCredit: { fontSize: 11, color: Colors.textMuted },
  tile: { aspectRatio: 1.06, borderRadius: 14, maxHeight: 190 },
  smallCategory: { textTransform: 'capitalize', fontSize: 12, letterSpacing: 0 },
  smallTitle: { fontFamily: Fonts.uiSemiBold, fontSize: 14, lineHeight: 18, letterSpacing: -0.2 },
  smallRating: { bottom: 5, right: 5, paddingHorizontal: 6, paddingVertical: 3, gap: 3 },
  save: { position: 'absolute', top: 7, right: 7, flexDirection: 'row', gap: 3 },
  credit: { fontFamily: Fonts.ui, color: Colors.textMuted, fontSize: 11, marginTop: 5 },
  card: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  media: {
    aspectRatio: 0.81,
    borderRadius: 17,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: '#34302b',
  },
  hero: { minHeight: 255, borderRadius: 25, justifyContent: 'flex-end' },
  listing: {
    backgroundColor: Colors.surface,
    borderRadius: 18,
    paddingLeft: 16,
    paddingRight: 8,
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
  },
  listingCopy: { flex: 1, paddingVertical: 16, gap: 5 },
  copy: { paddingTop: 10, paddingHorizontal: 1, gap: 4 },
  category: {
    fontFamily: Fonts.uiMedium,
    fontSize: 11,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: Colors.peach,
  },
  title: { fontFamily: Fonts.display, fontSize: 18, lineHeight: 22, letterSpacing: -0.4, color: Colors.ink },
  meta: { fontFamily: Fonts.ui, fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  heroCopy: { paddingTop: 72, paddingBottom: 20, paddingHorizontal: 20, gap: 7 },
  heroCategory: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 10,
    letterSpacing: 1.7,
    textTransform: 'uppercase',
    color: '#f5dfbc',
  },
  heroTitle: { fontFamily: Fonts.display, fontSize: 29, lineHeight: 34, letterSpacing: -0.7, color: '#fffaf3' },
  heroBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 },
  heroMeta: { fontFamily: Fonts.ui, fontSize: 13, color: '#e4d8cb', flexShrink: 1 },
  rating: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: 'rgba(20,19,16,0.86)',
  },
  ratingText: { fontFamily: Fonts.uiSemiBold, fontSize: 11, color: '#fffaf3' },
});
