import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { ChevronDown, ChevronUp, X } from 'lucide-react-native';
import { Colors, Fonts } from '../theme/tokens';

type Props = {
  expanded: boolean;
  fixed: boolean;
  setExpanded: (value: boolean) => void;
  title: string;
  dismiss?: () => void;
  map: ReactNode;
  preview: ReactNode;
  children: ReactNode;
};

// The map gets its own viewport above the resting sheet, including room for
// provider attribution. Dragging moves the sheet without resizing the camera.
export function ResultsSheet({ expanded, fixed, setExpanded, title, dismiss, map, preview, children }: Props) {
  const [height, setHeight] = useState(0);

  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  const travel = Math.max(1, height);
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

  function handle(open: boolean) {
    return (
      <View style={s.handle} {...pan.panHandlers}>
        <Pressable
          disabled={fixed}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={title + (fixed ? '' : open ? ', show map' : ', show list')}
          onPress={() => setExpanded(!open)}
          style={s.handleButton}
        >
          {!fixed && <View style={s.grip} />}
          <Text style={s.title} numberOfLines={1}>
            {title}
          </Text>
          {!fixed && <Text style={s.action}>{open ? 'Map' : 'List'}</Text>}
          {fixed ? null : open ? (
            <ChevronDown size={18} color={Colors.peach} />
          ) : (
            <ChevronUp size={18} color={Colors.peach} />
          )}
        </Pressable>
        {!open && dismiss && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close place preview"
            onPress={dismiss}
            style={s.close}
          >
            <X size={18} color={Colors.ink} />
          </Pressable>
        )}
      </View>
    );
  }

  // The resting footer is in normal flow. The full list slides over it.
  // No translated preview, measured spacer or camera-dependent sheet height.
  return (
    <View style={s.frame} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {!fixed && (
        <View
          style={{ flex: 1 }}
          accessibilityElementsHidden={expanded}
          importantForAccessibility={expanded ? 'no-hide-descendants' : 'auto'}
        >
          <View style={{ flex: 1 }}>{map}</View>
          <View style={s.footer}>
            {handle(false)}
            {preview && (
              <ScrollView
                bounces={false}
                nestedScrollEnabled
                style={{ maxHeight: Math.max(84, Math.min(height * 0.48, height - 246)) }}
              >
                {preview}
              </ScrollView>
            )}
          </View>
        </View>
      )}
      <Animated.View
        pointerEvents={expanded ? 'auto' : 'none'}
        accessibilityElementsHidden={!expanded}
        importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
        style={[
          s.sheet,
          {
            transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [travel, 0] }) }],
            opacity: height || fixed ? 1 : 0,
          },
        ]}
      >
        {handle(true)}
        {expanded && children}
      </Animated.View>
    </View>
  );
}
const s = StyleSheet.create({
  frame: { flex: 1, overflow: 'hidden' },
  sheet: { ...StyleSheet.absoluteFill, backgroundColor: Colors.cardSolid },
  footer: { backgroundColor: Colors.cardSolid },
  close: { width: 46, minHeight: 46, justifyContent: 'center', alignItems: 'center' },
  handle: { flexDirection: 'row', alignItems: 'center' },
  handleButton: {
    flex: 1,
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
  action: { color: Colors.peach, fontFamily: Fonts.uiSemiBold, fontSize: 13 },
  title: { flex: 1, color: Colors.textSecondary, fontFamily: Fonts.uiMedium, fontSize: 14 },
});
