import { FirstUseWalkthrough, TourLayer, useWalkthrough } from '@/src/components/first-use/walkthrough';
import { PlanningNotificationRouter } from '@/src/components/planning-notification-router';
import { NotificationProvider } from '@/src/providers/notification-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Asset } from 'expo-asset';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import {
  useFonts,
  Fraunces_400Regular,
  Fraunces_500Medium,
  Fraunces_600SemiBold,
  Fraunces_700Bold,
  Fraunces_400Regular_Italic,
  Fraunces_500Medium_Italic,
  Fraunces_600SemiBold_Italic,
} from '@expo-google-fonts/fraunces';
import {
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
  Outfit_800ExtraBold,
} from '@expo-google-fonts/outfit';
import { ScreenLoading, ScreenMessage } from '@/src/components/screen-state';
import { PrimaryButton } from '@/src/components/primary-button';
import { adultBirthDate } from '@/src/services/auth';
import { AuthProvider, useAuth } from '@/src/providers/auth-provider';
import { SubscriptionProvider, useSubscription } from '@/src/providers/subscription-provider';
import { CultureProvider } from '@/src/providers/culture-provider';
import { LocationProvider } from '@/src/providers/location-provider';
import { SurpriseProvider } from '@/src/providers/surprise-provider';
import { Colors } from '@/src/theme/tokens';
import { isDark } from '@/src/theme/appearance';
import { connectQueryLifecycle } from '@/src/services/query-lifecycle';
import { retryRead } from '@/src/services/request';

function AppNavigator() {
  const { ready, authFlow, user, profile, profileError, refreshProfile, signOut } = useAuth();
  const onboarded = !!profile?.completedAt && adultBirthDate(profile.dob);
  const subscription = useSubscription();
  const router = useRouter();
  const segments = useSegments();
  const rootSegment = segments[0] ?? '';
  const memberRoute =
    rootSegment === '(tabs)' ||
    rootSegment === 'place' ||
    rootSegment === 'planner' ||
    rootSegment === 'outing' ||
    rootSegment === 'library' ||
    rootSegment === 'planning-memory' ||
    rootSegment === 'notifications' ||
    rootSegment === 'plan-map' ||
    rootSegment === 'weekend' ||
    rootSegment === 'calendar' ||
    rootSegment === 'tickets' ||
    rootSegment === 'cinema';

  useEffect(() => {
    if (!ready || authFlow) return;

    // Legal/account controls must remain reachable even without a subscription.
    if (rootSegment === 'legal' || (user && rootSegment === 'account')) return;
    if (user && onboarded) {
      if (subscription.ready && !subscription.error && !subscription.access?.active && rootSegment !== 'subscription' && rootSegment !== 'onboarding') router.replace('/subscription');
      return;
    }

    // If user is authenticated but hasn't finished onboarding:
    if (user && !onboarded && !profileError) {
      if (rootSegment !== 'onboarding') {
        router.replace('/onboarding');
      }
      return;
    }

    // If unauthenticated user tries to navigate into member routes:
    if (!user && (memberRoute || ['onboarding', 'subscription', 'account'].includes(rootSegment))) {
      router.replace('/');
    }
  }, [authFlow, memberRoute, onboarded, profileError, ready, rootSegment, router, user, subscription.ready, subscription.error, subscription.access?.active]);

  if (!ready && !authFlow) {
    return (
      <View style={styles.loading}>
        <ScreenLoading label="Opening Echoo." />
      </View>
    );
  }

  if (profileError && !authFlow) {
    return <View style={styles.loading}>
      <ScreenMessage title="Could not open your profile" body={profileError} action={<>
        <PrimaryButton label="Try again" onPress={() => { void refreshProfile().catch(() => {}); }} />
        <PrimaryButton label="Sign out" variant="quiet" onPress={() => { void signOut().catch(() => {}); }} />
      </>} />
    </View>;
  }

  if (user && onboarded && rootSegment !== 'legal' && rootSegment !== 'account' && subscription.error) {
    return <ScreenMessage title="Could not verify access" body={subscription.error} action={<>
      <PrimaryButton label="Try again" onPress={() => { void subscription.refresh(); }} />
      <PrimaryButton label="Sign out" variant="quiet" onPress={() => { void signOut(); }} />
    </>} />;
  }

  const isProtectedUnauthenticated = !user && (memberRoute || ['onboarding', 'subscription', 'account'].includes(rootSegment));
  const isAwaitingSubscription = Boolean(user && onboarded && memberRoute && (!subscription.ready || !subscription.access?.active));
  const isAwaitingOnboarding = Boolean(user && !onboarded && !profileError && (memberRoute || rootSegment === 'subscription'));
  const shouldCover = isProtectedUnauthenticated || isAwaitingSubscription || isAwaitingOnboarding;

  return (
    <View style={styles.root}>
      <StatusBar style={isDark || !rootSegment ? 'light' : 'dark'} />
      <FirstUseWalkthrough
        member={ready && !authFlow && onboarded && subscription.access?.active &&
          (memberRoute || rootSegment === 'account') ? user?.id : undefined}
        start={memberRoute}
      >
        <MemberStack />
      </FirstUseWalkthrough>
      {shouldCover ? (
        <View pointerEvents="auto" style={[StyleSheet.absoluteFill, styles.loading]}>
          <ScreenLoading label="Opening Echoo." />
        </View>
      ) : null}
    </View>
  );
}

function MemberStack() {
  const tour = useWalkthrough();
  return (
      <Stack
        screenLayout={({ route, children }) =>
          ['index', 'auth', 'onboarding', 'subscription', 'legal'].includes(route.name)
            ? <>{children}</>
            : <TourLayer name={route.name}>{children}</TourLayer>
        }
        screenOptions={{
          ...(tour?.step ? { gestureEnabled: false } : {}),
          headerShown: false,
          animation: 'fade',
          contentStyle: { backgroundColor: Colors.background },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="auth" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="subscription" options={{ gestureEnabled: false }} />
        <Stack.Screen name="legal" options={{ presentation: 'modal' }} />
        <Stack.Screen name="account" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="place/[id]" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="outing" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="planner" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="library" options={{presentation:"modal"}} />
        <Stack.Screen name="planning-memory" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="notifications" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="plan-map" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="weekend" />
        <Stack.Screen name="calendar" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', contentStyle: { backgroundColor: Colors.background } }} />
        <Stack.Screen name="tickets" options={{ presentation: 'card', animation: 'slide_from_right' }} />
        <Stack.Screen name="cinema" options={{ presentation: 'card', animation: 'slide_from_right' }} />
      </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_400Regular,
    Fraunces_500Medium,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    Fraunces_400Regular_Italic,
    Fraunces_500Medium_Italic,
    Fraunces_600SemiBold_Italic,
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
    Outfit_800ExtraBold,
  });

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          mutations: { retry: false, networkMode: 'always' },
          queries: {
            retry: retryRead,
            // Offline reads finish with a useful error; don't leave a paused spinner.
            networkMode: 'always',
            staleTime: 60_000,
            refetchOnReconnect: true,
            refetchOnWindowFocus: true,
          },
        },
      })
  );

  useEffect(connectQueryLifecycle, []);

  useEffect(() => {
    void Asset.loadAsync([
      require('@/assets/new-use1.jpg'),
      require('@/assets/echoo-brand-symbol.png'),
      require('@/assets/moods/go-out.jpg'),
      require('@/assets/moods/watch.jpg'),
      require('@/assets/moods/eat.jpg'),
      require('@/assets/moods/surprise.jpg'),
    ]).catch(() => {});
  }, []);

  if (!fontsLoaded && !fontError) {
    return (
      <View style={styles.loading}>
        <ScreenLoading label="Opening Echoo." />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <SubscriptionProvider>
            <LocationProvider>
              <CultureProvider>
                <SurpriseProvider>
                  <NotificationProvider>
                    <PlanningNotificationRouter />
                    <AppNavigator />
                  </NotificationProvider>
                </SurpriseProvider>
              </CultureProvider>
            </LocationProvider>
            </SubscriptionProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loading: {
    flex: 1,
    backgroundColor: Colors.background,
  },
});
