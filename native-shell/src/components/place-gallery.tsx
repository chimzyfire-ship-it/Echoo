import { useState } from 'react';
import {
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Expand, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DiscoveryCard, PlaceDetail } from '../models';
import { clean, safeLink } from '../services/place-presentation';
import { DarkColors as C, Colors, Fonts as F } from '../theme/tokens';
import { PlaceCredit } from './place-credit';
import { useDiscoveryImage } from './use-discovery-image';

export function PlaceGallery({ card, detail }: { card: DiscoveryCard; detail?: PlaceDetail }) {
  const { image, fail } = useDiscoveryImage(card);
  const { width, height } = useWindowDimensions();
  const [actualWidth, measure] = useState(width);
  const [selected, select] = useState(0);
  const [full, expand] = useState(false);
  const [broken, mark] = useState<string[]>([]);
  const inset = useSafeAreaInsets();
  const approved = (detail?.photos ?? []).map((photo) => ({
    url: safeLink(photo.image_url),
    alt: clean(photo.alt_text) || card.title,
    photo: null,
    credit: clean(photo.attribution) || clean(photo.source_name),
    link: safeLink(photo.attribution_url) || safeLink(photo.source_url),
  }));
  const supplied = [...(image ? [image] : []), ...(card.gallery ?? [])].map((photo) => ({
    url: card.source === 'editorial' && photo.asset ? photo.url : safeLink(photo.url),
    alt: photo.alt || card.title,
    photo,
    credit: '',
    link: '',
  }));
  const photos = [...approved, ...supplied].filter(
    (p, i, all) => p.url && !broken.includes(p.url) && all.findIndex((x) => x.url === p.url) === i,
  );
  const dataSource =
    card.source === 'google_places' || card.providerRating != null ? 'google_places' : undefined;
  if (!photos.length) return <PlaceCredit source={dataSource} />;
  const index = Math.min(selected, photos.length - 1);
  const active = photos[index];
  const credit = (fullscreen: boolean) => (
    <>
      <PlaceCredit
        source={fullscreen ? undefined : dataSource}
        image={active.photo}
        dark={fullscreen || undefined}
        style={{ paddingHorizontal: 8, paddingTop: 8 }}
      />
      {!!active.credit && !(dataSource && !fullscreen && active.credit === 'Google Maps') && (
        <Text
          style={[s.credit, !fullscreen && { color: Colors.textSecondary }]}
          accessibilityRole={active.link ? 'link' : undefined}
          onPress={active.link ? () => void Linking.openURL(active.link).catch(() => {}) : undefined}
        >
          {active.credit}
        </Text>
      )}
    </>
  );
  const gallery = (fullscreen: boolean) => {
    const w = fullscreen ? width : actualWidth;
    const h = fullscreen
      ? Math.max(140, height - inset.top - inset.bottom - 140)
      : Math.min(385, Math.max(212, w * 0.72));
    return (
      <View style={{ height: h, width: w }}>
        <FlatList
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialNumToRender={1}
          windowSize={3}
          initialScrollIndex={index}
          data={photos}
          keyExtractor={(p) => p.url}
          key={w + '-' + photos.length + (fullscreen ? 'full' : full ? 'hidden' : 'small')}
          getItemLayout={(_, i) => ({ length: w, offset: w * i, index: i })}
          onMomentumScrollEnd={(e) => select(Math.max(0, Math.round(e.nativeEvent.contentOffset.x / w)))}
          renderItem={({ item, index: i }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.alt + ', photo ' + (i + 1) + ' of ' + photos.length}
              onPress={() => {
                select(i);
                expand(!fullscreen);
              }}
            >
              <Image
                source={card.source === 'editorial' && item.photo?.asset ? item.photo.asset : { uri: item.url }}
                style={{ width: w, height: h }}
                resizeMode={fullscreen ? 'contain' : 'cover'}
                onError={() => {
                  if (item.url === image?.url) fail(image.url);
                  mark((old) => [...old, item.url]);
                }}
              />
            </Pressable>
          )}
        />
        <View pointerEvents="none" style={s.badge}>
          {photos.length > 1 ? (
            <Text style={s.counter}>
              {index + 1} / {photos.length}
            </Text>
          ) : null}
          {!fullscreen ? <Expand color={C.ink} size={15} /> : null}
        </View>
      </View>
    );
  };
  return (
    <View onLayout={(e) => measure(e.nativeEvent.layout.width)}>
      <View style={{ overflow: 'hidden', borderRadius: 22 }}>{gallery(false)}</View>
      {credit(false)}
      <Modal visible={full} animationType="fade" onRequestClose={() => expand(false)}>
        <View
          style={{ flex: 1, backgroundColor: '#090908', paddingTop: inset.top, paddingBottom: inset.bottom }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close gallery"
            style={s.close}
            onPress={() => expand(false)}
          >
            <X color={C.ink} />
          </Pressable>
          {full ? gallery(true) : null}
          {credit(true)}
        </View>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  badge: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#100E0CD6',
  },
  counter: { fontFamily: F.uiMedium, fontSize: 13, color: C.ink },
  credit: { fontFamily: F.ui, fontSize: 12, color: C.textSecondary, paddingHorizontal: 8, paddingTop: 8 },
  close: { alignSelf: 'flex-end', padding: 15 },
});
