import { getSupabaseAdmin, jsonResponse } from '../_shared/location.ts';
import { requireMobileAccess, mobileUser } from '../_shared/mobile-access.ts';
import {
  INTRODUCTIONS_PAUSED,
  LINKUP_ENABLED,
  MAX_CANDIDATES_PER_CHECKIN,
  AFFINITY_THRESHOLD,
  ageBandCompatible,
  ageFromDob,
  computeAffinity,
  isUserEligible,
  checkRateLimit,
  recordAction,
  disabledResponse,
  type OnboardingProfile,
} from '../_shared/linkup.ts';
import { fresh, nearby, resolveVenue } from './venue.ts';

async function introduce(
  db: ReturnType<typeof getSupabaseAdmin>,
  user: string,
  session: string,
  venue: string,
  profile: OnboardingProfile,
) {
  const { data: others, error } = await db
    .from('linkup_presence')
    .select('id,user_id')
    .eq('venue_key', venue)
    .eq('status', 'active')
    .neq('user_id', user)
    .gt('expires_at', new Date().toISOString())
    .order('arrived_at')
    .limit(MAX_CANDIDATES_PER_CHECKIN);
  if (error) throw error;
  if (!others?.length) return 0;
  const profiles = await db
    .from('user_onboarding_profiles')
    .select('user_id,date_of_birth,interests,event_styles,motivations,audiences,budget,energy,tone,home_city')
    .in(
      'user_id',
      others.map((o) => o.user_id),
    )
    .eq('linkup_status', 'active');
  if (profiles.error) throw profiles.error;
  const candidates = new Map(profiles.data.map((p) => [p.user_id, p]));
  let count = 0;
  for (const other of others) {
    const peer = candidates.get(other.user_id);
    if (!peer || !ageBandCompatible(ageFromDob(profile.date_of_birth), ageFromDob(peer.date_of_birth))) continue;
    const { affinity, reason_tags } = computeAffinity(profile, peer);
    if (affinity < AFFINITY_THRESHOLD) continue;
    const pair = await db.rpc('linkup_introduce', {
      p_first: session,
      p_second: other.id,
      p_affinity: affinity,
      p_tags: reason_tags,
    });
    if (pair.error) throw pair.error;
    if (pair.data && ++count === 3) break;
  }
  return count;
}

Deno.serve(async (req) => {
  try {
    const denied = await requireMobileAccess(req);
    if (denied) return denied;
    if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);
    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    if (!LINKUP_ENABLED && action !== 'checkout') {
      if (action === 'snapshot') return jsonResponse({ enabled: false, items: [] });
      return disabledResponse();
    }
    if (INTRODUCTIONS_PAUSED && action === 'checkin') {
      return jsonResponse({ error: 'New check-ins are paused until identity verification is available.' }, 403);
    }
    if (action === 'probe') return jsonResponse({ ok: true, probe: true });
    const user = await mobileUser(req);
    if (!user) return jsonResponse({ error: 'Sign in to use Link Up.' }, 401);
    const db = getSupabaseAdmin();
    if (action === 'snapshot') {
      const { data, error } = await db.rpc('linkup_inbox', { p_user: user.id });
      if (error) throw error;
      const items = INTRODUCTIONS_PAUSED ? data.items.filter((item: { conversationId?: string }) => item.conversationId) : data.items;
      return jsonResponse({ ...data, items, enabled: true, introductionsPaused: INTRODUCTIONS_PAUSED });
    }
    if (action === 'checkout') {
      const { error } = await db.rpc('linkup_session', {
        p_user: user.id,
        p_venue: null,
        p_place: null,
        p_minutes: null,
      });
      if (error) throw error;
      return jsonResponse({ ok: true });
    }
    if (action !== 'checkin' || typeof body.placeId !== 'string' || ![30, 60, 120].includes(body.minutes))
      return jsonResponse({ error: 'Choose a venue and duration in the latest app.' }, 422);
    const eligibility = await isUserEligible(db, user.id);
    if (!eligibility.eligible || !eligibility.profile)
      return jsonResponse(
        {
          error:
            eligibility.reason === 'paused'
              ? 'Resume Link Up first.'
              : 'Link Up requires a complete profile and an adult date of birth.',
        },
        403,
      );
    if (!fresh(body.fix, Date.now()))
      return jsonResponse({ error: 'Try again with a fresh, precise location.' }, 422);
    if (!(await checkRateLimit(db, user.id, 'checkin')))
      return jsonResponse({ error: 'Check-in limit reached. Try again later.' }, 429);
    // Count lookups too, including out-of-range attempts. Never persist the fix.
    await recordAction(db, user.id, 'checkin');
    const venue = await resolveVenue(db, body.placeId);
    if (!venue) return jsonResponse({ error: 'Choose an eligible public venue in Canada or the UK.' }, 422);
    if (!nearby(body.fix, venue.location))
      return jsonResponse({ error: 'Move within 100 metres of the venue to check in.' }, 422);
    const { data: presence, error } = await db.rpc('linkup_session', {
      p_user: user.id,
      p_venue: venue.key,
      p_place: venue.canonical,
      p_minutes: body.minutes,
    });
    if (error) {
      if (error.message.includes('Leave your current venue'))
        return jsonResponse({ error: 'Leave your current venue first.' }, 409);
      throw error;
    }
    try {
      const proposedMatches = await introduce(db, user.id, presence.id, venue.key, eligibility.profile);
      return jsonResponse({ ok: true, presence, proposedMatches });
    } catch {
      return jsonResponse({ ok: true, presence, delayed: true });
    }
  } catch {
    return jsonResponse({ error: 'Could not confirm Link Up status. Refresh and try again.' }, 503);
  }
});
