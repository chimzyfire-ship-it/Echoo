import * as ImagePicker from 'expo-image-picker';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronDown, ChevronLeft, ChevronRight, MapPin } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChoiceChip } from '@/src/components/choice-chip';
import { LegalLinks } from '@/src/components/legal-links';
import { LocationPicker } from '@/src/components/location-picker';
import { PrimaryButton } from '@/src/components/primary-button';
import { TextField } from '@/src/components/text-field';
import { useAuth } from '@/src/providers/auth-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { useSubscription } from '@/src/providers/subscription-provider';
import {
  defaultOnboardingDraft,
  isValidUsername,
  normalizeUsername,
  profileSaveError,
  saveOnboardingProfile,
  uploadProfilePhoto,
  adultBirthDate,
  type PickedImage,
} from '@/src/services/auth';
import { Colors as C, Fonts } from '@/src/theme/tokens';

const interests = [
  'Food',
  'Coffee',
  'Live music',
  'Art',
  'Outdoors',
  'Nightlife',
  'Theatre',
  'Cinema',
  'Museums',
  'Sport',
  'Markets',
  'Comedy',
  'Wellness',
  'Family',
  'Hidden gems',
];
const steps = ['Profile', 'Your taste', 'Privacy'];

function Toggle({
  label,
  detail,
  value,
  onChange,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={s.row}>
      <View style={s.copy}>
        <Text style={s.label}>{label}</Text>
        {detail ? <Text style={s.detail}>{detail}</Text> : null}
      </View>
      <Switch accessibilityLabel={label} accessibilityHint={detail} value={value} onValueChange={onChange} />
    </View>
  );
}

export default function OnboardingScreen() {
  const { user, profile, ready } = useAuth();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  if (!ready || !user) return null;
  if (profile?.completedAt && adultBirthDate(profile.dob) && edit !== '1') return <Redirect href="/(tabs)" />;
  return <Setup key={user.id} />;
}

function Setup() {
  const router = useRouter();
  const { user, profile, signupDate, signOut, acceptSavedProfile } = useAuth();
  const { location } = useEchooLocation();
  const subscription = useSubscription();
  const insets = useSafeAreaInsets();
  const editing = !!profile?.completedAt && adultBirthDate(profile.dob);
  const [draft, set] = useState(() => ({ ...defaultOnboardingDraft(user!, profile), dob: profile?.dob || signupDate || '' }));
  const [step, move] = useState(0);
  const [photo, pick] = useState<PickedImage | null>(null);
  const [showPicker, showCity] = useState(false);
  const [details, expand] = useState(false);
  const [preferences, more] = useState(false);
  const [cultures, setCultures] = useState(draft.nationalities.join(', '));
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const saving = useRef(false);
  const [changedCity, changeCity] = useState(false);
  const city = editing && !changedCity ? draft.city : location.city;
  const photoUri = photo?.uri || profile?.photoUrl;
  const title = [editing ? 'Edit profile' : 'Welcome to Echoo', 'What do you enjoy?', 'Your choices'][step];

  function go(index: number) {
    Keyboard.dismiss();
    fail('');
    move(index);
  }

  async function choosePhoto() {
    fail('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) pick(result.assets[0]);
    } catch {
      fail('Couldn’t open your photos. Try again or add one later.');
    }
  }

  async function proceed() {
    if (!user || saving.current) return;
    Keyboard.dismiss();
    fail('');
    if (!draft.displayName.trim() || !isValidUsername(draft.username) || !adultBirthDate(draft.dob)) {
      move(0);
      if (!draft.displayName.trim()) return fail('Enter your name.');
      if (!isValidUsername(draft.username))
        return fail('Use 3–24 letters, numbers or underscores for your username.');
      return fail('Enter a valid birth date in YYYY-MM-DD format. Echoocity is for adults 18 and over.');
    }
    if (!editing && step < 2) return go(step + 1);
    if (!draft.hasPipedaConsent) return fail('Please accept the terms and privacy policy to continue.');
    saving.current = true;
    setBusy(true);
    try {
      const url = photo ? await uploadProfilePhoto(photo, user.id) : (profile?.photoPath ?? null);
      const saved = await saveOnboardingProfile(
        user,
        {
          ...draft,
          city,
          interests: custom.trim() ? Array.from(new Set([...draft.interests, custom.trim()])) : draft.interests,
          nationalities: cultures
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean)
            .slice(0, 8),
        },
        url,
        profile
      );
      if (!acceptSavedProfile(saved)) return;
      if (editing && router.canGoBack()) router.back();
      else router.replace('/(tabs)');
    } catch (reason) {
      const message = profileSaveError(reason).message;
      if (/username|photo|birth date/i.test(message)) move(0);
      fail(message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function chips(key: 'interests' | 'eventStyles' | 'audiences' | 'motivations', options: string[]) {
    const selected = draft[key];
    return (
      <View style={s.chips}>
        {Array.from(new Set([...options, ...selected])).map((value) => (
          <ChoiceChip
            key={value}
            label={value}
            selected={selected.includes(value)}
            onPress={() =>
              set({
                ...draft,
                [key]: selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value],
              })
            }
          />
        ))}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[s.screen, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={s.bar}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={s.back}
          onPress={() => (editing ? router.back() : step ? go(step - 1) : void signOut())}
        >
          {!editing && step > 0 && <ChevronLeft size={18} color={C.ink} />}
          <Text style={s.detail}>{editing ? 'Cancel' : step ? 'Back' : 'Sign out'}</Text>
        </Pressable>
        {editing ? (
          <Pressable accessibilityRole="button" disabled={busy} style={s.back} onPress={() => go(step ? 0 : 1)}>
            <Text style={s.link}>{step ? 'Profile' : 'Edit interests'}</Text>
          </Pressable>
        ) : (
          <Text style={s.detail}>
            {steps[step]} · {step + 1} of 3
          </Text>
        )}
      </View>
      {!editing && (
        <View style={s.progress}>
          <View style={[s.fill, { width: (((step + 1) * 100) / 3 + '%') as `${number}%` }]} />
        </View>
      )}
      <ScrollView
        key={step}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={s.body}
        showsVerticalScrollIndicator={false}
      >
        <Text accessibilityRole="header" style={s.title}>
          {title}
        </Text>
        {step === 0 && (
          <>
            <Pressable accessibilityRole="button" onPress={() => showCity(true)} style={[s.row, s.card]}>
              <MapPin size={20} color={C.peach} />
              <View style={s.copy}>
                <Text style={s.detail}>Starting city</Text>
                <Text style={s.label}>{editing && !changedCity ? city : location.label}</Text>
              </View>
              <ChevronRight size={18} color={C.textSecondary} />
            </Pressable>
            <TextField
              label="Name"
              value={draft.displayName}
              onChangeText={(displayName) => set({ ...draft, displayName })}
              autoComplete="name"
              placeholder="Your name"
              maxLength={80}
            />
            <TextField
              label="Username"
              value={draft.username}
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={(v) => set({ ...draft, username: normalizeUsername(v) })}
              placeholder="Choose a username"
            />
            <Pressable accessibilityRole="button" onPress={choosePhoto} style={s.back}>
              {photoUri ? <Image source={{ uri: photoUri }} style={s.avatar} /> : null}
              <Text style={s.link}>{photoUri ? 'Change photo' : 'Add a photo (optional)'}</Text>
            </Pressable>
            {photo && (
              <Pressable
                accessibilityRole="button"
                style={s.back}
                onPress={() => {
                  pick(null);
                  fail('');
                }}
              >
                <Text style={s.detail}>Undo photo change</Text>
              </Pressable>
            )}
            <TextField label="Date of birth · 18+ required" value={draft.dob} maxLength={10}
              onChangeText={(dob) => set({ ...draft, dob })} placeholder="YYYY-MM-DD" />
            <Text style={s.detail}>Your birth date is private. We use it to check eligibility.</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: details }}
              style={s.row}
              onPress={() => expand(!details)}
            >
              <Text style={s.label}>More about you (optional)</Text>
              <ChevronDown size={18} color={C.ink} />
            </Pressable>
            {details && (
              <>
                <TextField
                  label="Bio"
                  maxLength={80}
                  value={draft.bio}
                  onChangeText={(bio) => set({ ...draft, bio })}
                />
                <TextField label="Gender" value={draft.gender} onChangeText={(gender) => set({ ...draft, gender })} />
                <TextField
                  label="Cultural background"
                  value={cultures}
                  onChangeText={setCultures}
                  placeholder="Up to eight, separated by commas"
                />
              </>
            )}
          </>
        )}
        {step === 1 && (
          <>
            <Text style={s.detail}>
              Pick any favourites. You can explore everything in {city} and change these later.
            </Text>
            {chips('interests', interests)}
            <Text style={s.label}>Usual budget</Text>
            <View style={s.chips}>
              {(['$', '$$', '$$$'] as const).map((budget, i) => (
                <ChoiceChip
                  key={budget}
                  label={['Low cost', 'Moderate', 'Treat myself'][i]}
                  selected={draft.budget === budget}
                  onPress={() => set({ ...draft, budget })}
                />
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: preferences }}
              style={s.row}
              onPress={() => more(!preferences)}
            >
              <Text style={s.link}>Fine-tune my suggestions</Text>
              <ChevronDown size={18} color={C.peach} />
            </Pressable>
            {preferences && (
              <>
                <TextField
                  label="Add another interest"
                  placeholder="Type an interest and press Done"
                  value={custom}
                  onChangeText={setCustom}
                  maxLength={48}
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    if (custom.trim())
                      set({ ...draft, interests: Array.from(new Set([...draft.interests, custom.trim()])) });
                    setCustom('');
                  }}
                />
                <Text style={s.label}>Pace</Text>
                <View style={s.chips}>
                  {(['chill', 'curious', 'hype'] as const).map((energy, i) => (
                    <ChoiceChip
                      key={energy}
                      label={['Relaxed', 'Curious', 'Lively'][i]}
                      selected={draft.energy === energy}
                      onPress={() => set({ ...draft, energy })}
                    />
                  ))}
                </View>
                <Text style={s.label}>Events</Text>
                {chips('eventStyles', ['Small gatherings', 'Big events', 'Quiet events', 'Food & drinks', 'Talks'])}
                <Text style={s.label}>Company</Text>
                {chips('audiences', ['People my age', 'Students', 'Professionals', 'Other parents', 'Other expats'])}
                <Text style={s.label}>Goals</Text>
                {chips('motivations', [
                  'Meet new people',
                  'Try new things',
                  'Find a date',
                  'Get more active',
                  'Learn something new',
                ])}
                <Toggle
                  label="Detailed itineraries"
                  value={draft.tone === 'detailed'}
                  onChange={(v) => set({ ...draft, tone: v ? 'detailed' : 'direct' })}
                />
              </>
            )}
          </>
        )}
        {(step === 2 || (editing && step === 0)) && (
          <>
            <Text style={s.detail}>
              These choices are optional. You can change them in Edit profile. Search and manual planning work without AI.
            </Text>
            <View style={[s.card, { gap: 20 }]}>
              <Toggle
                label="AI planning with Google Gemini"
                detail="Send my messages, city, preferences, current plan and up to ten previous exchanges to Google Gemini when I request AI help. Avoid sending sensitive information."
                value={draft.aiConsent}
                onChange={(aiConsent) => set({ ...draft, aiConsent })}
              />
              <Toggle
                label="Weekend plans"
                detail="Receive a weekly suggestion by push notification. Unsubscribe anytime."
                value={draft.caslPushConsent === 'yes'}
                onChange={(v) => set({ ...draft, caslPushConsent: v ? 'yes' : 'no' })}
              />
              <Toggle
                label="City research"
                detail="Include my anonymised check-ins in aggregate city reports."
                value={draft.cityIntelConsent === 'yes'}
                onChange={(v) => set({ ...draft, cityIntelConsent: v ? 'yes' : 'no' })}
              />
            </View>
            <Toggle
              label="I agree to the Terms of Service and Privacy Policy."
              value={draft.hasPipedaConsent}
              onChange={(hasPipedaConsent) => set({ ...draft, hasPipedaConsent })}
            />
            <LegalLinks />
          </>
        )}
      </ScrollView>
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {error ? (
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.error}>
            {error}
          </Text>
        ) : null}
        <PrimaryButton
          label={editing ? 'Save changes' : step === 2 ? 'Finish setup' : 'Continue'}
          loading={busy}
          onPress={proceed}
        />
      </View>
      <LocationPicker
        visible={showPicker}
        featuredOnly={!subscription.access?.active}
        onSelected={() => changeCity(true)}
        onClose={() => showCity(false)}
      />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background, width: '100%', maxWidth: 680, alignSelf: 'center' },
  bar: {
    paddingHorizontal: 22,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 52,
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  progress: { marginHorizontal: 22, height: 3, backgroundColor: C.border, borderRadius: 2 },
  fill: { backgroundColor: C.peach, height: 3, borderRadius: 2 },
  body: { paddingHorizontal: 22, paddingVertical: 24, gap: 18 },
  title: { color: C.ink, fontFamily: Fonts.uiSemiBold, fontSize: 32, letterSpacing: -1 },
  label: { color: C.ink, fontFamily: Fonts.uiSemiBold, fontSize: 16, flexShrink: 1 },
  detail: { color: C.textSecondary, fontFamily: Fonts.ui, fontSize: 15, lineHeight: 21 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, minHeight: 44 },
  copy: { flex: 1, gap: 4 },
  link: { color: C.peach, fontFamily: Fonts.uiSemiBold, fontSize: 15 },
  card: {
    backgroundColor: C.card,
    borderRadius: 20,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderLight,
  },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  footer: { paddingHorizontal: 22, paddingTop: 10, gap: 10 },
  error: { color: C.error, fontFamily: Fonts.uiMedium, fontSize: 15 },
});
