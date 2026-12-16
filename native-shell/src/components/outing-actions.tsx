import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ChevronRight, Navigation, Play } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Entry, Stop } from '../calendar/model';
import { useAuth } from '../providers/auth-provider';
import {
  canStart,
  readJournal,
  routeUrl,
  startRun,
  stepRun,
  type Action,
  type Journal,
} from '../services/outing-run';
import { Colors as C, Fonts as F } from '../theme/tokens';

export function directions(stop: Stop) {
  void Linking.openURL(routeUrl(stop)).catch(() =>
    Alert.alert('Could not open directions', stop.address || stop.name),
  );
}
export function useOutings() {
  const owner = useAuth().user?.id || '';
  const client = useQueryClient();
  const queryKey = ['outings', owner];
  const query = useQuery({
    queryKey,
    enabled: !!owner,
    staleTime: Infinity,
    retry: false,
    networkMode: 'always',
    queryFn: () => readJournal(owner),
  });
  async function publish(result: Journal) {
    await client.cancelQueries({ queryKey });
    client.setQueryData(queryKey, result);
    return result;
  }
  async function step(id: string, index: number, action: Action) {
    const next = await publish(await stepRun(owner, id, index, action));
    if (action === 'verify') void client.invalidateQueries({ queryKey: ['city-scores', owner] });
    return next;
  }
  return { ...query, owner, step, start: async (entry: Entry) => publish(await startRun(owner, entry)) };
}
export function StartOuting({ entry }: { entry: Entry }) {
  const router = useRouter();
  const { data, start, owner } = useOutings();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  if (!owner || !canStart(entry)) return null;
  async function begin() {
    if (lock.current) return;
    if (data?.active) return router.push('/outing');
    lock.current = true;
    setBusy(true);
    try {
      const journal = await start(entry);
      router.push('/outing');
      directions(journal.active!.stops[0]);
    } catch (e) {
      Alert.alert('Could not start outing', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={begin}
      style={({ pressed }) => [s.start, pressed && { opacity: 0.75 }]}
    >
      <Play size={16} color={C.inkDark} fill={C.inkDark} />
      <Text style={s.label}>{busy ? 'Starting…' : data?.active ? 'Resume active outing' : 'Start outing'}</Text>
    </Pressable>
  );
}

export function ActiveOutingCard() {
  const router = useRouter();
  const run = useOutings().data?.active;
  if (!run) return null;
  const index = run.visits.length,
    stop = run.stops[index];
  return (
    <View style={s.card}>
      <Pressable accessibilityRole="button" onPress={() => router.push('/outing')} style={s.resume}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.small}>
            OUTING IN PROGRESS · {index + 1} / {run.stops.length}
          </Text>
          <Text style={s.title} numberOfLines={2}>
            {stop.name}
          </Text>
          <Text style={s.link}>Resume outing</Text>
        </View>
        <ChevronRight size={20} color={C.peach} />
      </Pressable>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={'Directions to ' + stop.name}
        onPress={() => directions(stop)}
        style={s.pin}
      >
        <Navigation color={C.inkDark} size={20} />
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  start: {
    minHeight: 50,
    backgroundColor: C.peach,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    padding: 12,
  },
  label: { color: C.inkDark, fontFamily: F.uiSemiBold, fontSize: 17 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 22,
    padding: 16,
    backgroundColor: C.peachSubtle,
    borderColor: C.peachBorder,
    borderWidth: 1,
  },
  resume: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  small: { color: C.peach, fontSize: 12, fontFamily: F.uiSemiBold, letterSpacing: 1 },
  title: { color: C.ink, fontSize: 21, fontFamily: F.uiSemiBold },
  link: { color: C.textSecondary, fontSize: 15, fontFamily: F.ui },
  pin: {
    height: 48,
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: C.peach,
  },
});
