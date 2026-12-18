import { TourPressable } from '@/src/components/first-use/walkthrough';
import { useRouter } from 'expo-router';
import { Check, ChevronRight, Navigation, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { directions, useOutings } from '../src/components/outing-actions';
import { eligible, welcome, type Run, type Recap, type Action } from '../src/services/outing-run';
import { Colors as C, Fonts as F } from '../src/theme/tokens';

const clock = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const date = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
function summary(run: Run | Recap) {
  const count = run.visits.filter((v) => v.status !== 'skipped').length;
  const points = run.visits.reduce((n, v) => n + (v.receipt?.awardedPoints ?? 0), 0);
  return count + ' of ' + run.stops.length + ' visited   ·   ' + points + ' points';
}
function Timeline({ run }: { run: Run | Recap }) {
  return (
    <View style={s.panel}>
      <Text style={s.kicker}>
        {date(run.started)} · {clock(run.started)}
        {'ended' in run ? ' – ' + clock(run.ended) : ''}
      </Text>
      <Text style={s.name}>{run.title}</Text>
      <Text style={s.body}>{summary(run)}</Text>
      {run.budget && <Text style={s.body}>{run.budget}</Text>}
      {run.stops.map((stop, i) => {
        const v = run.visits[i];
        const label = !v
          ? 'ended' in run
            ? 'Not visited'
            : 'Planned'
          : v.status === 'skipped'
            ? 'Skipped'
            : v.status === 'manual'
              ? 'Logged manually'
              : v.receipt?.awardedPoints
                ? 'Verified · +10 points'
                : 'Verified · Already credited today';
        return (
          <View key={i} style={s.row}>
            <View style={s.circle}>
              {v?.status === 'verified' ? <Check color={C.peach} size={18} /> : <Text style={s.link}>{i + 1}</Text>}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.stop}>{stop.name}</Text>
              <Text style={s.body}>
                {label}
                {v ? ' · ' + clock(v.at) : ''}
              </Text>
              {stop.price ? <Text style={s.body}>{stop.price}</Text> : null}
            </View>
            {'ended' in run ? null : (
              <Pressable
                style={s.icon}
                accessibilityRole="link"
                accessibilityLabel={'Directions to ' + stop.name}
                onPress={() => directions(run.stops[i])}
              >
                <Navigation size={20} color={C.peach} />
              </Pressable>
            )}
          </View>
        );
      })}
    </View>
  );
}
export default function Outing() {
  const router = useRouter(),
    insets = useSafeAreaInsets();
  const { data, step, isError, refetch, owner } = useOutings();
  const [opened, select] = useState('');
  const [busy, pending] = useState(false);
  const [error, fail] = useState('');
  const [message, say] = useState('');
  const locked = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const run = data?.active;
  const index = run?.visits.length ?? 0;
  const stop = run?.stops[index];
  const recap = data?.history.find((h) => h.id === opened);
  const history = data?.history ?? [];
  async function act(action: Action) {
    if (!run || !stop || locked.current) return;
    locked.current = true;
    pending(true);
    fail('');
    say('');
    try {
      const next = await step(run.id, index, action);
      if (!next.active) select(run.id);
      if (action === 'manual' || action === 'verify') {
        const visit = (next.active ?? next.history[0]).visits[index];
        say(
          welcome(stop) +
            ' ' +
            (visit.receipt
              ? visit.receipt.awardedPoints
                ? '+10 points in ' + visit.receipt.city + '.'
                : 'Already credited today.'
              : 'Logged without points.'),
        );
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not save. Please retry.');
    } finally {
      locked.current = false;
      pending(false);
      scroll.current?.scrollTo({ y: 0, animated: true });
    }
  }
  function close() {
    if (recap) {
      select('');
      say('');
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }
  return (
    <ScrollView
      key={owner}
      ref={scroll}
      style={{ backgroundColor: C.background }}
      contentContainerStyle={{
        paddingHorizontal: 20,
        paddingTop: Math.max(16, insets.top),
        paddingBottom: insets.bottom + 32,
        gap: 16,
      }}
    >
      <View style={s.heading}>
        <Text style={s.title}>{recap ? 'Outing recap' : run ? 'On your way' : 'My outings'}</Text>
        <TourPressable tour="outings-close" accessibilityRole="button" accessibilityLabel="Close" style={s.icon} onPress={close}>
          <X size={23} color={C.ink} />
        </TourPressable>
      </View>
      {isError && (
        <Pressable accessibilityRole="button" onPress={() => void refetch()} style={s.secondary}>
          <Text style={s.link}>Couldn’t load outings · Retry</Text>
        </Pressable>
      )}
      {!data && !isError && <Text style={s.body}>Opening outings…</Text>}
      {message && (
        <Text accessibilityLiveRegion="polite" style={s.message}>
          {message}
        </Text>
      )}
      {error && (
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {error}
        </Text>
      )}
      {recap ? (
        <>
          <Timeline run={recap} />
          <Pressable accessibilityRole="button" style={s.primary} onPress={close}>
            <Text style={s.dark}>Done</Text>
          </Pressable>
        </>
      ) : (
        <>
          {run && stop && (
            <>
              <View style={s.panel}>
                <Text style={s.kicker}>
                  STOP {index + 1} OF {run.stops.length}
                </Text>
                <Text style={s.name}>{stop.name}</Text>
                {!!stop.address && <Text style={s.body}>{stop.address}</Text>}
                <Pressable style={s.secondary} accessibilityRole="link" onPress={() => directions(stop)}>
                  <Navigation size={17} color={C.peach} />
                  <Text style={s.link}>Go there</Text>
                </Pressable>
                {eligible(stop.placeId) ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      style={s.primary}
                      onPress={() => act('verify')}
                      disabled={busy}
                    >
                      <Text style={s.dark}>{busy ? 'Checking…' : 'I’m here'}</Text>
                    </Pressable>
                    <Text style={s.hint}>
                      Checks your location once within 150 m. Up to 10 points per place each local day.
                    </Text>
                  </>
                ) : (
                  <Text style={s.body}>No verified listing for this stop.</Text>
                )}
                <Pressable accessibilityRole="button" style={s.tap} disabled={busy} onPress={() => act('manual')}>
                  <Text style={s.link}>Log visit without points</Text>
                </Pressable>
              </View>
              <View style={s.heading}>
                <Pressable style={s.tap} disabled={busy} accessibilityRole="button" onPress={() => act('skip')}>
                  <Text style={s.link}>Skip stop</Text>
                </Pressable>
                <Pressable
                  style={s.tap}
                  disabled={busy}
                  accessibilityRole="button"
                  onPress={() =>
                    Alert.alert('Finish outing?', 'Save a recap with the stops you’ve visited so far.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Finish', onPress: () => act('finish') },
                    ])
                  }
                >
                  <Text style={s.link}>Finish early</Text>
                </Pressable>
              </View>
              <Timeline run={run} />
            </>
          )}
          {data && (
            <View>
              <Text style={s.name}>History</Text>
              <Text style={s.body}>
                {history.length
                  ? 'Last 100 outings on this device'
                  : 'Finished outings will appear here on this device.'}
              </Text>
              {history.map((h) => (
                <Pressable
                  accessibilityRole="button"
                  key={h.id}
                  style={s.row}
                  onPress={() => {
                    say('');
                    fail('');
                    select(h.id);
                    scroll.current?.scrollTo({ y: 0 });
                  }}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={s.kicker}>{date(h.started)}</Text>
                    <Text style={s.stop}>{h.title}</Text>
                    <Text style={s.body}>{summary(h)}</Text>
                  </View>
                  <ChevronRight size={20} color={C.peach} />
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { fontFamily: F.display, fontSize: 32, color: C.ink, flexShrink: 1 },
  name: { fontFamily: F.uiSemiBold, fontSize: 24, color: C.ink },
  stop: { fontFamily: F.uiSemiBold, fontSize: 17, color: C.ink },
  kicker: { fontFamily: F.uiSemiBold, fontSize: 13, color: C.peach, letterSpacing: 1 },
  body: { fontFamily: F.ui, fontSize: 15, lineHeight: 21, color: C.textSecondary },
  hint: { fontFamily: F.ui, fontSize: 14, lineHeight: 19, color: C.textSecondary, textAlign: 'center' },
  link: { fontFamily: F.uiSemiBold, fontSize: 16, color: C.peach },
  dark: { fontFamily: F.uiSemiBold, fontSize: 17, color: C.inkDark },
  message: {
    fontFamily: F.uiMedium,
    fontSize: 17,
    lineHeight: 24,
    color: '#B3EACB',
    padding: 16,
    backgroundColor: C.mint,
    borderRadius: 16,
  },
  panel: { backgroundColor: C.cardSolid, padding: 18, borderRadius: 24, gap: 12 },
  row: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    paddingVertical: 14,
    borderTopWidth: 1,
    borderColor: C.border,
    marginTop: 6,
  },
  circle: {
    height: 32,
    width: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.peachSubtle,
  },
  icon: {
    height: 44,
    width: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.glassPill,
  },
  tap: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  primary: {
    backgroundColor: C.peach,
    minHeight: 52,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondary: {
    backgroundColor: C.peachSubtle,
    minHeight: 49,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
});
