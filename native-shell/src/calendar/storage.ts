import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from '../services/supabase';
import { dayKey, flowEntry, type Entry, type Stop } from './model';
import type { SavedPlan } from '../services/planning';

export async function readEntries(owner: string) {
  const entries: Entry[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase
      .from('calendar_entries')
      .select('*')
      .eq('user_id', owner)
      .order('starts_at')
      .order('id')
      .range(offset, offset + 499);
    if (error) throw error;
    for (const row of data)
      entries.push({
        id: row.id,
        kind: row.kind,
        title: row.title,
        start: Date.parse(row.starts_at),
        location: row.location,
        minutes: row.minutes,
        notes: row.notes,
        reminder: row.reminder ?? undefined,
        url: row.url,
        stops: Array.isArray(row.stops)
          ? row.stops.filter(
              (s: Stop) =>
                typeof s?.name === 'string' &&
                typeof s.address === 'string' &&
                Number.isFinite(s.latitude) &&
                Number.isFinite(s.longitude),
            )
          : undefined,
      });
    if (data.length < 500) return entries;
  }
}
export async function savedFlows(owner: string) {
  const { data, error } = await supabase
    .from('planning_saved_plans')
    .select('id,plan,saved_at')
    .eq('user_id', owner)
    .not('saved_at', 'is', null)
    .order('saved_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data as SavedPlan[])
    .map((row) => flowEntry({ ...row.plan, planId: row.id }))
    .filter((e) => Number.isFinite(e.start));
}
type PublicEvent = {
  id: string;
  title: string;
  venue: string | null;
  city: string;
  starts_at: string;
  ends_at: string | null;
  latitude: number;
  longitude: number;
};
export async function fetchEvents(filter?: {
  p_city: string;
  p_country: string;
  p_from: string;
  p_until: string;
}): Promise<Entry[]> {
  const { data, error } = filter
    ? await supabase.rpc('calendar_city', filter)
    : await supabase.rpc('calendar_tickets');
  if (error) throw error;
  return (data as PublicEvent[]).map((e) => {
    const start = Date.parse(e.starts_at),
      location = [e.venue, e.city].filter(Boolean).join(', ');
    const minutes = e.ends_at ? Math.round((Date.parse(e.ends_at) - start) / 60000) : 90;
    return {
      id: (filter ? 'event-' : 'pass-') + e.id,
      title: e.title,
      location,
      start,
      minutes: minutes > 0 ? Math.min(10080, minutes) : 90,
      kind: filter ? 'Event' : 'Ticket',
      stops: [{ placeId: e.id, category: 'Event', name: e.venue || e.title, address: location, latitude: e.latitude, longitude: e.longitude }],
    };
  });
}
const prefix = 'echoo:calendar:alert:';
const identifier = (owner: string, e: Entry) => prefix + owner + ':' + e.id;
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(f: () => Promise<T>) {
  const next = queue.catch(() => {}).then(f);
  queue = next;
  return next;
}
async function schedule(owner: string, e: Entry) {
  if (e.reminder == null || Platform.OS === 'web') return;
  const date = new Date(e.start - e.reminder * 60000);
  if (date.getTime() <= Date.now()) return;
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('calendar', {
      name: 'Calendar',
      importance: Notifications.AndroidImportance.HIGH,
    });
  await Notifications.scheduleNotificationAsync({
    identifier: identifier(owner, e),
    content: {
      title: 'Echoo Calendar',
      body: e.reminder ? 'Your plan starts in ' + e.reminder + ' minutes.' : 'Your plan starts now.',
      data: { userId: owner, path: '/calendar?day=' + dayKey(e.start) },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: 'calendar' },
  });
}
// Sign-out removes only calendar alerts. Restore upcoming ones for the active account.
export function reconcileAlerts(owner?: string, entries: Entry[] = []) {
  return serial(async () => {
    if (Platform.OS === 'web') return;
    const alerts = await Notifications.getAllScheduledNotificationsAsync();
    for (const a of alerts)
      if (a.identifier.startsWith(prefix)) await Notifications.cancelScheduledNotificationAsync(a.identifier);
    if (owner && (await Notifications.getPermissionsAsync()).granted) {
      for (const e of entries) await schedule(owner, e);
    }
  });
}

export async function writeEntry(owner: string, entry: Entry, remove = false) {
  const table = supabase.from('calendar_entries');
  const { error, data } = await (
    remove
      ? table.delete().eq('user_id', owner).eq('id', entry.id)
      : table.upsert(
          {
            user_id: owner,
            id: entry.id,
            title: entry.title.trim(),
            kind: entry.kind,
            location: entry.location.trim(),
            notes: entry.notes || null,
            starts_at: new Date(entry.start).toISOString(),
            minutes: entry.minutes,
            reminder: entry.reminder ?? null,
            stops: entry.stops ?? null,
            url: entry.url ?? null,
          },
          { onConflict: 'user_id,id' },
        )
  ).select('id');
  if (error || !data?.length) throw error || new Error('Entry could not be saved');
}
