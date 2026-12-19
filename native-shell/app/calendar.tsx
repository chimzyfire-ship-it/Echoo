import { TourPressable } from '@/src/components/first-use/walkthrough';
import { useEffect, useState, useMemo } from 'react';
import {
  RefreshControl,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarPlus, ChevronLeft, ChevronRight, MapPinned, Plus, X, Bell } from 'lucide-react-native';
import { randomUUID } from 'expo-crypto';
import { Colors as C, Fonts as F } from '@/src/theme/tokens';
import { DateCell, label, s, time, useAgenda } from '@/src/calendar/shared';
import {
  dayKey,
  defaultTime,
  destinations,
  grid,
  mapsUrl,
  monthStep,
  palette,
  shift,
  type Entry,
} from '@/src/calendar/model';
import { EntryEditor } from '@/src/calendar/editor';
import { PlanMapView } from '@/src/components/plan-map-view';
import { useEchooLocation } from '@/src/providers/location-provider';
import { useAuth } from '@/src/providers/auth-provider';
import { triggerHaptic } from '@/src/utils/haptics';

export default function CalendarScreen() {
  const { day, draft } = useLocalSearchParams<{ day?: string; draft?: string }>();
  const { user } = useAuth(),
    router = useRouter(),
    client = useQueryClient(),
    insets = useSafeAreaInsets();
  const [seed] = useState(() => client.getQueryData<Entry>(['calendar-draft', user?.id, draft]));
  const [date, setDate] = useState(
    () =>
      new Date(
        Number.isFinite(seed?.start)
          ? seed!.start
          : day && Number.isFinite(Date.parse(day + 'T12:00:00'))
            ? day + 'T12:00:00'
            : Date.now(),
      ),
  );
  const [mode, setMode] = useState<'Month' | 'Week' | 'Day'>('Month');
  const [inCity, setCity] = useState(false),
    [map, setMap] = useState(false);
  const { location } = useEchooLocation();
  const [market, choose] = useState({ country: location.market?.country ?? 'CA', city: location.city });
  const [search, setSearch] = useState(''),
    [country, setCountry] = useState(market.country);
  function applyMarket() {
    choose({ country, city: search.trim() || (country === 'CA' ? 'Toronto' : country === 'US' ? 'New York' : 'London') });
    setMap(false);
  }
  const { owner, items, city, cityName, saved, events, passes, flows, feed } = useAgenda(
    date,
    market,
    inCity,
  );
  const [editing, edit] = useState<Entry | undefined>(seed);
  const [refreshing, refresh] = useState(false);
  async function reload() {
    refresh(true);
    try {
      await Promise.all((inCity ? [events, feed] : [saved, passes, flows]).map((q) => q.refetch()));
    } finally {
      refresh(false);
    }
  }
  const [message, setMessage] = useState('');
  const source = inCity ? city : items;
  const key = dayKey(date);
  const grouped = useMemo(() => {
    const byDay = new Map<string, Entry[]>();
    for (const item of source) {
      const dateKey = dayKey(item.start);
      if (!byDay.has(dateKey)) byDay.set(dateKey, []);
      byDay.get(dateKey)!.push(item);
    }
    return byDay;
  }, [source]);
  const list = grouped.get(key) || [];
  const upcoming = source.find((e) => dayKey(e.start) > key);
  const points = destinations(list);
  const stops = list
    .flatMap((e) => (e.stops || []).map((stop, i) => ({ ...stop, id: e.id + '-' + i })))
    .filter(
      (p) =>
        Number.isFinite(p.latitude) &&
        Number.isFinite(p.longitude) &&
        Math.abs(p.latitude) <= 90 &&
        Math.abs(p.longitude) <= 180,
    );
  const failures = (inCity ? [events, feed] : [saved, passes, flows]).filter((q) => q.isError);
  const loading = inCity
    ? events.isPending || feed.isLoading
    : saved.isPending || passes.isPending || flows.isPending;
  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }
  function select(d: Date) {
    void triggerHaptic.selection();
    setDate(d);
    setMessage('');
    setMap(false);
  }
  function move(n: number) {
    select(mode === 'Month' ? monthStep(date, n) : shift(date, n * (mode === 'Week' ? 7 : 1)));
  }
  function add() {
    edit({
      id: randomUUID(),
      title: '',
      kind: 'Personal',
      location: '',
      start: defaultTime(date),
      minutes: 60,
    });
  }
  useEffect(() => {
    if (day && Number.isFinite(Date.parse(day + 'T12:00:00'))) setDate(new Date(day + 'T12:00:00'));
  }, [day]);
  const existing =
    editing &&
    items.find(
      (e) =>
        e.id === editing.id ||
        (e.title === editing.title && e.start === editing.start && e.location === editing.location),
    );
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{
        flex: 1,
        backgroundColor: C.background,
        paddingTop: Math.max(26, insets.top),
      }}
    >
      {editing && saved.isPending ? (
        <ActivityIndicator style={{ flex: 1 }} color={C.gold} />
      ) : editing ? (
        <EntryEditor
          key={editing.id}
          owner={owner}
          initial={existing || editing}
          existing={!!existing}
          stored={!!saved.data?.some((e) => e.id === (existing || editing).id)}
          busyLoading={saved.isPending}
          cancel={() => (seed && editing === seed ? close() : edit(undefined))}
          done={(entry, removed) => {
            select(new Date(entry.start));
            setCity(false);
            edit(undefined);
            setMessage(removed ? 'Removed from calendar' : 'Saved to My calendar');
            setMode('Week');
          }}
        />
      ) : (
        <>
          <View style={[s.row, { paddingHorizontal: 16, marginBottom: 8 }]}>
            <TourPressable tour="calendar-close"
              accessibilityLabel="Close calendar"
              accessibilityRole="button"
              onPress={close}
              style={s.icon}
            >
              <X size={20} color={C.ink} />
            </TourPressable>
            <Text style={[s.title, { flex: 1, fontSize: 26, textAlign: 'center' }]}>Calendar</Text>
            <Pressable
              accessibilityLabel="Add activity"
              accessibilityRole="button"
              onPress={add}
              style={[s.icon, s.active]}
            >
              <Plus size={23} color={C.inkDark} />
            </Pressable>
          </View>
          <ScrollView
            style={{ flex: 1 }}
            contentInsetAdjustmentBehavior="never"
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => void reload()} tintColor={C.gold} />
            }
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 32, gap: 14 }}
          >
            <View style={[s.row, { backgroundColor: C.glassPill, padding: 4, borderRadius: 24 }]}>
              {['My calendar', 'City events'].map((text, i) => (
                <TourPressable tour={i === 1 ? 'calendar-city' : undefined}
                  key={text}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: inCity === !!i }}
                  style={[
                    s.chip,
                    { flex: 1, backgroundColor: inCity === !!i ? C.cardAccent : 'transparent' },
                  ]}
                  onPress={() => {
                    setCity(!!i);
                    setMap(false);
                    setMessage('');
                  }}
                >
                  <Text style={[s.action, inCity === !!i ? s.dark : { color: C.textSecondary }]}>{text}</Text>
                </TourPressable>
              ))}
            </View>
            {inCity && (
              <View style={s.row}>
                <Pressable
                  style={s.chip}
                  accessibilityRole="button"
                  accessibilityLabel="Switch country"
                  onPress={() => {
                    const next = country === 'CA' ? 'GB' : country === 'GB' ? 'US' : 'CA';
                    setCountry(next);
                    setSearch('');
                    choose({ country: next, city: next === 'CA' ? 'Toronto' : next === 'US' ? 'New York' : 'London' });
                    setMap(false);
                  }}
                >
                  <Text style={s.action}>{country === 'CA' ? 'Canada' : country === 'US' ? 'USA' : 'UK'} ▾</Text>
                </Pressable>
                <TextInput
                  style={[s.input, { flex: 1 }]}
                  accessibilityLabel="City"
                  placeholder={market.city}
                  placeholderTextColor={C.textMuted}
                  value={search}
                  onChangeText={setSearch}
                  maxLength={120}
                  returnKeyType="search"
                  onSubmitEditing={applyMarket}
                />
                <Pressable style={s.chip} onPress={applyMarket}>
                  <Text style={s.action}>Show</Text>
                </Pressable>
              </View>
            )}
            <View style={s.row}>
              {(['Month', 'Week', 'Day'] as const).map((m) => (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  accessibilityState={{ selected: m === mode }}
                  onPress={() => setMode(m)}
                  style={[
                    s.chip,
                    { paddingHorizontal: 11, backgroundColor: m === mode ? C.goldSubtle : 'transparent' },
                  ]}
                >
                  <Text style={[s.action, m !== mode && { color: C.textSecondary }]}>{m}</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => select(new Date())} style={[s.chip, { marginLeft: 'auto' }]}>
                <Text style={s.action}>Today</Text>
              </Pressable>
            </View>
            <View style={[s.panel, { padding: 10, gap: 4 }]}>
              <View style={s.row}>
                <Pressable
                  accessibilityLabel={'Previous ' + mode}
                  accessibilityRole="button"
                  onPress={() => move(-1)}
                  style={s.icon}
                >
                  <ChevronLeft color={C.ink} size={20} />
                </Pressable>
                <Text style={[s.title, { flex: 1, textAlign: 'center' }]}>
                  {label(date, {
                    month: 'long',
                    year: 'numeric',
                    ...(mode === 'Day' ? { day: 'numeric' } : {}),
                  })}
                </Text>
                <Pressable
                  accessibilityLabel={'Next ' + mode}
                  accessibilityRole="button"
                  onPress={() => move(1)}
                  style={s.icon}
                >
                  <ChevronRight color={C.ink} size={20} />
                </Pressable>
              </View>
              {mode !== 'Day' && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {mode === 'Month' &&
                    grid(date, false).map((d) => (
                      <Text
                        key={d.getDay()}
                        style={[s.weekday, { width: '14.2857%', textAlign: 'center', paddingVertical: 7 }]}
                      >
                        {label(d, { weekday: 'short' })}
                      </Text>
                    ))}
                  {grid(date, mode === 'Month').map((d) => (
                    <DateCell
                      key={dayKey(d)}
                      date={d}
                      dim={mode === 'Month' && d.getMonth() !== date.getMonth()}
                      tall={mode === 'Week'}
                      active={key === dayKey(d)}
                      onPress={() => select(d)}
                      items={grouped.get(dayKey(d)) || []}
                    />
                  ))}
                </View>
              )}
            </View>
            {inCity && (
              <Text style={s.weekday}>
                Live listings load for the selected week. Times use your device time zone.
              </Text>
            )}
            {!!message && (
              <Text accessibilityLiveRegion="polite" style={s.action}>
                {message}
              </Text>
            )}
            <View style={s.row}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[s.title, { fontSize: 22 }]}>
                  {label(date, { weekday: 'long', month: 'short', day: 'numeric' })}
                </Text>
                <Text style={s.weekday}>
                  {inCity ? cityName + ' · ' + (market.country === 'GB' ? 'UK' : market.country) + ' · ' : ''}
                  {Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ')}
                </Text>
              </View>
              {!inCity && !!points.length && (
                <Pressable style={[s.chip, s.row]} onPress={() => setMap(!map)}>
                  <MapPinned color={C.gold} size={16} />
                  <Text style={s.action}>{map ? 'List' : 'Map'}</Text>
                </Pressable>
              )}
            </View>
            {loading && <ActivityIndicator color={C.gold} />}
            {!!failures.length && (
              <Pressable style={s.panel} onPress={() => failures.forEach((q) => void q.refetch())}>
                <Text style={s.body}>
                  {inCity
                    ? 'City events could not refresh.'
                    : saved.isError
                      ? 'Calendar unavailable. Check your connection.'
                      : 'Some passes or saved outings could not refresh.'}
                </Text>
                <Text style={s.action}>Retry</Text>
              </Pressable>
            )}
            {map && !inCity && !!points.length && (
              <View style={{ gap: 10 }}>
                {!!stops.length && (
                  <View style={{ height: 245, borderRadius: 20, overflow: 'hidden' }}>
                    <PlanMapView
                      key={JSON.stringify(stops)}
                      plan={{ city: inCity ? cityName : 'your day', stops }}
                    />
                  </View>
                )}
                <Pressable
                  style={s.button}
                  onPress={() =>
                    void Linking.openURL(mapsUrl(points)).catch(() => Alert.alert('Could not open Maps'))
                  }
                >
                  <Text style={[s.action, s.dark]}>
                    Open {points.length} {points.length === 1 ? 'destination' : 'stops'} in Maps
                  </Text>
                </Pressable>
              </View>
            )}
            {list.map((e) => (
              <Pressable
                key={e.id}
                accessibilityRole="button"
                onPress={() => edit(e)}
                style={({ pressed }) => [s.panel, s.row, { opacity: pressed ? 0.65 : 1 }]}
              >
                <View style={{ width: 72, gap: 5 }}>
                  <Text style={[s.action, { color: C.ink }]}>{time(e.start)}</Text>
                  <Text style={s.weekday}>
                    {e.kind === 'Event' ? '~' : ''}
                    {e.minutes} min
                  </Text>
                </View>
                <View
                  style={{
                    width: 3,
                    backgroundColor: palette[e.kind],
                    alignSelf: 'stretch',
                    borderRadius: 2,
                  }}
                />
                <View style={{ flex: 1, gap: 4, paddingLeft: 5 }}>
                  <Text style={[s.weekday, { color: palette[e.kind] }]}>
                    {e.kind}
                    {inCity && items.some((i) => i.id === e.id) ? ' · Saved' : ''}
                  </Text>
                  <Text style={s.number}>{e.title}</Text>
                  {!!e.location && (
                    <Text style={s.body} numberOfLines={2}>
                      {e.location}
                    </Text>
                  )}
                </View>
                {e.reminder != null && <Bell color={C.gold} size={15} />}
                <ChevronRight size={18} color={C.textSecondary} />
              </Pressable>
            ))}
            {!list.length && !loading && !failures.length && (
              <View style={[s.panel, { alignItems: 'center', paddingVertical: 22 }]}>
                <CalendarPlus color={C.gold} size={25} />
                <Text style={s.title}>{inCity ? 'No listings for this date' : 'Your day is open'}</Text>
                <Pressable style={s.button} onPress={() => (inCity ? setCity(false) : add())}>
                  <Text style={[s.action, s.dark]}>{inCity ? 'My calendar' : 'Add a plan'}</Text>
                </Pressable>
                {!inCity && (
                  <Pressable style={s.chip} onPress={() => setCity(true)}>
                    <Text style={s.action}>Browse city events</Text>
                  </Pressable>
                )}
              </View>
            )}
            {upcoming && (
              <Pressable style={s.panel} onPress={() => select(new Date(upcoming.start))}>
                <Text style={s.action}>
                  Up next · {label(upcoming.start, { month: 'short', day: 'numeric' })}
                </Text>
                <Text style={s.body}>{upcoming.title} →</Text>
              </Pressable>
            )}
          </ScrollView>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
