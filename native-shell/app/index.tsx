import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ChevronDown } from 'lucide-react-native';
import {
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/src/components/brand-mark';
import { LegalLinks } from '@/src/components/legal-links';
import { LandingAuth } from '@/src/components/landing-auth';
import { PrimaryButton } from '@/src/components/primary-button';
import { useAuth } from '@/src/providers/auth-provider';
import { LocationPicker } from '@/src/components/location-picker';
import { isDark } from '@/src/theme/appearance';
import { useEchooLocation } from '@/src/providers/location-provider';
import { Colors, Fonts } from '@/src/theme/tokens';

export default function LandingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { auth, mode } = useLocalSearchParams<{ auth?: string; mode?: string }>();
  const { width, height } = useWindowDimensions();
  const { user, profile, ready, authFlow } = useAuth();
  const { location } = useEchooLocation();
  const [choosing, choose] = useState(false);
  const signedIn = !!user && !authFlow;
  const open = auth === 'open' && !signedIn;
  const size = Math.min(width * 0.135, 60);
  // Soho, London by Marcel Heil. https://unsplash.com/photos/j_PZJiA9gE4
  const canada = location.market?.country === 'CA' || !location.market;
  const cover = canada ? require('../assets/new-use1.jpg') : require('../assets/soho.jpg');

  return (
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar style={open && !isDark ? 'dark' : 'light'} />
      <LocationPicker visible={choosing} featuredOnly onClose={() => choose(false)} />
      <ScrollView
        key={open ? 'form' : 'welcome'}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom, 8) }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {open ? (
          <View style={[s.formHeading, { paddingTop: insets.top + 22 }]}>
            <Text style={s.formTitle}>Your account</Text>
          </View>
        ) : (
          <ImageBackground
            source={cover}
            style={{ flexGrow: 1, minHeight: Math.max(305, height * 0.51) }}
            imageStyle={s.photo}
          >
            <LinearGradient
              colors={['#0c0b10a6', '#08080a05', '#09080cdd']}
              locations={[0, 0.38, 1]}
              style={[s.hero, { paddingTop: insets.top + 14 }]}
            >
              <View style={s.brand}>
                <BrandMark size="small" />
                <Text style={s.wordmark}>Echoocity</Text>
              </View>
              <View>
                <Text accessibilityRole="header" style={[s.title, { fontSize: size, lineHeight: size * 1.08 }]}>
                  Your city,{'\n'}
                  <Text style={s.accent}>alive.</Text>
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose a city in Canada or the United Kingdom"
                  onPress={() => choose(true)}
                  style={({ pressed }) => [s.preview, pressed && s.pressed]}
                >
                  <Text style={s.previewText}>
                    {location.city} · {canada ? 'Canada' : 'UK'}
                  </Text>
                  <ChevronDown size={17} color="white" />
                </Pressable>
              </View>
            </LinearGradient>
          </ImageBackground>
        )}
        <View style={s.panel}>
          {signedIn ? (
            <PrimaryButton
              label="Continue"
              onPress={() => router.replace(profile?.completedAt ? '/(tabs)' : '/onboarding')}
            />
          ) : (
            <LandingAuth
              open={open}
              initialMode={mode === 'signup' ? 'signup' : 'signin'}
              onOpen={() => {
                if (ready) router.setParams({ auth: 'open' });
              }}
              onClose={() => router.setParams({ auth: '', mode: '' })}
            />
          )}
          <LegalLinks />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.background },
  photo: { backgroundColor: '#211d21' },
  hero: { flex: 1, justifyContent: 'space-between', gap: 56, paddingHorizontal: 26, paddingBottom: 48 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wordmark: { fontSize: 21, letterSpacing: -0.6, color: '#fff', fontFamily: Fonts.uiSemiBold },
  title: { fontFamily: Fonts.display, color: 'white', letterSpacing: -1.9 },
  accent: { fontFamily: Fonts.displayMediumItalic, color: '#ffdfbb' },
  preview: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 44,
    alignItems: 'center',
    marginTop: 8,
  },
  previewText: { flexShrink: 1, fontSize: 16, fontFamily: Fonts.uiSemiBold, color: 'white' },
  pressed: { opacity: 0.7 },
  panel: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 28,
    paddingTop: 24,
    marginTop: -22,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: Colors.background,
  },
  formHeading: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 28, paddingBottom: 16 },
  formTitle: { fontFamily: Fonts.uiSemiBold, fontSize: 31, letterSpacing: -1, color: Colors.ink },
});
