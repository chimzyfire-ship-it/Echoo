import { TourPressable } from '@/src/components/first-use/walkthrough';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarDays, CalendarPlus, ChevronRight } from 'lucide-react-native';
import { useAuth } from '../providers/auth-provider';
import { useEchooLocation } from '../providers/location-provider';
import { FEATURED_MARKETS, searchFeatured } from '../services/location';
import { edgeRequest } from '../services/api';
import { Colors as C, Fonts as F } from '../theme/tokens';
import { triggerHaptic } from '../utils/haptics';
import { defaultTime, grid, dayKey, mergeEntries, palette, shift, type Entry } from './model';
import { fetchEvents, readEntries, savedFlows } from './storage';

export const label = (date: Date | number, options: Intl.DateTimeFormatOptions) =>
  new Date(date).toLocaleDateString(undefined, options);
export const time = (date: number) =>
  new Date(date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export function useAgenda(
  selected = new Date(),
  market?: { city: string; country: string },
  loadCity = true,
) {
  const { user } = useAuth();
  const { location } = useEchooLocation();
  const owner = user?.id || '';
  const cityName = market?.city || location.city,
    country = market?.country || location.market?.country || 'CA';
  const dates = grid(selected, true);
  const from = shift(dates[0], 0),
    to = shift(dates[dates.length - 1], 1);
  from.setHours(0);
  to.setHours(0);
  const filter = {
    p_city: cityName,
    p_country: country,
    p_from: from.toISOString(),
    p_until: to.toISOString(),
  };
  const saved = useQuery({
    queryKey: ['agenda', owner],
    enabled: !!owner,
    queryFn: () => readEntries(owner),
    staleTime: 30000,
  });
  const passes = useQuery({
    queryKey: ['calendar-passes', owner],
    enabled: !!owner,
    queryFn: () => fetchEvents(),
    staleTime: 60000,
  });
  const flows = useQuery({
    queryKey: ['calendar-flows', owner],
    enabled: !!owner,
    queryFn: () => savedFlows(owner),
    staleTime: 60000,
  });
  const events = useQuery({
    queryKey: ['calendar-events', filter, owner],
    enabled: !!owner && loadCity,
    queryFn: () => fetchEvents(filter),
    staleTime: 300000,
  });
  const monday = grid(selected, false)[0];
  const week = market ? monday : shift(selected, 0),
    end = shift(week, 7);
  week.setHours(0);
  end.setHours(0);
  const center = [location.market, ...FEATURED_MARKETS].find(m =>
    m?.country === country && m.name.toLowerCase() === cityName.toLowerCase());
  const selectedMarket = center ?? (country === 'US' ? searchFeatured('US', cityName)[0] : undefined);
  const query: Record<string, string> = { city: cityName, country, from: week.toISOString(), until: end.toISOString() };
  if (selectedMarket) {
    query.lat = String(selectedMarket.lat);
    query.lng = String(selectedMarket.lng);
  }
  const feed = useQuery({
    queryKey: ['calendar-live', query, owner],
    enabled: !!owner && loadCity,
    queryFn: ({ signal }) =>
      edgeRequest<{ events: Entry[] }>('calendar-events', { method: 'GET', query, signal }),
    staleTime: 600000,
    retry: 1,
  });
  const city = mergeEntries([...(feed.data?.events || []), ...(events.data || [])]);
  const items = mergeEntries(saved.data || [], passes.data, flows.data);
  return { saved, owner, passes, feed, events, flows, city, cityName, items };
}
export function useOpenCalendar() {
  const router = useRouter(),
    client = useQueryClient(),
    { user } = useAuth();
  return (entry?: Entry, day?: string) => {
    void triggerHaptic.light();
    const draft = entry ? randomUUID() : undefined;
    if (entry) client.setQueryData(['calendar-draft', user?.id, draft], entry);
    router.push({ pathname: '/calendar', params: { ...(day ? { day } : {}), ...(draft ? { draft } : {}) } });
  };
}
export function AddToCalendar({ entry, compact = false }: { entry: Entry; compact?: boolean }) {
  const open = useOpenCalendar();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Schedule ' + entry.title}
      onPress={(event) => {
        event.stopPropagation();
        open(entry);
      }}
      style={({ pressed }) => [
        s.row,
        { minHeight: 44, opacity: pressed ? 0.6 : 1, paddingHorizontal: compact ? 10 : 0 },
      ]}
    >
      <CalendarPlus color={C.gold} size={19} />
      {!compact && <Text style={s.action}>Add to calendar</Text>}
    </Pressable>
  );
}
export function CalendarIcon() {
  const open = useOpenCalendar();
  return (
    <Pressable
      accessibilityLabel="Open calendar"
      accessibilityRole="button"
      onPress={() => open()}
      style={({ pressed }) => [s.icon, pressed && { opacity: 0.55 }]}
    >
      <CalendarDays color={C.gold} size={21} />
    </Pressable>
  );
}
export function DateCell({
  date,
  active,
  items,
  dim,
  onPress,
  tall = false,
}: {
  date: Date;
  active: boolean;
  items: Entry[];
  dim?: boolean;
  onPress: () => void;
  tall?: boolean;
}) {
  const dots = [...new Set(items.map((e) => palette[e.kind]))].slice(0, 3);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label(date, { dateStyle: 'full' }) + ', ' + items.length + ' activities'}
      onPress={onPress}
      style={({ pressed }) => [
        s.cell,
        tall && { height: 66 },
        active && s.active,
        { opacity: pressed ? 0.6 : dim && !active ? 0.45 : 1 },
      ]}
    >
      {tall && <Text style={[s.weekday, active && s.dark]}>{label(date, { weekday: 'short' })}</Text>}
      <Text style={[s.number, dayKey(date) === dayKey(Date.now()) && { color: C.gold }, active && s.dark]}>
        {date.getDate()}
      </Text>
      <View style={{ flexDirection: 'row', gap: 3, height: 5 }}>
        {dots.map((color) => (
          <View
            key={color}
            style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: active ? C.inkDark : color }}
          />
        ))}
      </View>
    </Pressable>
  );
}
export function HomeCalendar() {
  const open = useOpenCalendar();
  const [today, setToday] = useState(new Date()),
    [index, select] = useState(0);
  useEffect(() => {
    const refresh = () => setToday((old) => (dayKey(old) === dayKey(Date.now()) ? old : new Date()));
    const timer = setInterval(refresh, 60000);
    const sub = AppState.addEventListener('change', refresh);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  const { items, city, saved } = useAgenda(today);
  const day = shift(today, index),
    key = dayKey(day);
  const all = [...items, ...city.filter((c) => !items.some((i) => i.id === c.id))];
  const next = all.find((e) => dayKey(e.start) === key && e.start + e.minutes * 60000 > Date.now());
  return (
    <View style={s.home}>
      <TourPressable tour="calendar"
        accessibilityRole="button"
        onPress={() => open(undefined, key)}
        style={[s.row, { justifyContent: 'space-between', paddingHorizontal: 5, minHeight: 40 }]}
      >
        <Text style={s.title}>{label(day, { weekday: 'long', month: 'short', day: 'numeric' })}</Text>
        <View style={s.row}>
          <Text style={s.action}>Calendar</Text>
          <ChevronRight size={15} color={C.gold} />
        </View>
      </TourPressable>
      <View style={{ flexDirection: 'row' }}>
        {Array.from({ length: 7 }, (_, i) => {
          const date = shift(today, i);
          return (
            <DateCell
              key={i}
              tall
              date={date}
              active={index === i}
              items={all.filter((e) => dayKey(e.start) === dayKey(date))}
              onPress={() => {
                void triggerHaptic.selection();
                select(i);
              }}
            />
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          open(
            next && !items.includes(next)
              ? next
              : !next && !saved.isError && !saved.isPending
                ? { id: '', title: '', location: '', start: defaultTime(day), minutes: 60, kind: 'Personal' }
                : undefined,
            key,
          )
        }
        style={[s.row, { minHeight: 44, paddingHorizontal: 5 }]}
      >
        {next ? (
          <>
            <Text style={s.action}>
              {items.includes(next) ? 'My day' : 'In town'} · {time(next.start)}
            </Text>
            <Text numberOfLines={1} style={[s.body, { flex: 1 }]}>
              {next.title}
            </Text>
          </>
        ) : (
          <Text style={[s.body, { flex: 1 }]}>
            {saved.isError
              ? 'Calendar unavailable · Retry'
              : saved.isPending
                ? 'Loading plans…'
                : 'Open day · Add a plan'}
          </Text>
        )}
        <ChevronRight size={16} color={C.textSecondary} />
      </Pressable>
    </View>
  );
}
export const s = StyleSheet.create({
  home: {
    backgroundColor: C.card,
    paddingHorizontal: 12,
    paddingTop: 4,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    gap: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  icon: {
    height: 44,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: C.glassPill,
  },
  cell: {
    width: '14.2857%',
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 17,
  },
  active: { backgroundColor: C.gold },
  number: { fontFamily: F.uiSemiBold, fontSize: 17, color: C.ink },
  weekday: { fontFamily: F.uiMedium, fontSize: 12, color: C.textSecondary },
  action: { fontFamily: F.uiSemiBold, color: C.gold, fontSize: 14 },
  title: { fontWeight:'600', flexShrink:1, fontSize: 17, color: C.ink },
  body: { fontFamily: F.ui, color: C.textSecondary, fontSize: 15 },
  dark: { color: C.inkDark },
  panel: {
    backgroundColor: C.cardSolid,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: C.border,
    padding: 15,
    gap: 10,
  },
  button: {
    backgroundColor: C.gold,
    minHeight: 48,
    borderRadius: 24,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    minHeight: 40,
    borderRadius: 20,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.glassPill,
  },
  wrap: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  input: {
    color: C.ink,
    fontFamily: F.ui,
    fontSize: 17,
    minHeight: 46,
    paddingHorizontal: 2,
    borderBottomWidth: 1,
    borderColor: C.border,
  },
});
