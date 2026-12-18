import { useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Trophy, MapPin, ArrowUpRight } from 'lucide-react-native';
import { Colors as C, Fonts as F } from '../theme/tokens';
import { matchDay, ukDate, type League } from '../services/football';

const dateLabel = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const kickOff = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  hour: '2-digit',
  minute: '2-digit',
});
function dayQuery(league: League, day: string) {
  return {
    queryKey: ['football', league, day],
    queryFn: ({ signal }: { signal: AbortSignal }) => matchDay(league, day, signal),
    staleTime: 600000,
    retry: 1,
  };
}

export function FootballFixtures({ now }: { now: number }) {
  const [league, setLeague] = useState<League>('eng.1');
  const [limit, show] = useState(4);
  const count = Math.max(3, Math.ceil(limit / 4));
  const today = ukDate(new Date(now));
  const first = useQuery(dayQuery(league, today));
  const dates = first.data?.dates ?? [];
  const rest = useQueries({ queries: dates.slice(0, count).map((day) => dayQuery(league, day)) });
  const days = [first, ...rest];
  const failed = days.filter((d) => d.isError);
  const pending = days.some((d) => d.isPending);
  const matches = days
    .flatMap((d) => d.data?.matches ?? [])
    .filter((m) => (m.confirmed ? Date.parse(m.date) > now : ukDate(new Date(m.date)) >= today));
  return (
    <View style={s.panel}>
      <View style={s.row}>
        <Trophy size={18} color={C.peach} />
        <Text style={s.heading}>Matchday</Text>
        <Text style={s.meta}>UK time</Text>
      </View>
      <View style={s.row}>
        {(['eng.1', 'eng.2'] as const).map((key) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: key === league }}
            onPress={() => {
              setLeague(key);
              show(4);
            }}
            style={[s.tab, league === key && { backgroundColor: C.cardAccent }]}
          >
            <Text style={[s.name, league === key && { color: C.inkDark }]}>
              {key === 'eng.1' ? 'Premier League' : 'Championship'}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.meta}>Across England & Wales · Fixtures via ESPN</Text>
      {pending && !matches.length ? <Text style={s.meta}>Loading matchdays…</Text> : null}
      {!pending && !matches.length && !failed.length ? (
        <Text style={s.meta}>No upcoming matches published yet.</Text>
      ) : null}
      {failed.length ? (
        <Pressable
          accessibilityRole="button"
          style={s.action}
          onPress={() => failed.forEach((d) => void d.refetch())}
        >
          <Text style={s.name}>Some dates couldn’t load · Retry</Text>
        </Pressable>
      ) : null}
      <View style={{ gap: 10 }}>
        {matches.slice(0, limit).map((m, i) => {
          const d = new Date(m.date);
          return (
            <View key={m.id} style={{ gap: 8 }}>
              {(!i || dateLabel.format(d) !== dateLabel.format(new Date(matches[i - 1].date))) && (
                <Text style={s.day}>{dateLabel.format(d)}</Text>
              )}
              <Pressable
                accessibilityRole="link"
                onPress={() =>
                  void Linking.openURL('https://www.espn.com/soccer/match/_/gameId/' + m.id).catch(() => {})
                }
                style={({ pressed }) => [s.game, pressed && { opacity: 0.65 }]}
              >
                <View style={s.row}>
                  <View style={{ flex: 1, gap: 8 }}>
                    {[m.home, m.away].map((t) => (
                      <View key={t.displayName} style={s.row}>
                        {t.logo?.startsWith('https://a.espncdn.com/') ? (
                          <Image
                            style={{ width: 30, height: 30, backgroundColor: '#F7F5EF', borderRadius: 7 }}
                            resizeMode="contain"
                            source={{ uri: t.logo }}
                          />
                        ) : null}
                        <Text style={[s.name, { flex: 1 }]}>{t.displayName}</Text>
                      </View>
                    ))}
                  </View>
                  <Text style={s.time}>{m.confirmed ? kickOff.format(d) : 'TBC'}</Text>
                  <ArrowUpRight color={C.textSecondary} size={15} />
                </View>
                <View style={s.row}>
                  <MapPin size={13} color={C.textSecondary} />
                  <Text style={[s.meta, { flex: 1 }]}>{m.stadium || 'Venue to be confirmed'}</Text>
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>
      {dates.length > count || matches.length > limit ? (
        <Pressable accessibilityRole="button" style={s.action} onPress={() => show((n) => n + 12)}>
          <Text style={s.name}>More fixtures ↓</Text>
        </Pressable>
      ) : null}
      {limit > 4 ? (
        <Pressable accessibilityRole="button" style={s.action} onPress={() => show(4)}>
          <Text style={s.name}>Show fewer ↑</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
const s = StyleSheet.create({
  panel: { gap: 12, backgroundColor: C.mint, padding: 14, borderRadius: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { flex: 1, fontFamily: F.display, fontSize: 24, color: C.ink },
  meta: { fontFamily: F.ui, fontSize: 13, color: C.textSecondary },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 20,
    backgroundColor: C.glassPill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  name: { fontFamily: F.uiSemiBold, fontSize: 14, color: C.ink },
  game: { borderRadius: 16, padding: 12, gap: 10, backgroundColor: C.cardSolid },
  day: { fontFamily: F.uiBold, fontSize: 14, color: C.peach, marginTop: 6 },
  time: { fontFamily: F.uiBold, fontSize: 17, color: C.peach, fontVariant: ['tabular-nums'] },
  action: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
});
