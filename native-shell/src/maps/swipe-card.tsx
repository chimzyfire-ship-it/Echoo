import { useMemo, type ComponentProps } from 'react';
import { PanResponder, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { PlaceRow } from './place-row';
import type { MapItem } from './model';

type Props = ComponentProps<typeof PlaceRow> & { items: MapItem[]; select: (i: MapItem) => void };
export function SwipeCard({ items, select, ...props }: Props) {
  const handlers = useMemo(() => {
    const index = items.findIndex((i) => i.id === props.item.id);
    const move = (step: number) => select(items[(index + step + items.length) % items.length]);
    if (index < 0 || items.length < 2) return {};
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 42) move(g.dx < 0 ? 1 : -1);
      },
    }).panHandlers;
  }, [props.item.id, items, select]);
  return (
    <View {...handlers}>
      <Animated.View key={props.item.id} entering={FadeIn.duration(165).reduceMotion(ReduceMotion.System)}>
        <PlaceRow {...props} preview />
      </Animated.View>
    </View>
  );
}
