import { useRouter } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import { appleSignInAvailable, signInWithApple } from '@/src/services/apple-auth';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { isDark } from '@/src/theme/appearance';

import { PrimaryButton } from '@/src/components/primary-button';
import { TextField } from '@/src/components/text-field';
import { useAuth } from '@/src/providers/auth-provider';
import { adultBirthDate, isValidUsername, normalizeUsername, signInWithLogin } from '@/src/services/auth';
import { supabase } from '@/src/services/supabase';
import { googleSetupLimitation, signInWithGoogle } from '@/src/services/google-auth';
import { Colors, Fonts, Spacing } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

type Mode = 'signin' | 'signup';

export function LandingAuth({
  open,
  initialMode = 'signin',
  onOpen,
  onClose,
}: {
  open: boolean;
  initialMode?: Mode;
  onOpen: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [ageAction, setAgeAction] = useState<'apple' | 'google' | 'signup' | null>(null);
  const [dob, setDob] = useState('');
  const { setSignupDate, refreshProfile, beginAuthFlow, endAuthFlow } = useAuth();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [login, setLogin] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [hasConsent, setHasConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [appleBusy, setAppleBusy] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    let active = true;
    void appleSignInAvailable().then((available) => {
      if (active) setAppleAvailable(available);
    });
    return () => {
      active = false;
    };
  }, []);

  async function appleSignIn() {
    if (pending.current) return;
    pending.current = true;
    resetFeedback();
    setBusy(true);
    setAppleBusy(true);
    beginAuthFlow();
    try {
      if ((await signInWithApple()) === 'cancelled') return;
      const nextProfile = await refreshProfile();
      router.replace(nextProfile?.completedAt ? '/(tabs)' : '/onboarding');
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Could not sign in with Apple.');
    } finally {
      endAuthFlow();
      pending.current = false;
      setBusy(false);
      setAppleBusy(false);
    }
  }

  async function googleSignIn() {
    if (pending.current) return;
    pending.current = true;
    resetFeedback();
    setBusy(true);
    beginAuthFlow();
    setGoogleBusy(true);
    try {
      const result = await signInWithGoogle();
      if (result === 'cancelled') {
        setMessage('Google sign-in cancelled. You can try again or use email.');
        return;
      }
      const nextProfile = await refreshProfile();
      router.replace(nextProfile?.completedAt ? '/(tabs)' : '/onboarding');
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Could not sign in with Google.');
    } finally {
      endAuthFlow();
      pending.current = false;
      setBusy(false);
      setGoogleBusy(false);
    }
  }

  function resetFeedback() {
    setError(null);
    setMessage(null);
  }

  async function signIn() {
    if (pending.current) return;
    resetFeedback();
    if (!login.trim() || !password) {
      setError('Enter your username or email and password.');
      return;
    }
    pending.current = true;
    setBusy(true);
    beginAuthFlow();
    try {
      await signInWithLogin(login, password);
      const nextProfile = await refreshProfile();
      router.replace(nextProfile?.completedAt ? '/(tabs)' : '/onboarding');
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Could not sign in.');
    } finally {
      endAuthFlow();
      pending.current = false;
      setBusy(false);
    }
  }

  async function sendSignupCode() {
    if (pending.current) return;
    resetFeedback();
    const cleanUsername = normalizeUsername(username);
    if (!isValidUsername(cleanUsername) || cleanUsername !== username.trim()) {
      setError('Use 3-24 lowercase letters, numbers, or underscores for your username.');
      return;
    }
    if (!displayName.trim() || !email.trim()) {
      setError('Add your name and email to create an account.');
      return;
    }
    if (password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }
    if (!hasConsent) {
      setError('Agree to the Privacy Policy and Terms of Service to create an account.');
      return;
    }

    if (!adultBirthDate(dob)) { setAgeAction('signup'); return; }
    setSignupDate(dob);
    pending.current = true;
    setBusy(true);
    beginAuthFlow();
    try {
      if (codeSent) {
        const { error: resendError } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
        if (resendError) throw resendError;
        setMessage('A new verification code has been sent.');
        return;
      }
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { display_name: displayName.trim(), username: cleanUsername },
        },
      });
      if (signUpError) throw signUpError;
      if (data.session) {
        const nextProfile = await refreshProfile();
        router.replace(nextProfile?.completedAt ? '/(tabs)' : '/onboarding');
        return;
      }
      setCodeSent(true);
      setMessage(null);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Echoo could not send a verification code.');
    } finally {
      endAuthFlow();
      pending.current = false;
      setBusy(false);
    }
  }

  async function verifyCode() {
    if (pending.current) return;
    resetFeedback();
    if (!code.trim()) {
      setError('Enter the verification code from your email.');
      return;
    }
    pending.current = true;
    setBusy(true);
    beginAuthFlow();
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: 'signup',
      });
      if (verifyError) throw verifyError;
      const nextProfile = await refreshProfile();
      router.replace(nextProfile?.completedAt ? '/(tabs)' : '/onboarding');
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'That code is invalid or expired.');
    } finally {
      endAuthFlow();
      pending.current = false;
      setBusy(false);
    }
  }

  if (ageAction) return (
    <View style={styles.form}>
      <Text style={styles.message}>Echoocity is for adults aged 18 and over. We use your date of birth to check eligibility.</Text>
      <TextField label="Date of birth" value={dob} placeholder="YYYY-MM-DD" maxLength={10}
        onChangeText={text => { setDob(text); setError(null); }} />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <PrimaryButton label="Continue" onPress={() => {
        if (!adultBirthDate(dob)) {
          setError('Enter a valid date in YYYY-MM-DD format. You must be at least 18.');
          return;
        }
        setSignupDate(dob);
        setAgeAction(null);
        if (ageAction === 'signup') void sendSignupCode();
        else if (ageAction === 'apple') void appleSignIn();
        else void googleSignIn();
      }} />
      <PrimaryButton label="Back" variant="quiet" onPress={() => { resetFeedback(); setAgeAction(null); }} />
    </View>
  );

  function GoogleBrandMark() {
    return (
      <View style={styles.googleMarkCrop}>
        {/* Crop the G from Google's official @3x light-theme button asset. */}
        <Image
          accessible={false}
          resizeMode="stretch"
          source={require('../../assets/google-signin-light-source.png')}
          style={styles.googleMarkSource}
        />
      </View>
    );
  }

  return (
    <View style={styles.content}>
      {!open && appleAvailable ? (
        <View
          style={styles.appleButtonWrap}
          pointerEvents={busy ? 'none' : 'auto'}
          accessibilityState={{ busy, disabled: busy }}
        >
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={
              isDark
                ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            }
            cornerRadius={14}
            style={styles.appleButton}
            onPress={() => {
              setAgeAction('apple');
            }}
          />
          {appleBusy ? (
            <View style={styles.appleLoadingOverlay} pointerEvents="none">
              <ActivityIndicator size="small" color="#000000" />
              <Text style={styles.appleLoadingText}>Connecting to Apple...</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {!open && !googleSetupLimitation ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={googleBusy ? 'Connecting to Google' : 'Continue with Google'}
          accessibilityState={{
            disabled: busy || Boolean(googleSetupLimitation),
            busy: googleBusy,
          }}
          onPress={() => {
            void triggerHaptic.light();
            setAgeAction('google');
          }}
          style={({ pressed }) => [
            styles.googleButton,
            (busy || Boolean(googleSetupLimitation)) && styles.buttonDisabled,
            pressed && !busy && !googleSetupLimitation && styles.actionPressed,
          ]}
          disabled={busy || Boolean(googleSetupLimitation)}
        >
          {googleBusy ? (
            <View style={styles.googleButtonInner}>
              <ActivityIndicator size="small" color="#1F1F1F" />
              <Text style={styles.googleButtonText}>Connecting to Google...</Text>
            </View>
          ) : (
            <View style={styles.googleButtonInner}>
              <GoogleBrandMark />
              <Text style={styles.googleButtonText}>Continue with Google</Text>
            </View>
          )}
        </Pressable>
      ) : null}
      {!open ? (
        <PrimaryButton label="Continue with email" onPress={onOpen} variant="outline" pill={false} disabled={busy} />
      ) : (
        <>
          <View style={styles.switcher}>
            {(['signin', 'signup'] as const).map((option) => (
              <Pressable
                key={option}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === option }}
                disabled={busy}
                onPress={() => {
                  setMode(option);
                  setCodeSent(false);
                  resetFeedback();
                }}
                style={[styles.tab, mode === option && styles.tabActive]}
              >
                <Text style={[styles.tabText, mode === option && styles.tabTextActive]}>
                  {option === 'signin' ? 'Sign in' : 'Create account'}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.form} pointerEvents={busy ? 'none' : 'auto'}>
            {mode === 'signin' ? (
              <>
                <TextField
                  label="Username or email"
                  value={login}
                  onChangeText={setLogin}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="yourname or you@email.com"
                  returnKeyType="next"
                />
                <TextField
                  label="Password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  placeholder="Your password"
                  returnKeyType="go"
                  onSubmitEditing={signIn}
                />
                <PrimaryButton label="Sign in" onPress={signIn} loading={busy} />
              </>
            ) : (
              <>
                {!codeSent && (
                  <>
                    <TextField
                      label="Name"
                      editable={!codeSent}
                      value={displayName}
                      onChangeText={setDisplayName}
                      placeholder="Your name"
                      autoCapitalize="words"
                    />
                    <TextField
                      label="Username"
                      editable={!codeSent}
                      value={username}
                      onChangeText={(value) => setUsername(normalizeUsername(value))}
                      autoCapitalize="none"
                      autoCorrect={false}
                      placeholder="Choose a username"
                      hint="3-24 lowercase letters, numbers, or underscores"
                    />
                    <TextField
                      label="Email"
                      editable={!codeSent}
                      value={email}
                      onChangeText={setEmail}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="email"
                      keyboardType="email-address"
                      placeholder="you@email.com"
                    />
                    <TextField
                      label="Password"
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry
                      autoCapitalize="none"
                      placeholder="At least 8 characters"
                      editable={!codeSent}
                      hint="Use a password with at least 8 characters."
                    />
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: hasConsent }}
                      onPress={() => setHasConsent((current) => !current)}
                      style={styles.consent}
                    >
                      <View style={[styles.checkbox, hasConsent && styles.checkboxChecked]}>
                        {hasConsent ? <Text style={styles.check}>✓</Text> : null}
                      </View>
                      <Text style={styles.consentText}>I agree to Echoo’s Privacy Policy and Terms of Service.</Text>
                    </Pressable>
                  </>
                )}
                {codeSent ? (
                  <>
                    <Text style={styles.consentText}>Enter the code sent to {email.trim()}.</Text>
                    <TextField
                      label="Verification code"
                      value={code}
                      autoComplete="one-time-code"
                      onChangeText={setCode}
                      keyboardType="number-pad"
                      placeholder="Code from your email"
                    />
                    <PrimaryButton label="Verify and continue" onPress={verifyCode} loading={busy} />
                    <PrimaryButton
                      label="Change email"
                      onPress={() => {
                        setCodeSent(false);
                        setCode('');
                        resetFeedback();
                      }}
                      variant="quiet"
                      disabled={busy}
                    />
                    <PrimaryButton label="Send a new code" onPress={sendSignupCode} variant="quiet" disabled={busy} />
                  </>
                ) : (
                  <PrimaryButton label="Send verification code" onPress={sendSignupCode} loading={busy} />
                )}
              </>
            )}
          </View>
          <PrimaryButton label="Other sign-in options" onPress={onClose} variant="quiet" disabled={busy} />
        </>
      )}
      {error ? (
        <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {message ? (
        <Text selectable accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 10,
  },
  switcher: {
    flexDirection: 'row',
    gap: 5,
    borderRadius: 14,
    borderCurve: 'continuous',
    padding: 4,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tab: {
    flex: 1,
    minHeight: 42,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
  },
  tabActive: {
    backgroundColor: Colors.surfaceElevated,
  },
  tabText: {
    color: Colors.textMuted,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 14,
    fontWeight: '600',
  },
  tabTextActive: {
    color: Colors.ink,
  },
  form: {
    gap: Spacing.md,
  },
  consent: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    paddingVertical: 4,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: Colors.cardAccent,
    borderColor: Colors.cardAccentBorder,
  },
  check: {
    color: Colors.inkDark,
    fontWeight: '900',
    fontSize: 14,
  },
  consentText: {
    flex: 1,
    color: Colors.textSecondary,
    fontFamily: Fonts.ui,
    fontSize: 12,
    lineHeight: 18,
  },
  error: {
    color: Colors.error,
    fontFamily: Fonts.ui,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    padding: 12,
    fontSize: 13,
    lineHeight: 19,
  },
  message: {
    color: Colors.peachLight,
    fontFamily: Fonts.ui,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.peachBorder,
    backgroundColor: Colors.peachSubtle,
    padding: 12,
    fontSize: 13,
    lineHeight: 19,
  },
  appleButtonWrap: {
    position: 'relative',
    width: '100%',
    height: 46,
  },
  appleButton: {
    width: '100%',
    height: 46,
  },
  appleLoadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  appleLoadingText: {
    color: '#000000',
    fontFamily: Fonts.uiSemiBold,
    fontSize: 15,
  },
  googleButton: {
    width: '100%',
    minHeight: 46,
    borderWidth: 1,
    borderColor: '#747775',
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleButtonText: {
    color: '#1F1F1F',
    fontFamily: Fonts.uiMedium,
    fontSize: 15,
    lineHeight: 20,
  },
  googleMarkCrop: {
    width: 20,
    height: 20,
    overflow: 'hidden',
  },
  googleMarkSource: {
    position: 'absolute',
    left: -16,
    top: -12,
    width: 188,
    height: 44,
  },
  actionPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
