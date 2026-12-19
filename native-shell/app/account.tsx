import { TourPressable, TourScrollView } from '@/src/components/first-use/walkthrough';
import { clearOutings } from '@/src/services/outing-run';
import React, { useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/providers/auth-provider';
import { useSubscription } from '@/src/providers/subscription-provider';
import { AccountGroup, AccountRow } from '@/src/components/account-rows';
import {
  ArrowLeft,
  BookOpen,
  CreditCard,
  ExternalLink,
  FileText,
  LogOut,
  Mail,
  ShieldCheck,
  Trash2,
  LifeBuoy,
} from 'lucide-react-native';
import { edgeRequest } from '@/src/services/api';
import { appleDeletionCode } from '@/src/services/apple-auth';
import { Colors, Fonts } from '@/src/theme/tokens';

export default function AccountScreen() {
  const { user, signOut } = useAuth(),
    { access, ready, error } = useSubscription();
  const router = useRouter(),
    insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const fail = (error: unknown) =>
    Alert.alert('Could not complete action', error instanceof Error ? error.message : 'Please try again.');
  async function deleteAccount() {
    setBusy(true);
    try {
      let appleAuthorizationCode: string | null = null;
      if (user?.identities?.some((identity) => identity.provider === 'apple')) {
        appleAuthorizationCode = await appleDeletionCode();
        if (!appleAuthorizationCode) return;
      }
      await edgeRequest('mobile-account-delete', { body: { appleAuthorizationCode }, timeoutMs: 60000 });
      if (user) await clearOutings(user.id).catch(() => undefined);
      await signOut();
      router.replace('/');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }
  const playStore = access?.store === 'play_store' || (!access?.store && Platform.OS === 'android');
  const storeLink = playStore
    ? 'https://play.google.com/store/account/subscriptions'
    : 'https://apps.apple.com/account/subscriptions';
  const openLink = (url: string) => {
    void Linking.openURL(url).catch(fail);
  };
  function membership() {
    if (!ready) return 'Checking your plan…';
    if (!access?.active) return error ? 'Couldn’t check your plan' : 'No active subscription';
    if (access.source === 'founder') return 'Permanent full access · No subscription required';
    if (access.source === 'subscription') {
      const plan = access.plan === 'city_all_access' ? 'City All-Access' : 'City Pass';
      return plan + ' · ' + access.routesUsed + ' of ' + access.routeLimit + ' routes used this month';
    }
    return (
      'Private ' +
      access.source +
      ' access' +
      (access.expiresAt ? ' · Until ' + new Date(access.expiresAt).toLocaleDateString() : '')
    );
  }

  function confirmDelete() {
    Alert.alert(
      'Permanently delete your account?',
      'This removes your profile, linked app data and any founder or tester access. You can’t undo this. Cancel any store subscription separately to stop renewals.',
      [
        { text: 'Keep account', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: () => {
            void deleteAccount();
          },
        },
      ],
    );
  }

  return (
    <TourScrollView
      contentContainerStyle={[s.content, { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 28 }]}
      style={s.root}
      showsVerticalScrollIndicator={false}
    >
      <View style={s.header}>
        <TourPressable
          tour="account-back"
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={s.back}
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace(access?.active ? '/(tabs)/profile' : '/subscription')
          }
        >
          <ArrowLeft color={Colors.peach} size={20} />
          <Text style={s.backText}>Back</Text>
        </TourPressable>
        <Text accessibilityRole="header" style={s.title}>
          Account &amp; help
        </Text>
        {!!user?.email && (
          <Text selectable style={s.body}>
            {user.email}
          </Text>
        )}
      </View>
      <AccountGroup title="Membership">
        <AccountRow
          icon={CreditCard}
          label="Plans & restore purchases"
          hint={membership()}
          onPress={() => router.push('/subscription')}
        />
        <AccountRow
          icon={ExternalLink}
          label="Manage subscription"
          hint={playStore ? 'Open Google Play' : 'Open the App Store'}
          onPress={() => openLink(storeLink)}
        />
      </AccountGroup>
      <AccountGroup title="Privacy & support">
        <AccountRow
          icon={ShieldCheck}
          label="Privacy choices"
          onPress={() => router.push({ pathname: '/onboarding', params: { edit: '1' } })}
        />
        <AccountRow
          icon={Mail}
          label="Request or correct my data"
          onPress={() => openLink('mailto:privacy@echoocity.com?subject=My%20privacy%20request')}
        />
        <AccountRow
          icon={FileText}
          label="Privacy Policy"
          onPress={() => router.push({ pathname: '/legal', params: { document: 'privacy' } })}
        />
        <AccountRow
          icon={BookOpen}
          label="Terms of Service"
          onPress={() => router.push({ pathname: '/legal', params: { document: 'terms' } })}
        />
        <AccountRow
          icon={LifeBuoy}
          label="Contact support"
          hint="privacy@echoocity.com"
          onPress={() => openLink('mailto:privacy@echoocity.com')}
        />
      </AccountGroup>
      <AccountGroup>
        <AccountRow
          icon={LogOut}
          label="Sign out"
          disabled={busy}
          onPress={() => {
            void signOut()
              .then(() => router.replace('/'))
              .catch(fail);
          }}
        />
      </AccountGroup>
      <AccountGroup>
        <AccountRow
          icon={Trash2}
          label={busy ? 'Deleting account…' : 'Delete my account'}
          danger
          disabled={busy}
          hint="Permanently removes your data. Cancel your store subscription separately to stop renewals."
          onPress={confirmDelete}
        />
      </AccountGroup>
    </TourScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 18, gap: 24, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { paddingHorizontal: 4, gap: 5 },
  back: { flexDirection: 'row', gap: 6, alignSelf: 'flex-start', minHeight: 44, alignItems: 'center' },
  backText: { fontFamily: Fonts.uiMedium, fontSize: 16, color: Colors.peach },
  title: { fontFamily: Fonts.display, color: Colors.ink, fontSize: 32, letterSpacing: -0.8 },
  body: { fontFamily: Fonts.ui, fontSize: 15, color: Colors.textSecondary, lineHeight: 21 },
});
