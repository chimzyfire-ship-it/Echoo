import { Redirect } from 'expo-router';
import { TourPressable, TourScrollView } from '@/src/components/first-use/walkthrough';
import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronDown, ChevronRight, Ellipsis, ShieldCheck } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddToCalendar } from '@/src/calendar/shared';
import { LocationPicker } from '@/src/components/location-picker';
import { Chat } from '@/src/linkup/chat';
import { VenueSheet } from '@/src/linkup/venue';
import { Avatar, Button, Coffee, s } from '@/src/linkup/ui';
import type { DiscoveryCard } from '@/src/models';
import { useAuth } from '@/src/providers/auth-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import {
  adult,
  block,
  checkIn,
  current,
  inbox,
  leave,
  left,
  refreshFailure,
  report,
  respond,
  resume,
  saveBirthday,
  type Connection,
} from '@/src/services/linkup';
import { cachePlace, getCachedPlace } from '@/src/services/place-cache';
import { Colors as C } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

const safety = () =>
  Alert.alert(
    'Your privacy',
    'Only check in where you are. Meet in a public area and keep personal details private. Use the ••• menu to block or report someone. Leaving stops new introductions. Mutual chats stay open until you end them or they expire.',
  );
const reasons: Record<string, string> = {
  shared_interests: 'Shared interests',
  shared_style: 'Similar events',
  shared_energy: 'Similar plans',
  shared_crowd: 'Similar social interests',
  same_energy: 'Similar pace',
  same_home_city: 'Same home city',
  same_budget: 'Similar budget',
};

export default function LinkUp() {
  return <Redirect href="/(tabs)" />;
}

// Kept unmounted while introductions and public profiles are disabled.
function LinkUpPreview() {
  const { user } = useAuth();
  return user ? <Hub key={user.id} owner={user.id} /> : null;
}
function Hub({ owner }: { owner: string }) {
  const [dob, birthday] = useState('');
  const { profile, refreshProfile } = useAuth(),
    { location } = useEchooLocation();
  const router = useRouter(),
    focused = useIsFocused(),
    insets = useSafeAreaInsets();
  const { venue, request } = useLocalSearchParams<{ venue?: string; request?: string }>();
  const consumed = useRef(''),
    locked = useRef(false);
  const [picker, pick] = useState<{ initial?: DiscoveryCard } | null>(null),
    [city, change] = useState(false);
  const [open, chat] = useState(''),
    [now, tick] = useState(Date.now),
    [notice, say] = useState(''),
    [error, fail] = useState(''),
    [busy, loading] = useState(false);
  const [tab, select] = useState<'meet' | 'chats' | null>(null);
  const snapshot = useQuery({
    queryKey: ['linkup-snapshot', owner],
    enabled: focused,
    queryFn: ({ signal }) => inbox(signal),
    refetchInterval: (query) => {
      const inbox = query.state.data;
      if (!focused || inbox?.enabled === false) return false;
      if (inbox?.introductionsPaused && !inbox.presence && !inbox.items.length) return false;
      return 20000;
    },
    retry: (count, error) => count === 0 && refreshFailure(error).retry,
    gcTime: 0,
  });
  const { data } = snapshot;
  const { presence, intros, chats } = current(data, now);
  const selected = chats.find((c) => c.matchId === open);
  const active = tab || (!intros.length && chats.length ? 'chats' : 'meet');
  const ready = !!(profile?.completedAt && profile.photoUrl && profile.bio?.trim() && adult(profile.dob));
  const available = !snapshot.isError && ready && data?.enabled && !data.introductionsPaused && data.mode === 'active' && !presence;
  useEffect(() => {
    if (!focused) return;
    tick(Date.now());
    const timer = setInterval(() => tick(Date.now()), 10000);
    return () => clearInterval(timer);
  }, [focused]);
  useEffect(() => {
    if (!focused || !available || !request || !venue || consumed.current === request) return;
    consumed.current = request;
    const initial = getCachedPlace(venue);
    pick({ initial: initial || undefined });
  }, [focused, available, venue, request]);
  async function run(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    loading(true);
    fail('');
    say('');
    try {
      await work();
      void triggerHaptic.selection();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Please try again.';
      if (open) Alert.alert('Could not finish', message);
      else fail(message);
    } finally {
      await snapshot.refetch();
      tick(Date.now());
      locked.current = false;
      loading(false);
    }
  }
  function join(place: DiscoveryCard, minutes: number) {
    void run(async () => {
      const result = await checkIn(place, minutes);
      cachePlace(place);
      pick(null);
      select('meet');
      if (result.delayed) say('Checked in. Introductions are delayed.');
    });
  }
  function options(item: Connection) {
    const name = item.peer.displayName;
    function submit(reason: string) {
      void run(async () => {
        await report(item.matchId, reason);
        chat('');
        say(reason === 'harassment' ? 'Report sent and member blocked.' : 'Report sent. Thank you.');
      });
    }
    Alert.alert(name, 'Manage this connection', [
      {
        text: 'Report',
        onPress: () =>
          Alert.alert('Report connection', 'Harassment reports also block this member.', [
            { text: 'Harassment', onPress: () => submit('harassment') },
            { text: 'Spam or other', onPress: () => submit('other') },
            { text: 'Cancel', style: 'cancel' },
          ]),
      },
      {
        text: 'Block',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Block ' + name + '?', 'This ends your connection and prevents future matches.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Block',
              style: 'destructive',
              onPress: () =>
                void run(async () => {
                  await block(item.peer.userId);
                  chat('');
                  say('Member blocked.');
                }),
            },
          ]),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }
  function respondTo(item: Connection, choice: 'accepted' | 'declined' | 'end') {
    void run(async () => {
      const result = await respond(item.matchId, choice);
      if (result.status === 'accepted') {
        select('chats');
        chat(item.matchId);
      } else if (result.status === 'expired') say('This introduction has expired.');
      else if (result.status === 'pending') say('You said yes. Chat opens if they do too.');
      else if (choice === 'end') chat('');
    });
  }
  const initial = snapshot.isPending;
  const list = active === 'chats' ? chats : intros;
  const venueName = presence && (presence.placeName || getCachedPlace(presence.placeId)?.title || 'Your venue');
  return (
    <TourScrollView
      style={s.page}
      contentContainerStyle={[s.content, { paddingTop: insets.top + 12 }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          tintColor={C.peach}
          refreshing={snapshot.isRefetching && !busy && snapshot.isError}
          onRefresh={() => void snapshot.refetch()}
        />
      }
    >
      <View style={s.row}>
        <View style={s.copy}>
          <Text style={s.title}>Link Up</Text>
          {!presence && (
            <Pressable
              accessibilityRole="button"
              onPress={() => change(true)}
              style={[s.row, { minHeight: 40, gap: 6 }]}
            >
              <Text style={s.hint}>{location.city}</Text>
              <ChevronDown color={C.peach} size={16} />
            </Pressable>
          )}
        </View>
        <TourPressable
          accessibilityRole="button"
          accessibilityLabel="Privacy and safety"
          style={s.icon}
          onPress={safety}
        >
          <ShieldCheck color={C.peach} size={22} />
        </TourPressable>
      </View>
      {initial ? (
        <ActivityIndicator color={C.peach} />
      ) : snapshot.isError ? (
        <View style={s.panel}>
          <Text style={s.body}>{refreshFailure(snapshot.error).message}</Text>
          <Button
            label={snapshot.isFetching ? 'Refreshing…' : 'Retry'}
            disabled={snapshot.isFetching}
            onPress={() => void snapshot.refetch()}
          />
        </View>
      ) : null}
      {!!error && !picker && (
        <Text accessibilityLiveRegion="polite" style={s.error}>
          {error}
        </Text>
      )}
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={s.hint}>
          {notice}
        </Text>
      )}
      {data && !data.enabled ? (
        <View style={s.panel}>
          <Coffee />
          <Text style={s.name}>Link Up is currently unavailable</Text>
          <Button label="Check again" quiet onPress={() => void snapshot.refetch()} />
        </View>
      ) : data?.enabled ? (
        <>
          {presence ? (
            <LinearGradient colors={[C.mint, C.mintEnd]} style={s.hero}>
              <View style={s.row}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: C.success }} />
                <Text style={[s.hint, { color: C.success }]}>
                  {data.mode === 'active' ? 'Checked in' : 'Hidden'} · {left(presence.expiresAt, now)}
                </Text>
              </View>
              <Text style={s.name}>{venueName}</Text>
              <Text style={s.body}>Leaving stops introductions. Your mutual chats stay open.</Text>
              <Button
                label="Leave venue"
                disabled={busy}
                quiet
                onPress={() =>
                  void run(async () => {
                    await leave();
                    say('You’re no longer visible here.');
                    select(null);
                  })
                }
              />
            </LinearGradient>
          ) : data.introductionsPaused ? (
            <View style={s.panel}>
              <ShieldCheck size={28} color={C.success} />
              <Text style={s.name}>Meetups are on pause</Text>
              <Text style={s.body}>New introductions will open when identity verification is ready.</Text>
              <Button label="Explore places" onPress={() => router.push('/(tabs)/discover')} />
            </View>
          ) : !ready ? (
            <View style={s.panel}>
              <Text style={s.name}>Link Up is for adults</Text>
              <Text style={s.body}>
                A photo, short bio and date of birth are required. Your birthday stays private.
              </Text>
              {!profile?.bio?.trim() || !profile.photoUrl ? (
                <Button label="Complete profile" onPress={() => router.push({ pathname: '/onboarding', params: { edit: '1' } })} />
              ) : !profile.dob ? (
                <>
                  <TextInput
                    accessibilityLabel="Date of birth, year month day"
                    style={[s.input, { flex: 0 }]}
                    value={dob}
                    keyboardType="number-pad"
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={C.textMuted}
                    onChangeText={(v) =>
                      birthday(
                        v
                          .replace(/[^0-9]/g, '')
                          .slice(0, 8)
                          .replace(/^(\d{4})(\d)/, '$1-$2')
                          .replace(/^(\d{4}-\d{2})(\d)/, '$1-$2'),
                      )
                    }
                  />
                  {dob.length === 10 && !adult(dob) && (
                    <Text style={s.error}>Enter a valid date of birth. Link Up is available from age 18.</Text>
                  )}
                  <Button
                    label="Save date of birth"
                    disabled={!adult(dob) || busy}
                    onPress={() =>
                      void run(async () => {
                        await saveBirthday(owner, dob);
                        await refreshProfile();
                      })
                    }
                  />
                </>
              ) : null}
            </View>
          ) : data.mode !== 'active' ? (
            <View style={s.panel}>
              <Text style={s.name}>You’re invisible</Text>
              <Text style={s.body}>Resume to choose a venue. You stay private until you check in.</Text>
              <Button label="Resume Link Up" disabled={busy} onPress={() => void run(() => resume(owner))} />
            </View>
          ) : (
            <LinearGradient colors={[C.rose, C.roseEnd]} style={s.hero}>
              {!chats.length && <Coffee />}
              <Text style={[s.name, { fontSize: 24 }]}>Meet someone here</Text>
              <Text style={s.body}>
                Check in at a public place. We’ll introduce you to people here who share your interests.
              </Text>
              <Button
                label="Choose a venue"
                disabled={busy || snapshot.isError}
                onPress={() => {
                  fail('');
                  pick({});
                }}
              />
              <Text style={[s.body, { textAlign: 'center', fontSize: 13 }]}>
                Invisible until you check in · 18+
              </Text>
            </LinearGradient>
          )}
          {(!!presence || !!chats.length || !!intros.length) && (
            <>
              <View style={[s.row, { backgroundColor: C.glassPill, padding: 4, borderRadius: 20, gap: 2 }]}>
                {(['meet', 'chats'] as const).map((key) => (
                  <Pressable
                    key={key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: key === active }}
                    onPress={() => select(key)}
                    style={[s.pill, key === active && { backgroundColor: C.selected }]}
                  >
                    <Text style={s.action}>
                      {key === 'meet' ? 'Introductions' : 'Chats'} · {key === 'meet' ? intros.length : chats.length}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {!list.length && (
                <View style={{ gap: 6 }}>
                  <Text style={s.name}>
                    {active === 'chats'
                      ? 'No chats yet'
                      : presence
                        ? 'You’re all set'
                        : 'Choose a venue to meet people'}
                  </Text>
                  <Text style={s.body}>
                    {active === 'chats'
                      ? 'Chats open when you both say yes.'
                      : presence
                        ? 'We’ll show introductions here while you’re checked in.'
                        : 'You can still open existing chats.'}
                  </Text>
                </View>
              )}
              {list.map((item) => (
                <View key={item.matchId} style={s.panel}>
                  <View style={s.row}>
                    <Avatar item={item} />
                    <View style={s.copy}>
                      <Text style={s.name}>{item.peer.displayName}</Text>
                      <Text style={s.hint}>
                        {item.conversationId
                          ? 'Private chat'
                          : item.waiting
                            ? 'Waiting for a reply'
                            : 'Introduction'}{' '}
                        · {left(item.expiresAt, now)}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel={'Report or block ' + item.peer.displayName}
                      accessibilityRole="button"
                      style={s.icon}
                      onPress={() => options(item)}
                    >
                      <Ellipsis size={22} color={C.ink} />
                    </Pressable>
                  </View>
                  {item.conversationId ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        style={[s.row, s.line]}
                        onPress={() => chat(item.matchId)}
                      >
                        <Text style={[s.action, { flex: 1, textAlign: 'left', color: C.peach }]}>Open chat</Text>
                        <ChevronRight size={20} color={C.peach} />
                      </Pressable>
                      <View style={s.row}>
                        <AddToCalendar
                          compact
                          entry={{
                            id: '',
                            title: 'Link Up with ' + item.peer.displayName,
                            location: '',
                            kind: 'Link Up',
                            start: NaN,
                            minutes: 60,
                          }}
                        />
                        <View style={{ flex: 1 }} />
                        <Button
                          quiet
                          disabled={busy}
                          label="End chat"
                          onPress={() =>
                            Alert.alert('End this chat?', 'Neither of you can send more messages.', [
                              { text: 'Cancel', style: 'cancel' },
                              { text: 'End chat', style: 'destructive', onPress: () => respondTo(item, 'end') },
                            ])
                          }
                        />
                      </View>
                    </>
                  ) : (
                    <>
                      {!!item.peer.bio && <Text style={s.body}>{item.peer.bio}</Text>}
                      <Text style={s.hint}>
                        {item.reasonTags
                          .map((tag) => reasons[tag])
                          .filter(Boolean)
                          .slice(0, 2)
                          .join(' · ') || 'At the same venue'}
                      </Text>
                      <View style={s.row}>
                        <View style={s.copy}>
                          <Button
                            quiet
                            disabled={busy}
                            label={item.waiting ? 'Withdraw' : 'Pass'}
                            onPress={() => respondTo(item, 'declined')}
                          />
                        </View>
                        {!item.waiting && (
                          <View style={s.copy}>
                            <Button disabled={busy} label="Say yes" onPress={() => respondTo(item, 'accepted')} />
                          </View>
                        )}
                      </View>
                    </>
                  )}
                </View>
              ))}
            </>
          )}
        </>
      ) : null}
      <LocationPicker visible={city} onClose={() => change(false)} />
      {picker && (
        <VenueSheet
          initial={picker.initial}
          error={error}
          busy={busy}
          close={() => {
            if (!busy) {
              pick(null);
              fail('');
            }
          }}
          join={join}
        />
      )}
      {selected && focused && (
        <Chat
          key={selected.matchId}
          item={selected}
          owner={owner}
          now={now}
          options={() => options(selected)}
          close={() => chat('')}
        />
      )}
    </TourScrollView>
  );
}
