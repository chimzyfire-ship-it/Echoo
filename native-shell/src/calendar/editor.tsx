import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import DateTimePicker from '@expo/ui/community/datetime-picker';
import { CalendarDays, Clock3 } from 'lucide-react-native';
import { Colors as C } from '../theme/tokens';
import { triggerHaptic } from '../utils/haptics';
import { defaultTime, destinations, exportUrl, mapsUrl, type Entry } from './model';
import { s, time, label } from './shared';
import { writeEntry } from './storage';

function open(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert('Could not open link'));
}
async function exportEntry(e: Entry) {
  try {
    const { createEventInCalendarAsync } = await import('expo-calendar/legacy');
    await createEventInCalendarAsync({
      title: e.title,
      location: e.location,
      startDate: new Date(e.start),
      endDate: new Date(e.start + e.minutes * 60000),
    });
  } catch {
    Alert.alert('Device calendar unavailable', 'Try Google Calendar or Outlook below.');
  }
}
function Picker({ entry, update }: { entry: Entry; update: (changes: Partial<Entry>) => void }) {
  const [mode, set] = useState<'date' | 'time'>();
  return (
    <>
      <View style={s.row}>
        {(['date', 'time'] as const).map((m) => (
          <Pressable
            accessibilityRole="button"
            key={m}
            onPress={() => set(mode === m ? undefined : m)}
            style={[s.chip, s.row, { flexGrow: 1 }, mode === m && { backgroundColor: C.goldSubtle }]}
          >
            {m === 'date' ? <CalendarDays size={16} color={C.gold} /> : <Clock3 size={16} color={C.gold} />}
            <Text style={s.action}>
              {m === 'date' ? label(entry.start, { dateStyle: 'medium' }) : time(entry.start)}
            </Text>
          </Pressable>
        ))}
      </View>
      {mode && (
        <DateTimePicker
          key={mode}
          value={new Date(entry.start)}
          mode={mode}
          display={Platform.OS === 'ios' ? (mode === 'date' ? 'inline' : 'spinner') : 'default'}
          themeVariant="dark"
          accentColor={C.gold}
          onDismiss={() => set(undefined)}
          onValueChange={(_, value) => {
            const next = new Date(entry.start);
            if (mode === 'date') next.setFullYear(value.getFullYear(), value.getMonth(), value.getDate());
            else next.setHours(value.getHours(), value.getMinutes(), 0, 0);
            update({ start: next.getTime() });
            if (Platform.OS === 'android') set(undefined);
          }}
        />
      )}
    </>
  );
}
export function EntryEditor({
  owner,
  initial,
  existing,
  stored,
  busyLoading,
  cancel,
  done,
}: {
  owner: string;
  initial: Entry;
  existing: boolean;
  stored: boolean;
  busyLoading: boolean;
  cancel: () => void;
  done: (e: Entry, remove: boolean) => void;
}) {
  const [entry, set] = useState<Entry>(() => ({
    ...initial,
    id: initial.id || randomUUID(),
    start: Number.isFinite(initial.start) ? initial.start : defaultTime(new Date()),
  }));
  const [busy, setBusy] = useState(false),
    client = useQueryClient(),
    insets = useSafeAreaInsets();
  const update = (patch: Partial<Entry>) => set((e) => ({ ...e, ...patch }));
  const fixed = entry.id.startsWith('pass-');
  const points = destinations([entry]);
  const valid = !!entry.title.trim() && !!owner && !busy && !busyLoading;
  async function save(remove = false) {
    if (busy || !owner || (!remove && !valid)) return;
    setBusy(true);
    try {
      if (!remove && entry.reminder != null) {
        if (entry.start - entry.reminder * 60000 <= Date.now()) {
          Alert.alert('Reminder has passed', 'Choose a later date or a shorter reminder.');
          return;
        }
        if (Platform.OS === 'android')
          await Notifications.setNotificationChannelAsync('calendar', {
            name: 'Calendar',
            importance: Notifications.AndroidImportance.HIGH,
          });
        const permission = await Notifications.requestPermissionsAsync();
        if (!permission.granted) {
          Alert.alert(
            'Notifications are off',
            'Allow notifications in Settings or choose Off to save without a reminder.',
          );
          return;
        }
      }
      await writeEntry(owner, entry, remove);
      await client.cancelQueries({ queryKey: ['agenda', owner] });
      client.setQueryData<Entry[]>(['agenda', owner], (old) => [
        ...(old || []).filter((e) => e.id !== entry.id),
        ...(remove ? [] : [entry]),
      ]);
      void client.invalidateQueries({ queryKey: ['agenda', owner] });
      void triggerHaptic.light();
      done(entry, remove);
    } catch {
      Alert.alert(
        'Could not sync calendar',
        'Check your connection and try again. Your edits are still here.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <View style={[s.row, { paddingHorizontal: 16, marginBottom: 10 }]}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={cancel} style={s.chip}>
          <Text style={s.body}>Cancel</Text>
        </Pressable>
        <Text style={[s.title, { flex: 1, textAlign: 'center' }]}>{existing ? 'My plan' : 'Add a plan'}</Text>
        <Pressable
          accessibilityRole="button"
          disabled={!valid}
          onPress={() => void save()}
          style={[s.chip, s.active, !valid && { opacity: 0.45 }]}
        >
          {busy ? (
            <ActivityIndicator color={C.inkDark} />
          ) : (
            <Text style={[s.action, s.dark]}>{existing ? 'Save' : 'Add'}</Text>
          )}
        </Pressable>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ gap: 14, padding: 16, paddingBottom: insets.bottom + 40 }}
      >
        <View style={s.panel}>
          {['Personal', 'Booking', 'Birthday', 'Link Up'].includes(entry.kind) ? (
            <View style={s.wrap}>
              {(['Personal', 'Booking', 'Birthday', 'Link Up'] as const).map((k) => (
                <Pressable
                  key={k}
                  style={[s.chip, k === entry.kind && s.active]}
                  onPress={() => update({ kind: k })}
                >
                  <Text style={[s.action, k === entry.kind && s.dark]}>{k}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={s.action}>{entry.kind}</Text>
          )}
          <TextInput
            editable={!fixed}
            maxLength={300}
            accessibilityLabel="Title"
            placeholder="What are you planning?"
            placeholderTextColor={C.textMuted}
            style={[s.input, s.title]}
            value={entry.title}
            onChangeText={(title) => update({ title })}
          />
          <TextInput
            editable={!fixed}
            maxLength={1000}
            accessibilityLabel="Location"
            placeholder="Venue or address"
            placeholderTextColor={C.textMuted}
            style={s.input}
            value={entry.location}
            onChangeText={(location) => update({ location, stops: undefined })}
          />
          <TextInput
            multiline
            maxLength={2000}
            accessibilityLabel="Private notes"
            placeholder="Private notes"
            placeholderTextColor={C.textMuted}
            style={s.input}
            value={entry.notes || ''}
            onChangeText={(notes) => update({ notes })}
          />
          {entry.kind === 'Link Up' && (
            <Text style={s.body}>Private reminder only. Confirm arrangements in chat.</Text>
          )}
          {entry.kind === 'Booking' && (
            <Text style={s.body}>Record a reservation you've made with the venue.</Text>
          )}
          {entry.kind === 'Event' && <Text style={s.body}>Adding a plan does not reserve tickets.</Text>}
        </View>
        <View style={s.panel}>
          <Text style={s.action}>
            When · {Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ')}
          </Text>
          {fixed ? (
            <Text style={s.number}>
              {label(entry.start, { dateStyle: 'full' })} · {time(entry.start)}
            </Text>
          ) : (
            <Picker entry={entry} update={update} />
          )}
          <Text style={s.body}>
            {entry.kind === 'Event' || entry.kind === 'Ticket' ? 'Estimated end · ' : 'Ends '}
            {label(entry.start + entry.minutes * 60000, { month: 'short', day: 'numeric' })} ·{' '}
            {time(entry.start + entry.minutes * 60000)}
          </Text>
          {!fixed && (
            <View style={s.wrap}>
              {[...new Set([30, 60, 90, 120, 180, entry.minutes])].map((n) => (
                <Pressable
                  key={n}
                  style={[s.chip, entry.minutes === n && s.active]}
                  onPress={() => update({ minutes: n })}
                >
                  <Text style={[s.action, entry.minutes === n && s.dark]}>{n}m</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
        {Platform.OS !== 'web' && (
          <View style={s.panel}>
            <Text style={s.title}>Remind me</Text>
            <View style={s.wrap}>
              {[undefined, 0, 15, 30, 60, 1440].map((n, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityState={{ selected: n === entry.reminder }}
                  style={[s.chip, n === entry.reminder && s.active]}
                  onPress={() => update({ reminder: n })}
                >
                  <Text style={[s.action, n === entry.reminder && s.dark]}>
                    {['Off', 'At start', '15 min', '30 min', '1 hour', '1 day'][i]}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        {!!points.length && (
          <Pressable style={s.chip} onPress={() => open(mapsUrl(points))}>
            <Text style={s.action}>Open in Maps</Text>
          </Pressable>
        )}
        {!!entry.url && /^https:\/\//i.test(entry.url) && (
          <Pressable style={s.chip} onPress={() => open(entry.url!)}>
            <Text style={s.action}>Event details ↗</Text>
          </Pressable>
        )}
        {!!entry.title.trim() && (
          <View style={s.panel}>
            <Text style={s.title}>Export a copy</Text>
            <Text style={s.body}>Includes title, location and time. Changes stay in Echoo.</Text>
            <View style={s.wrap}>
              {Platform.OS !== 'web' && (
                <Pressable onPress={() => void exportEntry(entry)} style={s.chip}>
                  <Text style={s.action}>Device calendar</Text>
                </Pressable>
              )}
              {['Google', 'Outlook'].map((name, i) => (
                <Pressable key={name} style={s.chip} onPress={() => open(exportUrl(entry, i === 0))}>
                  <Text style={s.action}>{name}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        {stored && (
          <Pressable
            disabled={busy}
            style={s.chip}
            onPress={() =>
              Alert.alert(
                'Remove calendar entry?',
                fixed || entry.id.startsWith('flow-')
                  ? 'Your original pass or saved outing stays available. This removes calendar edits and reminders.'
                  : 'This removes the plan and its reminder on your account.',
                [
                  { text: 'Keep', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => void save(true) },
                ],
              )
            }
          >
            <Text style={[s.action, { color: '#ffaca5' }]}>
              {fixed || entry.id.startsWith('flow-') ? 'Reset calendar changes' : 'Delete plan'}
            </Text>
          </Pressable>
        )}
      </ScrollView>
    </>
  );
}
