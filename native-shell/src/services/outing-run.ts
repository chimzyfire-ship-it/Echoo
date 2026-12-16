import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import type { Entry, Stop } from '../calendar/model';
import { edgeRequest } from './api';
import { deviceLocation } from './device-location';
import { supabase } from './supabase';

export type Receipt = { visitId: string; arrivedAt: string; awardedPoints: 0 | 10; city: string };
type Visit = { status: 'manual' | 'verified' | 'skipped'; at: number; receipt?: Receipt };
export type Run = { id: string; title: string; started: number; budget?: string; stops: Stop[]; visits: Visit[] };
export type Recap = Omit<Run, 'stops'> & { ended: number; stops: Pick<Stop, 'name' | 'category' | 'price'>[] };
export type Journal = { active?: Run; history: Recap[] };
export type Action = 'verify' | 'manual' | 'skip' | 'finish';
export const eligible = (id?: string) =>
  !!id && /^(google:[a-zA-Z0-9_-]{1,160}|[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12})$/.test(id);
export function canStart(entry: Entry) {
  return (
    !!entry.stops?.length &&
    entry.stops.length <= 30 &&
    entry.stops.every(
      (s) =>
        s.name?.trim() &&
        Number.isFinite(s.latitude) &&
        Math.abs(s.latitude) <= 90 &&
        Number.isFinite(s.longitude) &&
        Math.abs(s.longitude) <= 180,
    )
  );
}
export function routeUrl(stop: Stop) {
  const id = stop.placeId;
  const extra =
    eligible(id) && id?.startsWith('google:') ? '&destination_place_id=' + encodeURIComponent(id.slice(7)) : '';
  return 'https://www.google.com/maps/dir/?api=1&destination=' + stop.latitude + ',' + stop.longitude + extra;
}
export function welcome(stop: Pick<Stop, 'name' | 'category'>) {
  const type = (stop.category || '').toLowerCase();
  if (/caf[eé]|coffee|bakery|tea house/.test(type)) return 'Settle in and enjoy a slow sip.';
  if (/park|garden|trail|beach|outdoor/.test(type)) return 'Take a breath and enjoy the fresh air.';
  if (/restaurant|food|dining|brunch|pizza/.test(type)) return 'Enjoy your meal!';
  if (/cinema|music|theat|show|concert|event/.test(type)) return 'Enjoy the show!';
  if (/gallery|museum|art/.test(type)) return 'Take your time exploring.';
  if (/spa|wellness/.test(type)) return 'Time to unwind.';
  return 'Enjoy your time at ' + stop.name + '.';
}
export function advance(run: Run, action: Action, history: Recap[], receipt?: Receipt, now = Date.now()): Journal {
  if (run.visits.length >= run.stops.length) throw new Error('This outing has ended.');
  const visits = run.visits.slice();
  if (action === 'verify') {
    if (
      !receipt?.visitId ||
      ![0, 10].includes(receipt.awardedPoints) ||
      !Number.isFinite(Date.parse(receipt.arrivedAt))
    )
      throw new Error('Could not confirm this visit. Retry to check your points.');
    visits.push({ status: 'verified', at: Date.parse(receipt.arrivedAt), receipt });
  } else if (action !== 'finish') visits.push({ status: action === 'manual' ? 'manual' : 'skipped', at: now });
  if (action !== 'finish' && visits.length < run.stops.length) return { active: { ...run, visits }, history };
  const recap = {
    ...run,
    visits,
    ended: now,
    stops: run.stops.map(({ name, category, price }) => ({ name, category, price })),
  };
  return { history: [recap, ...history].slice(0, 100) };
}

const key = (owner: string) => 'echoo:outings:v2:' + owner;
export const clearOutings = (owner: string) => AsyncStorage.removeItem(key(owner));
async function checkOwner(owner: string) {
  const { data, error } = await supabase.auth.getSession();
  if (!owner || error || data.session?.user.id !== owner) throw new Error('Sign in again to continue this outing.');
}
export async function readJournal(owner: string): Promise<Journal> {
  await checkOwner(owner);
  const raw = await AsyncStorage.getItem(key(owner));
  return raw ? JSON.parse(raw) : { history: [] };
}
// Serialize across Home, planner and calendar. Compare both run and stop so
// repeated taps cannot advance a different stop after a location request.
const pending = new Set<string>();
async function update(owner: string, change: (old: Journal) => Promise<Journal>) {
  if (pending.has(owner)) throw new Error('Another outing update is in progress.');
  pending.add(owner);
  try {
    const next = await change(await readJournal(owner));
    await checkOwner(owner);
    await AsyncStorage.setItem(key(owner), JSON.stringify(next));
    return next;
  } finally {
    pending.delete(owner);
  }
}
const registering = new Map<string, Promise<boolean>>();
function register(owner: string, run: Run) {
  const job = registering.get(run.id);
  if (job) return job;
  const request = edgeRequest<{ ok: boolean }>('outing-visit', {
    timeoutMs: 6000,
    body: {
      action: 'start',
      owner,
      id: run.id,
      stops: run.stops.map((s) => (eligible(s.placeId) ? s.placeId : null)),
    },
  })
    .then((r) => r.ok)
    .catch(() => false);
  registering.set(run.id, request);
  void request.then((ok) => {
    if (!ok) registering.delete(run.id);
  });
  return request;
}
export async function startRun(owner: string, entry: Entry) {
  const journal = await update(owner, async (old) => {
    if (old.active) throw new Error('Finish your current outing first.');
    if (!canStart(entry)) throw new Error('Choose stops with directions first.');
    return {
      ...old,
      active: {
        id: randomUUID(),
        title: entry.title.trim() || 'My outing',
        started: Date.now(),
        budget: entry.stops![0].budget,
        stops: entry.stops!,
        visits: [],
      },
    };
  });
  // Save first. No network or permission prompt is needed to start navigating.
  if (journal.active!.stops.some((s) => eligible(s.placeId))) void register(owner, journal.active!);
  return journal;
}
export async function stepRun(owner: string, id: string, index: number, action: Action) {
  const journal = await update(owner, async ({ active, history }) => {
    if (!active || active.id !== id || active.visits.length !== index)
      throw new Error('This stop has already changed.');
    let receipt: Receipt | undefined;
    if (action === 'verify') {
      if (Date.now() - active.started >= 86400000)
        throw new Error('Arrival checks end after 24 hours. You can still log visits manually.');
      if (!eligible(active.stops[index]?.placeId)) throw new Error('No verified listing for this stop.');
      if (!(await register(owner, active)))
        throw new Error('Verification unavailable. Reconnect and retry or log without points.');
      const { coords, timestamp, mocked } = await deviceLocation({ precise: true });
      if (mocked) throw new Error('A simulated location cannot verify arrival.');
      await checkOwner(owner);
      const { latitude, longitude, accuracy } = coords;
      receipt = await edgeRequest<Receipt>('outing-visit', {
        body: { action: 'verify', owner, id, index, fix: { latitude, longitude, accuracy, timestamp } },
      });
    }
    return advance(active, action, history, receipt);
  });
  if (!journal.active) registering.delete(id);
  return journal;
}
