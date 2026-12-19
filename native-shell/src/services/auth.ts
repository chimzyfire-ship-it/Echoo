import type { User } from '@supabase/supabase-js';

import type { EchooProfile, OnboardingDraft } from '@/src/models';
import { supabase } from '@/src/services/supabase';

type ProfileRow = Record<string, unknown>;

export type PickedImage = {
  uri: string;
  mimeType?: string | null;
};

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];

const budget = (value: unknown): EchooProfile['budget'] =>
  value === '$$' || value === '$$$' ? value : '$';

const energy = (value: unknown): EchooProfile['energy'] =>
  value === 'hype' || value === 'curious' ? value : 'chill';

const tone = (value: unknown): EchooProfile['tone'] =>
  value === 'detailed' ? 'detailed' : 'direct';

export const normalizeUsername = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '')
    .slice(0, 24);

export const isValidUsername = (value: string) =>
  /^[a-z0-9_]{3,24}$/.test(value) && value === normalizeUsername(value);

export async function signInWithLogin(login: string, password: string) {
  const value = login.trim();
  const invalid = 'Invalid username or password.';
  if (value.includes('@')) {
    const { error } = await supabase.auth.signInWithPassword({ email: value, password });
    if (error) throw new Error(invalid);
    return;
  }
  const username = normalizeUsername(value);
  if (!isValidUsername(username)) throw new Error(invalid);
  const { data, error } = await supabase.functions.invoke('username-login', {
    body: { username, password },
  });
  if (error?.context?.status === 429) throw new Error('Too many attempts. Try again later.');
  if (error?.context?.status === 401) throw new Error(invalid);
  const session = data?.session;
  if (error || !session?.access_token || !session.refresh_token) {
    throw new Error('Username sign-in is temporarily unavailable. Try your email.');
  }
  const result = await supabase.auth.setSession(session);
  if (result.error) throw new Error('Please sign in again.');
}

export const mapProfile = (row: ProfileRow, user: User): EchooProfile => ({
  userId: text(row.user_id) || user.id,
  username: text(row.username),
  displayName:
    text(row.display_name) ||
    text(user.user_metadata?.display_name) ||
    text(user.user_metadata?.full_name) ||
    text(user.user_metadata?.name) ||
    user.email?.split('@')[0] ||
    'Member',
  email: text(row.email) || user.email || '',
  bio: text(row.bio),
  photoUrl: null,
  photoPath: photoObjectPath(text(row.profile_photo_url), user.id),
  aiConsent: (row.mobile_choices as ProfileRow | null)?.ai === true,
  homeCity: text(row.home_city) || 'Greater Toronto Area',
  interests: strings(row.interests),
  eventStyles: strings(row.event_styles),
  audiences: strings(row.audiences),
  motivations: strings(row.motivations),
  budget: budget(row.budget),
  energy: energy(row.energy),
  tone: tone(row.tone),
  gender: text(row.gender) || 'Prefer not to say',
  dob: /^\d{4}-\d{2}-\d{2}$/.test(text(row.date_of_birth)) ? text(row.date_of_birth) : null,
  nationalities: strings(row.nationalities),
  cityIntelConsent: !!(row.metadata as ProfileRow | null)?.city_intel_consent_at,
  weekendConsent: !!(row.metadata as ProfileRow | null)?.casl_push_consent_at,
  completedAt: text(row.completed_at) || null,
  linkUpStatus: text(row.linkup_status) || null,
});

export const defaultOnboardingDraft = (user: User, profile?: EchooProfile | null): OnboardingDraft => {
  const metaName =
    text(user.user_metadata?.display_name) ||
    text(user.user_metadata?.full_name) ||
    text(user.user_metadata?.name);
  const emailPrefix =
    user.email && !user.email.endsWith('@privaterelay.appleid.com')
      ? user.email.split('@')[0]
      : '';
  // The signup trigger can seed the username into display_name.
  const displayName = (!profile?.completedAt && metaName) || profile?.displayName || emailPrefix || '';
  const defaultUsername =
    profile?.username ||
    normalizeUsername(text(user.user_metadata?.username) || metaName || emailPrefix || '');

  return {
    displayName,
    username: defaultUsername,
    bio: profile?.bio || '',
    city: profile?.homeCity || 'Toronto',
    interests: profile?.interests || [],
    eventStyles: profile?.eventStyles || [],
    audiences: profile?.audiences || [],
    motivations: profile?.motivations || [],
    budget: profile?.budget || '$$',
    energy: profile?.energy || 'curious',
    tone: profile?.tone || 'direct',
    gender: profile?.gender || 'Prefer not to say',
    dob: profile?.dob || '',
    nationalities: profile?.nationalities || [],
    aiConsent: profile?.aiConsent === true,
    hasPipedaConsent: !!profile?.completedAt,
    cityIntelConsent: profile?.cityIntelConsent ? 'yes' : 'no',
    caslPushConsent: profile?.weekendConsent ? 'yes' : 'no',
  };
};

export async function loadProfile(user: User, signal?: AbortSignal): Promise<EchooProfile | null> {
  const { data, error } = await supabase
    .from('user_onboarding_profiles')
    .select('*')
    .eq('user_id', user.id)
    .abortSignal(signal ?? new AbortController().signal)
    .maybeSingle();

  if (error) throw error;
  return data ? privateProfile(data, user) : null;
}

// Never render arbitrary profile URLs or write temporary signed URLs to a profile.
function photoObjectPath(value: string, userId: string) {
  const path = value.split('?')[0].split('/profile-photos/').pop() ?? '';
  return ['jpg', 'png', 'webp'].some(ext => path === userId + '/avatar.' + ext) ? path : null;
}

async function privateProfile(row: ProfileRow, user: User) {
  const profile = mapProfile(row, user);
  if (profile.photoPath) {
    try {
      const { data } = await supabase.storage.from('profile-photos').createSignedUrl(profile.photoPath, 3600);
      profile.photoUrl = data?.signedUrl ?? null;
    } catch { /* A photo failure must not block sign-in or account deletion. */ }
  }
  return profile;
}

export async function uploadProfilePhoto(image: PickedImage, userId: string): Promise<string> {
  const mimeType = image.mimeType || 'image/jpeg';
  const extension =
    mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const file = await fetch(image.uri);
  if (!file.ok) throw new Error('Echoo could not read that photo. Choose another image and try again.');

  const { error } = await supabase.storage
    .from('profile-photos')
    .upload(`${userId}/avatar.${extension}`, await file.arrayBuffer(), {
      upsert: true,
      contentType: mimeType,
    });
  if (error) throw new Error('Photo upload failed. Choose a smaller JPEG or PNG, or continue without a new photo.');

  return `${userId}/avatar.${extension}`;
}

export async function saveOnboardingProfile(
  user: User,
  draft: OnboardingDraft,
  photoUrl: string | null,
  previous?: EchooProfile | null,
): Promise<EchooProfile> {
  const username = normalizeUsername(draft.username);
  if (!isValidUsername(username)) {
    throw new Error('Choose a username with 3-24 lowercase letters, numbers, or underscores.');
  }
  if (!draft.displayName.trim() || !draft.hasPipedaConsent) {
    throw new Error('Add your name and accept the terms to continue.');
  }
  if (draft.bio.trim().length > 80) {
    throw new Error('Keep your one-liner bio to 80 characters.');
  }
  if (draft.cityIntelConsent === null || draft.caslPushConsent === null) {
    throw new Error('Answer both consent questions to finish your profile.');
  }

  const now = new Date().toISOString();
  if (!adultBirthDate(draft.dob)) throw new Error('You must be 18 or older to use Echoocity.');
  const payload = {
    user_id: user.id,
    username,
    display_name: draft.displayName.trim(),
    email: user.email || '',
    interests: draft.interests,
    event_styles: draft.eventStyles,
    audiences: draft.audiences,
    motivations: draft.motivations,
    budget: draft.budget,
    energy: draft.energy,
    home_city: draft.city,
    tone: draft.tone,
    gender: draft.gender || 'Prefer not to say',
    nationalities: draft.nationalities.slice(0, 8),
    nationality_disclosed_at: draft.nationalities.length > 0 ? now : null,
    date_of_birth: /^\d{4}-\d{2}-\d{2}$/.test(draft.dob) ? draft.dob : null,
    profile_photo_url: photoObjectPath(photoUrl ?? '', user.id),
    mobile_choices: {
      ai: draft.aiConsent === true,
      research: draft.cityIntelConsent === 'yes',
      weekend: draft.caslPushConsent === 'yes',
    },
    bio: draft.bio.trim(),
    profile_version: 1,
    completed_at: previous?.completedAt || now,
    personality_signals: {
      interests: draft.interests,
      eventStyles: draft.eventStyles,
      audiences: draft.audiences,
      motivations: draft.motivations,
      budget: draft.budget,
      energy: draft.energy,
      tone: draft.tone,
      nationalities: draft.nationalities,
    },
    // An edit must preserve the original consent record and any other metadata.
    ...(previous?.completedAt ? {} : { metadata: {
      source: 'native_onboarding',
      pipeda_consent_at: now,
      city_intel_consent_at: draft.cityIntelConsent === 'yes' ? now : null,
      casl_push_consent_at: draft.caslPushConsent === 'yes' ? now : null,
    } }),
  };

  const table = supabase.from('user_onboarding_profiles');
  const write = previous?.userId === user.id
    ? table.update(payload).eq('user_id', user.id)
    : table.upsert(payload, { onConflict: 'user_id' });
  const { data, error } = await write
    .select('*')
    .single();
  if (error) throw profileSaveError(error);
  return privateProfile(data, user);
}


export function adultBirthDate(value?: string | null, today = new Date()) {
  if (!value || !validBirthDate(value)) return false;
  const cutoff = String(today.getUTCFullYear() - 18) + today.toISOString().slice(4, 10);
  return value <= cutoff;
}

export function validBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value &&
    value >= '1900-01-01' && date.getTime() <= Date.now();
}

export function profileSaveError(error: unknown): Error {
  const code = (error as { code?: string } | null)?.code;
  if (code === '23505') return new Error('That username is taken. Choose another one.');
  if (code === '42501' || code === 'PGRST301') return new Error('Your session needs refreshing. Sign in again to save.');
  if (code === '22007' || code === '22008') return new Error('Check your date of birth.');
  if (code === '23514') return new Error('Check your profile details and try saving again.');
  if (error instanceof Error && !code) return error;
  const reference = code && /^[A-Z0-9]{5,12}$/.test(code) ? ' (' + code + ')' : '';
  return new Error('Couldn’t save your changes. Check your connection and try again.' + reference);
}
