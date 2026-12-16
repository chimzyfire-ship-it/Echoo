import { useRef, useState } from 'react';
import { ArrowRight, ArrowLeft } from 'lucide-react-native';
import { AccessibilityInfo, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { DiscoveryCard } from '../models';
import { Colors as C } from '../theme/tokens';
import { triggerHaptic } from '../utils/haptics';

export function PlaceShelf({
  title,
  places,
  renderPlace,
}: {
  title: string;
  places: DiscoveryCard[];
  renderPlace: (place: DiscoveryCard) => React.ReactNode;
}) {
  const { width, fontScale } = useWindowDimensions();
  const list = useRef<FlatList<DiscoveryCard[]>>(null);
  const [index, setIndex] = useState(0);
  const pages = Array.from({ length: Math.ceil(places.length / 3) }, (_, i) => places.slice(i * 3, i * 3 + 3));
  if (!pages.length) return null;
  const page = Math.min(index, pages.length - 1);
  const last = page === pages.length - 1;
  const Arrow = last ? ArrowLeft : ArrowRight;
  const stride = pages.length === 1 ? width - 30 : Math.min(460, width - (fontScale > 1.25 ? 36 : 58));
  async function advance() {
    const target = last ? 0 : page + 1;
    void triggerHaptic.selection();
    const reduced = await AccessibilityInfo.isReduceMotionEnabled().catch(() => true);
    list.current?.scrollToOffset({ offset: target * stride, animated: !reduced });
    setIndex(target);
  }
  return (
    <View style={s.section}>
      <View style={s.heading}>
        <Text accessibilityRole="header" style={s.title}>
          {title}
        </Text>
        {pages.length > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={(last ? 'Back to first' : 'More') + ' · ' + title}
            accessibilityValue={{ text: 'Page ' + (page + 1) + ' of ' + pages.length }}
            onPress={advance}
            style={s.arrow}
          >
            {pages.map((_, i) => (
              <View key={i} style={[s.dot, i === page && s.active]} />
            ))}
            <View style={s.circle}>
              <Arrow color={C.ink} size={18} />
            </View>
          </Pressable>
        ) : null}
      </View>
      <FlatList
        ref={list}
        key={stride}
        horizontal
        data={pages}
        keyExtractor={(items) => items[0].id}
        initialScrollIndex={page}
        getItemLayout={(_, i) => ({ length: stride, offset: stride * i, index: i })}
        showsHorizontalScrollIndicator={false}
        initialNumToRender={2}
        windowSize={3}
        snapToInterval={stride}
        decelerationRate="fast"
        disableIntervalMomentum
        style={{ marginHorizontal: -20 }}
        contentContainerStyle={{ paddingLeft: 20, paddingRight: Math.max(10, width - 20 - stride) }}
        onMomentumScrollEnd={(e) => setIndex(Math.max(0, Math.round(e.nativeEvent.contentOffset.x / stride)))}
        renderItem={({ item }) => (
          <View style={{ width: stride, paddingRight: 10, gap: 7 }}>
            {item.map((place) => (
              <View key={place.id}>{renderPlace(place)}</View>
            ))}
          </View>
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  section: { gap: 4, marginBottom: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 },
  title: { flex: 1, color: C.ink, fontWeight: '700', fontSize: 20, letterSpacing: -0.6 },
  arrow: { flexDirection: 'row', gap: 4, minHeight: 44, alignItems: 'center' },
  circle: {
    marginLeft: 6,
    backgroundColor: C.glassPill,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 4, height: 4, borderRadius: 3, backgroundColor: C.glassPillBorder },
  active: { width: 11, backgroundColor: C.peach },
});
