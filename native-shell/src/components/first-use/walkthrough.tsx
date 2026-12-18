import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type ViewInstance,
  type ScrollViewInstance,
} from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { useCulture } from '@/src/providers/culture-provider';
import { useSurprise } from '@/src/providers/surprise-provider';
import { triggerHaptic } from '@/src/utils/haptics';
import { chapters, tourFor, type Target } from './steps';
import { checkpoint, endTour, resumeChapter } from './progress';
import { Spotlight } from './spotlight';

type Run = { owner: string; replay: boolean; index: number };
type Tour = {
  step?: ReturnType<typeof tourFor>[number];
  index: number;
  total: number;
  advance: () => void;
  replay: () => void;
  cancel: () => void;
  retry: () => void;
};
const TourContext = createContext<Tour | null>(null);
export function useWalkthrough() {
  return useContext(TourContext);
}

export function FirstUseWalkthrough({
  member,
  start,
  children,
}: {
  member?: string;
  start: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { active, hydrated } = useCulture();
  const steps = tourFor(!!active);
  const [run, setRun] = useState<Run>();
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState<string>();
  const index = member && run?.owner === member ? run.index : -1;
  const step = steps[index];

  function openChapter(chapter: number, replay: boolean) {
    if (!member || !chapters[chapter]) return;
    Keyboard.dismiss();
    const tab = chapters[chapter].tab;
    router.navigate(tab === '/' ? '/(tabs)' : `/(tabs)${tab}`);
    setRun({ owner: member, replay, index: steps.findIndex((s) => s.chapter === chapter) });
  }

  useEffect(() => {
    if (!member) {
      setChecked(undefined);
      setRun(undefined);
      return;
    }
    if (!start || !hydrated || checked === member) return;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    void resumeChapter(member)
      .then((chapter) => {
        if (!live) return;
        setChecked(member);
        if (chapter >= 0) openChapter(chapter, false);
      })
      .catch(() => {
        // An unavailable account service should never lock a member out.
        if (live) retry = setTimeout(() => setAttempt((n) => n + 1), 30000);
      });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setAttempt((n) => n + 1);
    });
    return () => {
      live = false;
      clearTimeout(retry);
      subscription.remove();
    };
  }, [member, start, checked, hydrated, attempt]);

  function end(result: 'cancelled' | 'finished') {
    if (member && run?.owner === member && !run.replay) void endTour(member, result).catch(() => {});
    setRun(undefined);
  }

  function advance() {
    if (!run || !step) return;
    const next = steps[index + 1];
    if (!next) {
      void triggerHaptic.success();
      end('finished');
      return;
    }
    if (!run.replay && step.chapter !== next.chapter) checkpoint(run.owner, next.chapter);
    setRun({ ...run, index: index + 1 });
  }

  return (
    <TourContext.Provider
      value={{
        step,
        index,
        total: steps.length,
        advance,
        cancel: () => end('cancelled'),
        replay: () => {
          setChecked(member);
          openChapter(0, true);
        },
        retry: () => {
          if (step && run) openChapter(step.chapter, run.replay);
        },
      }}
    >
      {children}
    </TourContext.Provider>
  );
}

type Scroller = Pick<ScrollViewInstance, 'getInnerViewRef' | 'scrollTo'>;
export const TourScroll = createContext<(() => Scroller | null | undefined) | null>(null);
export function TourScrollView(props: React.ComponentProps<typeof ScrollView>) {
  const ref = useRef<ScrollViewInstance>(null);
  const touring = !!useWalkthrough()?.step;
  return (
    <TourScroll.Provider value={() => ref.current}>
      <ScrollView {...props} removeClippedSubviews={touring ? false : props.removeClippedSubviews} ref={ref} />
    </TourScroll.Provider>
  );
}

export type Anchor = {
  node: ViewInstance;
  scroll: React.ContextType<typeof TourScroll>;
  press: (event: GestureResponderEvent) => void;
  tab?: boolean;
};
const Anchors = createContext<React.RefObject<Map<Target, Anchor>> | null>(null);

function useAnchor(name: Target | undefined, press?: Anchor['press'] | null, tab = false) {
  const registry = useContext(Anchors);
  const scroll = useContext(TourScroll);
  const ref = useRef<ViewInstance>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!registry || !name || !node || !press) return;
    const anchor = { node, press, scroll, tab };
    registry.current.set(name, anchor);
    return () => {
      if (registry.current.get(name) === anchor) registry.current.delete(name);
    };
  }, [registry, name, press, scroll, tab]);
  return ref;
}

// The spotlight invokes the exact same handler as the underlying button.
export function TourPressable({ tour, ...props }: React.ComponentProps<typeof Pressable> & { tour?: Target }) {
  const ref = useAnchor(tour, props.disabled ? null : props.onPress);
  return <Pressable {...props} ref={ref} collapsable={false} />;
}

export function TourTarget({
  name,
  children,
}: {
  name: 'home' | 'discover' | 'maps' | 'link-up' | 'profile';
  children: React.ReactNode;
}) {
  const router = useRouter();
  const ref = useAnchor(
    name,
    () => {
      void triggerHaptic.selection();
      if (name === 'discover' || name === 'maps') {
        router.navigate({
          pathname: name === 'discover' ? '/(tabs)/discover' : '/(tabs)/maps',
          params: { intent: 'discover', request: String(Date.now()) },
        });
      } else
        router.navigate(
          name === 'home' ? '/(tabs)' : name === 'profile' ? '/(tabs)/profile' : '/(tabs)/link-up',
        );
    },
    true,
  );
  return (
    <View collapsable={false} ref={ref}>
      {children}
    </View>
  );
}

// Each native screen and sheet needs its own coordinate space.
export function TourLayer({ name, children }: { name: string; children: React.ReactNode }) {
  const focused = useIsFocused();
  const tour = useWalkthrough();
  const anchors = useRef(new Map<Target, Anchor>());
  const { phase } = useSurprise();
  const step = focused ? tour?.step : undefined;
  const sheet = name.endsWith('-sheet');
  const showing = step && (sheet ? name === step.screen : !step.screen.endsWith('-sheet'));
  const waiting = step?.target === 'place-close' && name === '(tabs)';
  useEffect(() => {
    if (!showing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [showing, step?.target]);

  useEffect(() => {
    // Surprise can be cancelled or have no matching local venue.
    if (!waiting || phase !== 'idle') return;
    const timer = setTimeout(() => tour?.advance(), 1000);
    return () => clearTimeout(timer);
  }, [waiting, phase]);

  return (
    <Anchors.Provider value={anchors}>
      <View style={styles.root}>
        <View
          style={styles.root}
          pointerEvents={step ? 'none' : 'auto'}
          accessibilityElementsHidden={!!step}
          importantForAccessibility={step ? 'no-hide-descendants' : 'auto'}
        >
          {children}
        </View>
        {showing && tour && step && phase === 'idle' && (
          <Spotlight
            key={step.target}
            step={step}
            number={tour.index + 1}
            total={tour.total}
            anchors={anchors}
            ready={step.screen === name}
            advance={tour.advance}
            cancel={tour.cancel}
            retry={tour.retry}
          />
        )}
      </View>
    </Anchors.Provider>
  );
}
const styles = StyleSheet.create({ root: { flex: 1 } });
