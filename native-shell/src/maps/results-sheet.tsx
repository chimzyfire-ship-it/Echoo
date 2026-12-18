import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { Colors, Fonts } from '../theme/tokens';

type Props = {
  expanded: boolean;
  fixed: boolean;
  setExpanded: (value: boolean) => void;
  title: string;
  map: ReactNode;
  preview: ReactNode;
  children: ReactNode;
};

// The map gets its own viewport above the resting sheet, including room for
// provider attribution. Dragging moves the sheet without resizing the camera.
export function ResultsSheet({ expanded, fixed, setExpanded, title, map, preview, children }: Props) {
  const [height, setHeight] = useState(0);
  const [peek, setPeek] = useState(0);
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  const travel = Math.max(1, height - Math.min(peek, height * 0.56));
  const pan = useMemo(() => {
    const settle = (open: boolean) => {
      setExpanded(open);
      Animated.timing(progress, {
        toValue: open ? 1 : 0,
        duration: reduced ? 0 : 190,
        useNativeDriver: true,
      }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) =>
        !fixed && Math.abs(gesture.dy) > 5 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderGrant: () => progress.stopAnimation(),
      onPanResponderMove: (_, gesture) =>
        progress.setValue(Math.max(0, Math.min(1, (expanded ? 1 : 0) - gesture.dy / travel))),
      onPanResponderRelease: (_, { dy, vy }) =>
        settle(Math.abs(vy) > 0.5 ? vy < 0 : expanded ? dy < 55 : dy < -55),
      onPanResponderTerminate: () => settle(expanded),
    });
  }, [expanded, fixed, progress, reduced, setExpanded, travel]);

  useEffect(() => {
    Animated.timing(progress, {
      toValue: expanded ? 1 : 0,
      duration: reduced || fixed ? 0 : 190,
      useNativeDriver: true,
    }).start();
  }, [expanded, fixed, progress, reduced]);

  return (
    <View style={s.frame} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <View
        style={{ flex: 1, marginBottom: Math.min(peek, height * 0.56) }}
        accessibilityElementsHidden={expanded}
        importantForAccessibility={expanded ? 'no-hide-descendants' : 'auto'}
      >
        {map}
      </View>
      <Animated.View
        style={[
          s.sheet,
          {
            transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [travel, 0] }) }],
          },
        ]}
      >
        <View
          onLayout={(e) => {
            if (!expanded) setPeek(e.nativeEvent.layout.height);
          }}
        >
          <View {...pan.panHandlers}>
            <Pressable
              disabled={fixed}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={title + (fixed ? '' : expanded ? ', show map' : ', show list')}
              onPress={() => setExpanded(!expanded)}
              style={s.handle}
            >
              {!fixed ? <View style={s.grip} /> : null}
              <Text style={s.title} numberOfLines={1}>
                {title}
              </Text>
              {fixed ? null : expanded ? (
                <ChevronDown size={18} color={Colors.peach} />
              ) : (
                <ChevronUp size={18} color={Colors.peach} />
              )}
            </Pressable>
          </View>
          {!expanded && preview ? (
            <ScrollView
              bounces={false}
              nestedScrollEnabled
              style={{ maxHeight: Math.max(75, height * 0.56 - 46) }}
            >
              {preview}
            </ScrollView>
          ) : null}
        </View>
        {expanded ? children : null}
      </Animated.View>
    </View>
  );
}
const s = StyleSheet.create({
  frame: { flex: 1, overflow: 'hidden' },
  sheet: { ...StyleSheet.absoluteFill, backgroundColor: Colors.surface },
  handle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 17,
    paddingTop: 6,
    minHeight: 46,
  },
  grip: {
    position: 'absolute',
    top: 5,
    alignSelf: 'center',
    left: '45%',
    width: '10%',
    height: 4,
    borderRadius: 6,
    backgroundColor: Colors.glassPillBorder,
  },
  title: { flex: 1, color: Colors.textSecondary, fontFamily: Fonts.uiMedium, fontSize: 14 },
});
