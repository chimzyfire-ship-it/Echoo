import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import {
  Award,
  Bell,
  Bookmark,
  CirclePlay,
  Footprints,
  MapPin,
  Moon,
  Pencil,
  RotateCcw,
  Route,
  SlidersHorizontal,
  Ticket,
  UserRound,
} from 'lucide-react-native';
import {
  Alert,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { AccountGroup, AccountRow } from '@/src/components/account-rows';
import { TourScrollView, useWalkthrough } from '@/src/components/first-use/walkthrough';
import { CityScoreSection } from '@/src/components/city-score-section';
import { useAuth } from '@/src/providers/auth-provider';
import { getMyTickets } from '@/src/services/api';
import { changeAppearance, isDark } from '@/src/theme/appearance';
import { Colors, Fonts } from '@/src/theme/tokens';

const transition = LinearTransition.duration(210);
const appear = FadeIn.duration(180);

export default function ProfileScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tour = useWalkthrough();
  const queryClient = useQueryClient();
  const { user, profile, refreshProfile } = useAuth();
  const portraitHeight = Math.max(320, Math.min(width * 0.93, 480));
  const [overPhoto, setOverPhoto] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const [badges, showBadges] = useState(false);
  const [tastes, showTastes] = useState(false);
  const tickets = useQuery({
    queryKey: ['my-tickets', user?.id],
    enabled: Boolean(user?.id),
    queryFn: ({ signal }) => getMyTickets(signal),
  });
  const displayName = profile?.displayName?.trim() || user?.email?.split('@')[0] || 'Member';
  const photo = profile?.photoUrl;
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
  const edit = () => router.push({ pathname: '/onboarding', params: { edit: '1' } });
  async function refresh() {
    setRefreshing(true);
    setFailedPhoto(undefined);
    try {
      await Promise.all([
        refreshProfile(),
        ...['my-tickets', 'city-scores'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key, user?.id] }),
        ),
      ]);
    } catch {
      Alert.alert('Couldn’t refresh your profile', 'Pull down to try again.');
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <View style={s.root}>
      {focused && <StatusBar style={overPhoto || isDark ? 'light' : 'dark'} />}
      <TourScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={s.content}
        scrollEventThrottle={80}
        onScroll={({ nativeEvent }) => setOverPhoto(nativeEvent.contentOffset.y < portraitHeight - insets.top)}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            progressViewOffset={insets.top}
            tintColor={Colors.peach}
          />
        }
      >
        <View style={[s.hero, { minHeight: portraitHeight, paddingTop: insets.top + 10 }]}>
          {photo && failedPhoto !== photo ? (
            <Image
              source={{ uri: photo }}
              onError={() => setFailedPhoto(photo)}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : (
            <LinearGradient colors={['#654735', '#39423a', '#1f2e30']} style={s.monogram}>
              <Text maxFontSizeMultiplier={1} style={s.initials}>
                {initials}
              </Text>
            </LinearGradient>
          )}
          <LinearGradient
            pointerEvents="none"
            colors={['#100d0a66', '#100d0a00', '#100d0a00', '#100d0ae8']}
            locations={[0, 0.22, 0.5, 1]}
            style={StyleSheet.absoluteFill}
          />
          <Pressable
            accessibilityRole="button"
            onPress={edit}
            style={({ pressed }) => [s.edit, pressed && { opacity: 0.7 }]}
          >
            <Pencil size={14} color="#fff" />
            <Text style={s.editLabel}>Edit profile</Text>
          </Pressable>
          <View style={s.identity}>
            <Text accessibilityRole="header" numberOfLines={2} style={s.name}>
              {displayName}
            </Text>
            <View style={s.meta}>
              {profile?.username ? <Text style={s.metaText}>@{profile.username}</Text> : null}
              {profile?.homeCity ? (
                <View style={s.city}>
                  <MapPin color="#fff" size={14} />
                  <Text numberOfLines={1} style={s.metaText}>
                    {profile.homeCity}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
        {profile?.bio?.trim() ? <Text style={s.bio}>{profile.bio.trim()}</Text> : null}
        <AccountGroup title="My activity">
          <AccountRow
            icon={Bookmark}
            tour="library"
            label="Saved & liked places"
            onPress={() => router.push('/library')}
          />
          <AccountRow
            icon={Ticket}
            label="My passes"
            hint={
              tickets.data?.length
                ? tickets.data.length + (tickets.data.length === 1 ? ' order' : ' orders')
                : undefined
            }
            onPress={() => router.push({ pathname: '/tickets', params: { tab: 'my_passes' } })}
          />
          <AccountRow
            icon={Footprints}
            tour="outings"
            label="Outings & recaps"
            onPress={() => router.push('/outing')}
          />
          <AccountRow icon={Award} label="City badges" expanded={badges} onPress={() => showBadges(!badges)} />
          {badges && (
            <Animated.View entering={appear}>
              <CityScoreSection key={user?.id} userId={user?.id} />
            </Animated.View>
          )}
        </AccountGroup>
        <Animated.View layout={transition}>
          <AccountGroup title="My plans">
            <AccountRow
              icon={RotateCcw}
              label="Last suggested plan"
              onPress={() => router.push({ pathname: '/planner', params: { quickPlan: 'resume' } })}
            />
            <AccountRow
              icon={Route}
              tour="memory"
              label="Planning memory & saved routes"
              onPress={() => router.push('/planning-memory')}
            />
            {profile && (
              <AccountRow
                icon={SlidersHorizontal}
                label="My preferences"
                expanded={tastes}
                onPress={() => showTastes(!tastes)}
              />
            )}
            {profile && tastes && (
              <Animated.View entering={appear} style={s.tastes}>
                <Taste label="Interests" values={profile.interests} />
                <Taste label="Plans" values={profile.eventStyles} />
                <Taste label="Budget" values={[profile.budget]} />
                <Taste label="Energy" values={[profile.energy]} />
                <Pressable accessibilityRole="button" style={s.editTastes} onPress={edit}>
                  <Text style={s.editTastesLabel}>Edit preferences</Text>
                </Pressable>
              </Animated.View>
            )}
          </AccountGroup>
        </Animated.View>
        <Animated.View layout={transition}>
          <AccountGroup title="Settings">
            <AccountRow
              icon={UserRound}
              tour="account"
              label="Account & help"
              hint="Subscriptions, privacy and sign out"
              onPress={() => router.push('/account')}
            />
            <AccountRow
              icon={Bell}
              tour="notifications"
              label="Notifications"
              onPress={() => router.push('/notifications')}
            />
            {Platform.OS !== 'web' && (
              <AccountRow
                icon={Moon}
                label="Dark mode"
                control={
                  <Switch
                    accessibilityLabel="Dark mode"
                    accessibilityHint="Restarts Echoo to apply the theme"
                    value={isDark}
                    onValueChange={() => {
                      void changeAppearance().catch(() =>
                        Alert.alert('Couldn’t switch appearance', 'Try again after reopening Echoo.'),
                      );
                    }}
                  />
                }
              />
            )}
            <AccountRow icon={CirclePlay} label="Replay walkthrough" onPress={tour?.replay} />
          </AccountGroup>
        </Animated.View>
      </TourScrollView>
    </View>
  );
}

function Taste({ label, values }: { label: string; values: string[] }) {
  const value = values.filter(Boolean).join(' · ');
  return value ? (
    <View style={s.taste}>
      <Text style={s.tasteLabel}>{label}</Text>
      <Text style={s.tasteValue}>{value}</Text>
    </View>
  ) : null;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingBottom: 40,
    gap: 23,
  },
  hero: {
    justifyContent: 'space-between',
    overflow: 'hidden',
    marginHorizontal: -18,
    paddingHorizontal: 20,
    paddingBottom: 24,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    borderCurve: 'continuous',
    backgroundColor: '#31312c',
  },
  monogram: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 112, fontFamily: Fonts.display, color: '#f6d3b5aa', letterSpacing: -5 },
  edit: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#ffffff75',
    backgroundColor: '#17141288',
  },
  editLabel: { color: '#fff', fontFamily: Fonts.uiMedium, fontSize: 14 },
  identity: { gap: 5, paddingTop: 76 },
  name: { fontFamily: Fonts.display, fontSize: 33, color: '#fff', letterSpacing: -0.9 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 15, rowGap: 6 },
  city: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  metaText: { fontFamily: Fonts.ui, fontSize: 15, color: '#fff', flexShrink: 1 },
  bio: {
    paddingHorizontal: 4,
    fontFamily: Fonts.ui,
    fontSize: 16,
    lineHeight: 23,
    color: Colors.textSecondary,
  },
  tastes: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6, gap: 12 },
  taste: { flexDirection: 'row', gap: 12 },
  tasteLabel: { width: '30%', color: Colors.textSecondary, fontFamily: Fonts.ui, fontSize: 14 },
  tasteValue: { flex: 1, fontFamily: Fonts.uiMedium, color: Colors.ink, fontSize: 14 },
  editTastes: { minHeight: 44, justifyContent: 'center' },
  editTastesLabel: { color: Colors.peach, fontFamily: Fonts.uiSemiBold, fontSize: 15 },
});
