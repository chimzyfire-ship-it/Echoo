import { callLinkUp } from './api';
import { deviceLocation } from './device-location';
import { supabase } from './supabase';
import type { DiscoveryCard, DiscoveryFeed } from '../models';

export type Connection = {
  matchId: string;
  conversationId: string | null;
  expiresAt: string;
  waiting: boolean;
  reasonTags: string[];
  peer: { userId: string; displayName: string; photoUrl: string | null; bio: string | null };
};
export type Inbox = {
  enabled: boolean;
  introductionsPaused?: boolean;
  mode: 'active' | 'paused' | 'ghost' | 'opted_out';
  presence: { id: string; placeId: string; placeName: string | null; expiresAt: string } | null;
  items: Connection[];
};
export const venueId = (p: DiscoveryCard) => p.canonicalId || p.id;
export function eligibleListing(p: DiscoveryCard) {
  return (
    p.type === 'place' &&
    /^(google:[a-zA-Z0-9_-]{1,160}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(venueId(p))
  );
}
export function venues(pages: DiscoveryFeed[]) {
  const seen = new Set<string>();
  return pages
    .flatMap((p) => [...p.nearby.items, ...p.recommended.items, ...p.all.items])
    .filter((p) => {
      if (!eligibleListing(p) || seen.has(venueId(p))) return false;
      seen.add(venueId(p));
      return true;
    });
}
export function adult(dob?: string | null, now = new Date()) {
  if (!dob) return false;
  const birth = new Date(dob + 'T00:00:00Z');
  if (!Number.isFinite(+birth) || birth.toISOString().slice(0, 10) !== dob) return false;
  birth.setUTCFullYear(birth.getUTCFullYear() + 18);
  return birth <= now;
}
export function current(data: Inbox | undefined, now: number) {
  const presence = data?.presence && Date.parse(data.presence.expiresAt) > now ? data.presence : null;
  const items = (data?.items || []).filter((x) => Date.parse(x.expiresAt) > now);
  return {
    presence,
    chats: items.filter((x) => x.conversationId),
    intros: presence && data?.mode === 'active' ? items.filter((x) => !x.conversationId) : [],
  };
}
export function left(date: string, now: number) {
  const m = Math.ceil((Date.parse(date) - now) / 60000);
  return m > 0
    ? (m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60 ? (m % 60) + 'm ' : '') : m + 'm ') + 'left'
    : 'Ended';
}
export function refreshFailure(error: Error & { status?: number }) {
  const status = error.status;
  if (status === 401) return { message: 'Your session expired. Sign in again to refresh Link Up.', retry: false };
  if (status === 402 || status === 403) return { message: 'Check your account access to use Link Up.', retry: false };
  if (status === 429) return { message: 'Too many requests. Wait a moment before retrying.', retry: false };
  if (error.name === 'OfflineError') return { message: 'You’re offline. Reconnect to refresh Link Up.', retry: false };
  if (error.name === 'RequestTimeoutError' || error.name === 'TypeError') {
    return { message: 'Connection interrupted. Check your signal and try again.', retry: true };
  }
  if (error.name === 'InvalidInbox') return { message: 'Link Up returned incomplete data. Please retry.', retry: false };
  const detail = status ? ` (HTTP ${status})` : '';
  return { message: `Link Up is temporarily unavailable${detail}. Try again shortly.`, retry: !!status && status >= 500 };
}

export async function inbox(signal: AbortSignal) {
  const data = await callLinkUp<Inbox>('linkup-presence', { action: 'snapshot' }, signal);
  if (typeof data?.enabled !== 'boolean' || !Array.isArray(data.items)) {
    const error = new Error('Invalid Link Up response.');
    error.name = 'InvalidInbox';
    throw error;
  }
  return data;
}
export async function checkIn(p: DiscoveryCard, minutes: number) {
  const fix = await deviceLocation({ precise: true });
  if (fix.mocked) throw new Error('Use your current location to check in.');
  const { latitude, longitude, accuracy } = fix.coords;
  return callLinkUp<{ delayed?: boolean }>('linkup-presence', {
    action: 'checkin',
    placeId: venueId(p),
    minutes,
    fix: { latitude, longitude, accuracy, timestamp: fix.timestamp },
  });
}
export const leave = () => callLinkUp('linkup-presence', { action: 'checkout' });
export const respond = (matchId: string, response: 'accepted' | 'declined' | 'end') =>
  callLinkUp<{ status: string }>('linkup-match', {
    action: response === 'end' ? 'end' : 'respond',
    matchId,
    response,
  });
export const block = (userId: string) => callLinkUp('linkup-block', { userId });
export const report = (targetId: string, reason: string) =>
  callLinkUp('linkup-report', { targetId, targetType: 'match', reason });
export async function resume(owner: string) {
  const { data, error } = await supabase
    .from('user_onboarding_profiles')
    .update({ linkup_status: 'active' })
    .eq('user_id', owner)
    .select('user_id')
    .single();
  if (error || !data) throw new Error('Could not resume Link Up.');
}
export async function history(id: string, limit: number, signal: AbortSignal) {
  const { data, error } = await supabase
    .from('linkup_conversations')
    .select('id,linkup_messages(id,sender_id,body,created_at)')
    .eq('id', id)
    .order('created_at', { referencedTable: 'linkup_messages', ascending: false })
    .limit(limit, { referencedTable: 'linkup_messages' })
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw new Error('Messages unavailable. Try again.');
  return data?.linkup_messages ?? null;
}

export async function saveBirthday(owner: string, dob: string) {
  if (!adult(dob)) throw new Error('Link Up is for adults.');
  const { error } = await supabase
    .from('user_onboarding_profiles')
    .update({ date_of_birth: dob })
    .eq('user_id', owner)
    .is('date_of_birth', null)
    .select('user_id')
    .single();
  if (error) throw new Error('Could not save your birthday. Check your profile.');
}
