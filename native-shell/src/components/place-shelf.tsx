import { PlaceCredit } from './place-credit';
import { useRef, useState } from 'react';
import { ArrowRight, ArrowLeft } from 'lucide-react-native';
import {
  AccessibilityInfo,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import type { DiscoveryCard } from '../models';
import { Colors as C, Fonts } from '../theme/tokens';
import { triggerHaptic } from '../utils/haptics';

export function PlaceShelf({
  title,
  places,
  renderPlace,
  highlightFirst = false,
}: {
  title: string;
  places: DiscoveryCard[];
  renderPlace: (place: DiscoveryCard, spotlight: boolean, grouped: boolean) => React.ReactNode;
  highlightFirst?: boolean;
}) {
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<DiscoveryCard[]>>(null);
  const [index, setIndex] = useState(0);
  const pages = Array.from({ length: Math.ceil(places.length / 3) }, (_, i) => places.slice(i * 3, i * 3 + 3));
  if (!pages.length) return null;
  const page = Math.min(index, pages.length - 1);
  const last = page === pages.length - 1;
  const Arrow = last ? ArrowLeft : ArrowRight;
  const stride = Math.min(480, width - 20);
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
        style={{ marginRight: -20 }}
        contentContainerStyle={{ paddingRight: width - 20 - stride }}
        onMomentumScrollEnd={(e) => setIndex(Math.max(0, Math.round(e.nativeEvent.contentOffset.x / stride)))}
        renderItem={({ item }) => {
          // A single source line belongs to one visible page, never a mixed-provider group.
          const grouped = item.length > 1 && !highlightFirst && item.every((p) => p.source === 'google_places');
          return (
            <View style={{ width: stride, paddingRight: 20 }}>
              <View style={grouped ? s.group : { gap: 10 }}>
                {item.map((place, i) => (
                  <View key={place.id} style={grouped && i > 0 ? s.divider : undefined}>
                    {renderPlace(place, highlightFirst && i === 0, grouped)}
                  </View>
                ))}
                {grouped && <PlaceCredit source="google_places" style={s.source} />}
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  group: {
    borderRadius: 22,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: C.cardSolid,
    borderColor: C.border,
    borderWidth: 1,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.borderLight },
  source: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderLight,
  },
  section: { gap: 6, marginBottom: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 },
  title: { flex: 1, color: C.ink, fontFamily: Fonts.display, fontSize: 23, letterSpacing: -0.65 },
  arrow: { flexDirection: 'row', gap: 4, minHeight: 44, alignItems: 'center' },
  circle: {
    marginLeft: 6,
    backgroundColor: C.glassPill,
    borderWidth: 1,
    borderColor: C.border,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 4, height: 4, borderRadius: 3, backgroundColor: C.borderLight },
  active: { width: 11, backgroundColor: C.peach },
});
