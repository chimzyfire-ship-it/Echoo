import { useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LikePlace, SavePlace } from '@/src/maps/saved';
import type { DiscoveryCard } from '@/src/models';
import { Colors, Fonts } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';
import { priceHint } from '../services/browse';
import { distanceText } from '../services/place-presentation';
import { PlaceCredit } from './place-credit';
import { useDiscoveryImage } from './use-discovery-image';

export function EditorialPlaceCard({
  place,
  onPress,
  grouped = false,
  featured = false,
  discoveryLayout,
  textOnly = false,
  onUnavailable,
}: {
  place: DiscoveryCard;
  onPress: () => void;
  featured?: boolean;
  grouped?: boolean;
  discoveryLayout?: 'spotlight' | 'row';
  textOnly?: boolean;
  onUnavailable?: (url: string) => void;
}) {
  const { image, fail, unavailable } = useDiscoveryImage(place);
  useEffect(() => {
    if (unavailable && place.image?.url) onUnavailable?.(place.image.url);
  }, [unavailable, place.image?.url, onUnavailable]);
  const localAsset = place.source === 'editorial' ? image?.asset : undefined;
  const photo = !textOnly && image?.url && (localAsset || /^https?:\/\//i.test(image.url)) ? image : null;
  const wide = !!photo && (featured || discoveryLayout === 'spotlight');
  const street = place.address?.split(',')[0]?.trim();
  const address = street && street !== place.title ? street : place.city;
  const rating = place.providerRating ?? place.community?.ratingAverage;
  const category = place.category.replace(/[_-]+/g, ' ');
  const facts = [priceHint(place), distanceText(place.distanceMeters, place.country)].filter(Boolean);
  const open = () => {
    void triggerHaptic.light();
    onPress();
  };
  // Mixed feeds keep the credit next to each Google result. OSM is linked in the Discover list.
  const source = discoveryLayout && place.source === 'openstreetmap' ? undefined : place.source;
  return (
    <View style={[s.card, grouped && s.grouped]}>
      {wide && (
        <Pressable accessibilityRole="button" accessibilityLabel={'Open ' + place.title} onPress={open}>
          <Image
            source={localAsset ?? { uri: photo.url }}
            style={s.cover}
            resizeMode="cover"
            onError={() => fail(photo.url)}
          />
        </Pressable>
      )}
      <View style={[s.body, wide && s.wideBody]}>
        <Pressable
          accessibilityRole="button"
          onPress={open}
          style={({ pressed }) => [s.content, pressed && s.pressed]}
        >
          {photo && !wide && (
            <Image
              source={localAsset ?? { uri: photo.url }}
              style={s.thumb}
              resizeMode="cover"
              onError={() => fail(photo.url)}
            />
          )}
          <View style={s.copy}>
            {place.placement?.sponsored && <Text style={s.category}>Sponsored</Text>}
            <Text style={wide ? s.title : s.name} numberOfLines={3}>
              {place.title}
            </Text>
            <Text style={s.details}>
              {rating != null && rating > 0 && Number.isFinite(rating) && (
                <Text style={s.rating}>★ {rating.toFixed(1)} </Text>
              )}
              <Text style={s.category}>{category}</Text>
              {facts.length ? ' · ' + facts.join(' · ') : ''}
            </Text>
            {!!address && (
              <Text style={s.details} numberOfLines={2}>
                {address}
              </Text>
            )}
          </View>
        </Pressable>
        <View style={wide ? s.horizontal : undefined}>
          <LikePlace place={place} compact />
          <SavePlace place={place} compact />
        </View>
      </View>
      <PlaceCredit grouped={grouped} source={source} image={photo} style={s.credit} />
    </View>
  );
}
const s = StyleSheet.create({
  card: {
    borderRadius: 22,
    borderCurve: 'continuous',
    overflow: 'hidden',
    borderColor: Colors.border,
    borderWidth: 1,
    backgroundColor: Colors.cardSolid,
  },
  grouped: { borderRadius: 0, borderWidth: 0 },
  cover: { width: '100%', aspectRatio: 1.88, backgroundColor: Colors.surfaceSubtle },
  thumb: {
    width: '30%',
    maxWidth: 108,
    aspectRatio: 0.92,
    borderRadius: 14,
    backgroundColor: Colors.surfaceSubtle,
  },
  content: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  body: { flexDirection: 'row', alignItems: 'center', padding: 10, paddingRight: 5, gap: 5 },
  wideBody: { alignItems: 'flex-start', paddingLeft: 15, paddingRight: 9, paddingTop: 12 },
  copy: { flex: 1, gap: 4 },
  horizontal: { flexDirection: 'row' },
  title: { fontFamily: Fonts.display, fontSize: 22, letterSpacing: -0.4, color: Colors.ink },
  name: { fontFamily: Fonts.uiSemiBold, fontSize: 17, letterSpacing: -0.25, color: Colors.ink },
  details: { fontFamily: Fonts.ui, fontSize: 13, color: Colors.textSecondary },
  rating: { fontFamily: Fonts.uiSemiBold, color: Colors.ink },
  category: { fontFamily: Fonts.uiMedium, color: Colors.peach, textTransform: 'capitalize' },
  credit: { paddingHorizontal: 14, paddingBottom: 10 },
  pressed: { opacity: 0.75 },
});
