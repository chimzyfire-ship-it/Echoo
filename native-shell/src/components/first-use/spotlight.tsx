import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, Mask, Rect as Box } from 'react-native-svg';
import { Sparkles } from 'lucide-react-native';
import { Colors as C, Fonts as F } from '@/src/theme/tokens';
import { placement, type Rect, type Target, type tourSteps } from './steps';
import type { Anchor } from './walkthrough';

type Props = {
  step: (typeof tourSteps)[number];
  number: number;
  total: number;
  anchors: React.RefObject<Map<Target, Anchor>>;
  ready: boolean;
  advance: () => void;
  cancel: () => void;
  retry: () => void;
};

export function Spotlight({ step, number, total, anchors, ready, advance, cancel, retry }: Props) {
  const host = useRef<ViewInstance>(null);
  const inset = useSafeAreaInsets();
  const [{ width, height }, size] = useState({ width: 0, height: 0 });
  const [rect, setRect] = useState<Rect>();
  const [slow, setSlow] = useState(false);
  const locked = useRef(false);
  const reduce = useReducedMotion();
  const fade = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const label = `${number} of ${total}. ${step.title}. ${step.body}`;

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !width || !height) return;
    let live = true;
    let located = false;
    // Recheck after transitions, text scaling, image loads and live list changes.
    function measure() {
      const anchor = anchors.current.get(step.target);
      if (!anchor) {
        setRect(undefined);
        return;
      }
      const { node, scroll, tab } = anchor;
      host.current?.measureInWindow((left, top) => {
        if (!live) return;
        node.measureInWindow((sx, sy, w, h) => {
          if (!live) return;
          const x = sx - left,
            y = sy - top;
          const scroller = scroll?.();
          const inner = scroller?.getInnerViewRef();
          if (scroller && inner && (!w || !h || y < inset.top + 8 || y + h > height - inset.bottom - 66)) {
            node.measureLayout(inner, (_, offset) => {
              if (live) scroller.scrollTo({ y: Math.max(0, offset - height * 0.26), animated: false });
            });
          }
          if (!w || !h || y < 0 || y + h > height || x + w < 0 || x > width) {
            setRect(undefined);
            return;
          }
          const next = tab
            ? { x: x + w / 2 - 29, y: y - 4, width: 58, height: 46 }
            : { x, y, width: w, height: h };
          setRect((old) =>
            old &&
            old.x === next.x &&
            old.y === next.y &&
            old.width === next.width &&
            old.height === next.height
              ? old
              : next,
          );
          if (!located) {
            located = true;
            AccessibilityInfo.announceForAccessibility(label);
            Animated.timing(fade, { toValue: 1, duration: reduce ? 0 : 200, useNativeDriver: true }).start();
          }
        });
      });
    }
    const start = setTimeout(measure, 140);
    const watch = setInterval(measure, 320);
    return () => {
      live = false;
      clearTimeout(start);
      clearInterval(watch);
    };
  }, [anchors, step.target, width, height, ready, inset.top, inset.bottom, reduce, label, fade]);

  const layout = rect && placement(rect, width, height, inset.top, inset.bottom);
  const hole = layout?.hole;
  return (
    <View
      ref={host}
      collapsable={false}
      style={StyleSheet.absoluteFill}
      accessibilityViewIsModal
      onLayout={({ nativeEvent }) => size(nativeEvent.layout)}
    >
      {hole && layout ? (
        <>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: fade }]}>
            <Svg width={width} height={height}>
              <Defs>
                <Mask id="cutout" x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse">
                  <Box width={width} height={height} fill="white" />
                  <Box
                    x={hole.left}
                    y={hole.top}
                    width={hole.width}
                    height={hole.height}
                    rx={hole.borderRadius}
                    fill="black"
                  />
                </Mask>
              </Defs>
              <Box width={width} height={height} fill="#080605" opacity={0.78} mask="url(#cutout)" />
            </Svg>
          </Animated.View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => [s.ring, hole, pressed && { backgroundColor: '#F7D5B244' }]}
            onPress={(event) => {
              const anchor = anchors.current.get(step.target);
              if (!anchor || locked.current || !ready) return;
              locked.current = true;
              anchor.press(event);
              advance();
            }}
          />
          <Animated.View style={[s.card, layout.card, { opacity: fade }]}>
            <ScrollView contentContainerStyle={s.copy} bounces={false}>
              <View style={s.row}>
                <Sparkles color={C.peach} size={15} />
                <Text style={s.section}>{step.section.toUpperCase()}</Text>
                <Text style={s.count}>
                  {number} / {total}
                </Text>
              </View>
              <View style={s.track}>
                <View style={[s.bar, { width: `${(100 * number) / total}%` }]} />
              </View>
              <Text style={s.title} accessibilityRole="header">
                {step.title}
              </Text>
              <Text style={s.body}>{step.body}</Text>
              <Pressable accessibilityRole="button" onPress={cancel} style={s.cancel}>
                <Text style={s.quiet}>Cancel tour</Text>
              </Pressable>
            </ScrollView>
          </Animated.View>
        </>
      ) : (
        <View style={s.wait}>
          {slow && (
            <View style={[s.card, s.copy]}>
              <Text style={s.body}>This control isn’t in view. Reopen this section to try again.</Text>
              <Pressable accessibilityRole="button" onPress={retry} style={s.cancel}>
                <Text style={s.section}>Reopen section</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={cancel} style={s.cancel}>
                <Text style={s.quiet}>Cancel tour</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  wait: { flex: 1, justifyContent: 'center', backgroundColor: '#09070544' },
  ring: { position: 'absolute', borderColor: '#FFD5A8', borderWidth: 2.5, boxShadow: '0 0 0 5px #F7D5B22E' },
  card: {
    position: 'absolute',
    alignSelf: 'center',
    width: '90%',
    maxWidth: 385,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.peachBorder,
    backgroundColor: C.cardSolid,
    boxShadow: '0 10px 32px #00000033',
    overflow: 'hidden',
  },
  copy: { paddingTop: 18, paddingHorizontal: 20, paddingBottom: 3 },
  row: { flexDirection: 'row', gap: 7, alignItems: 'center' },
  section: { fontFamily: F.uiSemiBold, fontSize: 12, letterSpacing: 1.15, color: C.peach, flexShrink: 1 },
  count: {
    color: C.textSecondary,
    fontFamily: F.uiMedium,
    fontSize: 12,
    marginLeft: 'auto',
    fontVariant: ['tabular-nums'],
  },
  track: { marginTop: 10, height: 3, borderRadius: 2, backgroundColor: C.peachSubtle },
  bar: { height: 3, borderRadius: 2, backgroundColor: C.peach },
  title: { color: C.ink, fontFamily: F.displayMedium, fontSize: 23, lineHeight: 29, marginTop: 12 },
  body: { color: C.textSecondary, fontFamily: F.ui, fontSize: 16, lineHeight: 22, marginTop: 5 },
  cancel: { minHeight: 44, alignSelf: 'flex-end', justifyContent: 'center' },
  quiet: { color: C.textSecondary, fontSize: 13, fontFamily: F.uiMedium },
});
