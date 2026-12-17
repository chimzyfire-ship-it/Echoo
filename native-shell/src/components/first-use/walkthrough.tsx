import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Modal, ScrollView, StyleSheet, Text, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Mask, Rect as SvgRect } from 'react-native-svg';
import { PrimaryButton } from '@/src/components/primary-button';
import { useAuth } from '@/src/providers/auth-provider';
import { supabase } from '@/src/services/supabase';
import { Colors, Fonts } from '@/src/theme/tokens';

const steps = [
  { key: 'home', title: 'Start with a place', body: 'Tap the photo for details, or use the arrow to see another recommendation.' },
  { key: 'discover', title: 'Find your kind of place.', body: 'Explore places and activities. Follow what catches your eye and make it part of your day.' },
  { key: 'maps', title: 'See the city together.', body: 'Move the map, search an area and tap a place for directions or to add it to your calendar.' },
  { key: 'link-up', title: 'Link Up', body: 'Find your existing chats here. New introductions are paused while identity verification is being prepared.' },
  { key: 'profile', title: 'Your taste can change.', body: 'Visit your profile to update your preferences. Echoo can keep up with what feels like you.' },
] as const;
type Target = typeof steps[number]['key'];
type Rect = { x: number; y: number; width: number; height: number };
const Targets = createContext<React.MutableRefObject<Partial<Record<Target, ViewInstance | null>>> | null>(null);
// Share in-flight requests across Strict Mode effects; consume only after a live
// instance receives the result. Remounts and token refreshes cannot replay it.
const claims = new Map<string, Promise<boolean>>();
function claim(id: string) {
  let result = claims.get(id);
  if (!result) {
    result = Promise.resolve(supabase.rpc('claim_first_use_walkthrough')).then(({ data, error }) => {
      if (error) { claims.delete(id); return false; }
      return data === true;
    });
    claims.set(id, result);
  }
  return result;
}
export function TourTarget({ name, children }: { name: Target; children: React.ReactNode }) {
  const targets = useContext(Targets);
  return <View collapsable={false} ref={(node) => { if (targets) targets.current[name] = node; }}>{children}</View>;
}
const TourInvite = createContext<null | { start: () => void; dismiss: () => void }>(null);

export function HomeTourInvite() {
  const invite = useContext(TourInvite);
  if (!invite) return null;
  return (
    <View style={styles.actions}>
      <PrimaryButton label="Take a quick tour" variant="quiet" fullWidth={false} onPress={invite.start} />
      <PrimaryButton label="Dismiss" variant="quiet" fullWidth={false} onPress={invite.dismiss} />
    </View>
  );
}

export function FirstUseWalkthrough({ children }: { children: React.ReactNode }) {
  const { user, profile } = useAuth();
  const targets = useRef<Partial<Record<Target, ViewInstance | null>>>({});
  const [owner, setOwner] = useState<string | null>(null);
  const [step, setStep] = useState(-1);
  const [rect, setRect] = useState<Rect | null>(null);
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const invited = !!user && owner === user.id;
  const visible = invited && step >= 0;
  const current = steps[step];
  const completed = Boolean(profile?.completedAt);

  useEffect(() => {
    let live = true;
    setOwner(null);
    if (user && completed) {
      void claim(user.id).then((show) => {
        if (!live || !show) return;
        claims.set(user.id, Promise.resolve(false));
        setStep(-1);
        setOwner(user.id);
      }).catch(() => { claims.delete(user.id); });
    }
    return () => { live = false; };
  }, [user?.id, completed]);

  useEffect(() => {
    setRect(null);
    if (!visible || !current) return;
    let live = true;
    const measure = () => targets.current[current.key]?.measureInWindow((x, y, w, h) => {
      if (live && w > 0 && h > 0) setRect({ x, y, width: w, height: h });
    });
    const timer = setTimeout(measure, 100);
    AccessibilityInfo.announceForAccessibility(`${step + 1} of ${steps.length}. ${current.title} ${current.body}`);
    return () => { live = false; clearTimeout(timer); };
  }, [visible, step, width, height, fontScale, current]);

  const dismiss = () => setOwner(null);
  const radius = rect ? Math.max(rect.width, rect.height) / 2 + 14 : 0;
  const cx = rect ? rect.x + rect.width / 2 : 0;
  const cy = rect ? rect.y + rect.height / 2 : 0;
  // The coach card scrolls independently on landscape and large text settings.
  const cardBottom = rect ? Math.max(insets.bottom + 16, height - (cy - radius) + 16) : insets.bottom + 24;
  return <Targets.Provider value={targets}>
    <TourInvite.Provider value={invited && !visible ? { start: () => setStep(0), dismiss } : null}>
      <View style={styles.root} accessibilityElementsHidden={visible} importantForAccessibility={visible ? 'no-hide-descendants' : 'auto'}>{children}</View>
    </TourInvite.Provider>
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={dismiss}>
      <View style={styles.root} accessibilityViewIsModal>
        {current && rect ? <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs><Mask id="spotlight"><SvgRect width={width} height={height} fill="white" /><Circle cx={cx} cy={cy} r={radius} fill="black" /></Mask></Defs>
          <SvgRect width={width} height={height} fill="rgba(0,0,0,0.78)" mask="url(#spotlight)" />
        </Svg> : <View style={[StyleSheet.absoluteFill, { backgroundColor: current ? 'rgba(0,0,0,0.78)' : Colors.background }]} />}
        {current && rect ? <View pointerEvents="none" style={[styles.ring, { left: cx - radius, top: cy - radius, width: radius * 2, height: radius * 2, borderRadius: radius }]} /> : null}
        {current && <View style={[styles.card, { bottom: cardBottom, maxHeight: Math.max(120, height - cardBottom - insets.top - 16) }]}>
          <ScrollView contentContainerStyle={styles.cardContent}>
            <Text style={styles.eyebrow}>YOUR ECHOO · {step + 1} / {steps.length}</Text>
            <Text accessibilityRole="header" style={styles.title}>{current.title}</Text>
            <Text style={styles.body}>{current.body}</Text>
            <PrimaryButton label={step === steps.length - 1 ? 'Make yourself at home' : 'Next'} onPress={() => { setRect(null); if (step === steps.length - 1) dismiss(); else setStep(step + 1); }} />
            <View style={styles.actions}>
              <PrimaryButton label="Back" variant="quiet" fullWidth={false} onPress={() => setStep(step - 1)} />
              <PrimaryButton label="Skip tour" variant="quiet" fullWidth={false} onPress={dismiss} />
            </View>
          </ScrollView>
        </View>}
      </View>
    </Modal>
  </Targets.Provider>;
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  eyebrow: { color: Colors.peach, fontFamily: Fonts.uiSemiBold, fontSize: 12, letterSpacing: 2 },
  body: { color: Colors.textSecondary, fontFamily: Fonts.ui, fontSize: 16, lineHeight: 25 },
  ring: { position: 'absolute', borderWidth: 2, borderColor: Colors.peach, backgroundColor: 'rgba(247,213,178,0.08)' },
  card: { position: 'absolute', alignSelf: 'center', width: '92%', maxWidth: 440, backgroundColor: Colors.cardSolid, borderRadius: 24, borderWidth: 1, borderColor: Colors.borderAccent },
  cardContent: { padding: 24, gap: 16 },
  title: { color: Colors.ink, fontFamily: Fonts.displayMedium, fontSize: 28, lineHeight: 35 },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
});
