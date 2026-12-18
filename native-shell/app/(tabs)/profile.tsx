import { TourPressable, TourScrollView, useWalkthrough } from '@/src/components/first-use/walkthrough';
import { changeAppearance, isDark } from '@/src/theme/appearance';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Tabs, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Bookmark, ChevronRight, LogOut, Ticket, Pencil, RefreshCw, CirclePlay } from 'lucide-react-native';
import { Alert, Image, Platform, Switch, Pressable, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/src/components/primary-button';
import { CityScoreSection } from '@/src/components/city-score-section';
import { useAuth } from '@/src/providers/auth-provider';
import { getMyTickets } from '@/src/services/api';
import { Colors, Fonts } from '@/src/theme/tokens';

const formatDate = (value: string | null) => {
  if (!value) return null;
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
};

export default function ProfileScreen() {
  const router = useRouter();
  const tour = useWalkthrough();
  const queryClient = useQueryClient();
  const { user, profile, signOut, refreshProfile } = useAuth();

  const tickets = useQuery({
    queryKey: ['my-tickets', user?.id],
    enabled: Boolean(user?.id),
    queryFn: ({ signal }) => getMyTickets(signal),
  });

  const displayName = profile?.displayName ?? user?.email?.split('@')[0] ?? 'Member';

  return (
    <View style={styles.root}>
    <Tabs.Screen options={{ headerStyle: { backgroundColor: Colors.background } }} />
    <TourScrollView
      style={styles.root}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.profileHero}>
        {profile?.photoUrl ? (
          <Image source={{ uri: profile.photoUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={styles.coverFallback}>
            <Text style={styles.coverInitial}>{displayName.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(10, 10, 9, 0.02)', 'rgba(10, 10, 9, 0.22)', 'rgba(10, 10, 9, 0.92)']}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.profileHeroCopy}>
          <Text style={styles.profileName} numberOfLines={2}>
            {displayName}
          </Text>
          {profile?.username ? <Text style={styles.profileHandle}>@{profile.username}</Text> : null}
          <View style={styles.profileHeroMetaRow}>
            <Text style={styles.profileMeta} numberOfLines={1}>
              {profile?.homeCity ?? 'Greater Toronto Area'}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit profile" onPress={() => router.push({ pathname: '/onboarding', params: { edit: '1' } })} style={styles.editButton}>
              <Pencil size={14} color={'#FFE8D1'} />
              <Text style={styles.editLabel}>Edit profile</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {profile?.bio ? (
        <View style={styles.bioCard}>
          <Text style={styles.bioText}>{profile.bio}</Text>
        </View>
      ) : null}

      {profile && (profile.interests.length || profile.eventStyles.length) ? (
        <View style={styles.tasteCard}>
          <Text style={styles.sectionLabel}>YOUR KIND OF PLANS</Text>
          <View style={styles.tasteGrid}>
            <TasteRow label="Into" values={profile.interests} />
            <TasteRow label="Plans" values={profile.eventStyles} />
            <TasteRow label="Budget" values={[profile.budget]} />
            <TasteRow label="Energy" values={[profile.energy]} />
          </View>

        </View>
      ) : null}

      <TourPressable tour="library" accessibilityRole="button" onPress={() => router.push('/library')} style={styles.accountRow}>
        <Bookmark size={18} color={Colors.peach}/><Text style={styles.accountLabel}>Saved &amp; liked places</Text><ChevronRight size={18} color={Colors.peach}/>
      </TourPressable>
      <TourPressable tour="memory" accessibilityRole="button" onPress={() => router.push('/planning-memory')} style={styles.accountRow}>
        <Pencil size={18} color={Colors.peach}/><Text style={styles.accountLabel}>Planning memory & saved routes</Text><ChevronRight size={18} color={Colors.peach}/>
      </TourPressable>

      <CityScoreSection key={user?.id || 'guest'} userId={user?.id} />
      <TourPressable tour="notifications" accessibilityRole="button" onPress={() => router.push('/notifications')} style={styles.accountRow}>
        <Text style={styles.accountLabel}>Notifications</Text><ChevronRight size={18} color={Colors.peach}/>
      </TourPressable>

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <View style={styles.sectionHeadCopy}>
            <Text style={styles.sectionTitle}>My passes</Text>
            <Text style={styles.sectionSub}>
              {tickets.data ? `${tickets.data.length} confirmed order${tickets.data.length === 1 ? '' : 's'}` : 'Loading orders…'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/tickets')}
            style={styles.ticketsHubBtn}
          >
            <Text style={styles.ticketsHubText}>Tickets Hub</Text>
            <ChevronRight size={13} color={Colors.peach} />
          </Pressable>
        </View>

        {tickets.isLoading ? (
          <Text style={styles.pendingNote}>Checking Echoo ticketing for your orders.</Text>
        ) : tickets.isError ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Tickets could not load</Text>
            <Text style={styles.emptyBody}>
              {tickets.error instanceof Error ? tickets.error.message : 'Try again in a moment.'}
            </Text>
            <PrimaryButton label="Try again" onPress={() => tickets.refetch()} />
          </View>
        ) : tickets.data?.length ? (
          <View style={styles.ticketList}>
            {tickets.data.map((ticket) => (
              <Pressable
                key={ticket.id}
                accessibilityRole="button"
                onPress={() => router.push('/tickets')}
                style={styles.ticketCard}
              >
                {ticket.imageUrl ? (
                  <Image source={{ uri: ticket.imageUrl }} style={{ width: 58, height: 58, borderRadius: 12 }} resizeMode="cover" />
                ) : (
                  <View style={styles.ticketImageFallback}>
                    <Ticket size={18} color={Colors.peach} />
                  </View>
                )}
                <View style={styles.ticketCopy}>
                  <Text style={styles.ticketTitle} numberOfLines={2}>
                    {ticket.eventTitle || 'Echoo event'}
                  </Text>
                  <Text style={styles.ticketMeta} numberOfLines={1}>
                    {ticket.venueName}
                    {ticket.city ? ` · ${ticket.city}` : ''}
                  </Text>
                  <Text style={styles.ticketMeta}>
                    {formatDate(ticket.startsAt) ?? 'Date TBD'}
                    {ticket.tierName ? ` · ${ticket.tierName}` : ''}
                  </Text>
                </View>
                <ChevronRight size={16} color={Colors.textMuted} />
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No passes yet</Text>
            <Text style={styles.emptyBody}>
              Your next night out starts here. Reserved tickets will appear in this space.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/(tabs)/discover', params: { intent: 'events' } })} style={styles.browseLink}><Text style={styles.browseLabel}>Find an event</Text><ChevronRight size={16} color={Colors.peach} /></Pressable>
          </View>
        )}
      </View>

      <View style={styles.signOutRow}>
        <Text style={styles.sectionLabel}>ACCOUNT</Text>
        {Platform.OS !== 'web' && (
          <View style={styles.accountRow}>
            <Text style={styles.accountLabel}>Dark mode</Text>
            <Switch
              accessibilityLabel="Dark mode"
              accessibilityHint="Restarts Echoo to apply the theme"
              value={isDark}
              onValueChange={() => {
                void changeAppearance().catch(() => Alert.alert('Couldn’t switch appearance', 'Try again after reopening Echoo.'));
              }}
            />
          </View>
        )}
        <TourPressable tour="account" accessibilityRole="button" onPress={() => router.push('/account')} style={styles.accountRow}>
          <Text style={styles.accountLabel}>Subscription, account & help</Text><ChevronRight size={16} color={Colors.textMuted} />
        </TourPressable>
        <Pressable accessibilityRole="button" onPress={tour?.replay} style={({ pressed }) => [styles.accountRow, pressed && styles.pressed]}>
          <CirclePlay size={18} color={Colors.peach} />
          <Text style={styles.accountLabel}>Replay walkthrough</Text>
          <ChevronRight size={16} color={Colors.textMuted} />
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => { void refreshProfile().then(() => queryClient.invalidateQueries({ queryKey: ['my-tickets'] })); }} style={({ pressed }) => [styles.accountRow, pressed && styles.pressed]}>
          <RefreshCw size={17} color={Colors.textMuted} /><Text style={styles.accountLabel}>Refresh profile</Text><ChevronRight size={16} color={Colors.textMuted} />
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => { void signOut().then(() => router.replace('/')).catch(error => Alert.alert('Could not sign out', error instanceof Error ? error.message : 'Please try again.')); }} style={({ pressed }) => [styles.accountRow, pressed && styles.pressed]}>
          <LogOut size={17} color={Colors.error} /><Text style={[styles.accountLabel, { color: Colors.error }]}>Sign out</Text><ChevronRight size={16} color={Colors.textMuted} />
        </Pressable>
      </View>
    </TourScrollView>
    </View>
  );
}

function TasteRow({ label, values }: { label: string; values: string[] }) {
  if (!values.length) return null;
  return (
    <View style={styles.tasteRow}>
      <Text style={styles.tasteLabel}>{label}</Text>
      <Text style={styles.tasteValue} numberOfLines={2}>
        {values.join(' · ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 36, gap: 26 },
  profileHero: { height: 300, marginHorizontal: -24, marginTop: -12, marginBottom: -12, paddingHorizontal: 24, paddingBottom: 22, justifyContent: 'flex-end', overflow: 'hidden', borderBottomLeftRadius: 26, borderBottomRightRadius: 26, backgroundColor: '#282820' },
  coverFallback: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#33392b' },
  coverInitial: { color: 'rgba(247, 213, 178, 0.45)', fontFamily: Fonts.display, fontSize: 160 },
  profileHeroCopy: { gap: 4 },
  profileName: { color: 'white', fontFamily: Fonts.display, fontSize: 31, lineHeight: 36, letterSpacing: -0.6 },
  profileHandle: { color: '#cbb694', fontFamily: Fonts.uiMedium, fontSize: 13 },
  profileHeroMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 6 },
  profileMeta: { flex: 1, color: '#e0ddd4', fontFamily: Fonts.ui, fontSize: 12 },
  editButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, borderWidth: 1, borderColor: Colors.borderLight, borderRadius: 22, backgroundColor: 'rgba(18, 17, 15, 0.38)' },
  editLabel: { fontFamily: Fonts.uiMedium, fontSize: 12, color: '#FFE8D1' },
  bioCard: { paddingHorizontal: 20, marginTop: -10 },
  bioText: { color: Colors.textSecondary, fontFamily: Fonts.ui, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  tasteCard: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: Colors.border, paddingVertical: 22, gap: 18 },
  sectionLabel: { color: Colors.textMuted, fontFamily: Fonts.uiSemiBold, fontSize: 10, letterSpacing: 1.6 },
  tasteGrid: { gap: 14 },
  tasteRow: { flexDirection: 'row', gap: 18, alignItems: 'flex-start' },
  tasteLabel: { width: 58, color: Colors.textMuted, fontFamily: Fonts.ui, fontSize: 13, lineHeight: 20 },
  tasteValue: { flex: 1, color: Colors.ink, fontFamily: Fonts.uiMedium, fontSize: 14, lineHeight: 20, textTransform: 'capitalize' },
  section: { gap: 16 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionHeadCopy: { gap: 4 },
  sectionTitle: { color: Colors.ink, fontFamily: Fonts.display, fontSize: 25, letterSpacing: -0.5 },
  sectionSub: { color: Colors.textMuted, fontFamily: Fonts.ui, fontSize: 12 },
  ticketsHubBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(231, 201, 142, 0.3)',
    backgroundColor: 'rgba(231, 201, 142, 0.08)',
  },
  ticketsHubText: {
    fontFamily: Fonts.uiMedium,
    fontSize: 12,
    color: Colors.peach,
  },
  pendingNote: { color: Colors.textSecondary, fontFamily: Fonts.ui, fontSize: 13 },
  ticketList: { gap: 12 },
  ticketCard: { flexDirection: 'row', gap: 14, borderRadius: 16, backgroundColor: Colors.surface, padding: 16 },
  ticketImageFallback: { width: 58, height: 58, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.peachSubtle },
  ticketCopy: { flex: 1, minWidth: 0, gap: 4 },
  ticketTitle: { color: Colors.ink, fontFamily: Fonts.uiSemiBold, fontSize: 14, lineHeight: 19 },
  ticketMeta: { color: Colors.textSecondary, fontFamily: Fonts.ui, fontSize: 12, lineHeight: 17 },
  emptyCard: { borderRadius: 18, backgroundColor: Colors.surface, padding: 21, gap: 8 },
  emptyTitle: { color: Colors.ink, fontFamily: Fonts.display, fontSize: 21 },
  emptyBody: { color: Colors.textSecondary, fontFamily: Fonts.ui, fontSize: 13, lineHeight: 20 },
  browseLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  browseLabel: { fontFamily: Fonts.uiSemiBold, fontSize: 13, color: Colors.peach },
  signOutRow: { gap: 0, paddingTop: 4 },
  accountRow: { flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 54, borderBottomWidth: 1, borderBottomColor: Colors.border },
  accountLabel: { flex: 1, fontFamily: Fonts.uiMedium, fontSize: 14, color: Colors.ink },
  pressed: { opacity: 0.65 },
});
