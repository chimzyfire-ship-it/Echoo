import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { WebView } from 'react-native-webview';
import * as Orientation from 'expo-screen-orientation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import type { MovieItem } from '@/src/models';
import { TRAILER_ORIGIN, trailerDocument, trailerError, trailerId } from '@/src/services/trailer';
import { Fonts } from '@/src/theme/tokens';

export function TrailerPlayer({ movie, onClose }: { movie: MovieItem; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const web = useRef<WebView<unknown>>(null);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const html = useMemo(() => trailerDocument(movie.trailer_youtube_id), [movie.trailer_youtube_id]);
  const source = useMemo(() => ({ html: html ?? '', baseUrl: TRAILER_ORIGIN }), [html]);
  const landscape = width > height;
  const playerWidth = Math.max(200, width - insets.left - insets.right);
  const playerHeight = Math.max(200, Math.min((playerWidth * 9) / 16, height - insets.top - insets.bottom - 64));

  useEffect(() => {
    const previous = Orientation.getOrientationLockAsync().catch(() => Orientation.OrientationLock.PORTRAIT_UP);
    const unlock = previous.then(() => Orientation.unlockAsync()).catch(() => {});
    return () => {
      void unlock.then(async () => Orientation.lockAsync(await previous)).catch(() => {});
    };
  }, []);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') web.current?.injectJavaScript('pauseTrailer();true;');
      setActive(state === 'active');
    });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!html || ready || error || !active) return;
    const timer = setTimeout(() => setError(trailerError('timeout')), 25000);
    return () => clearTimeout(timer);
  }, [html, ready, error, attempt, active]);

  function retry() {
    setError(null);
    setReady(false);
    setAttempt((value) => value + 1);
  }
  async function openYouTube() {
    web.current?.injectJavaScript('pauseTrailer();true;');
    const id = trailerId(movie.trailer_youtube_id);
    const url = id
      ? `https://www.youtube.com/watch?v=${id}`
      : `https://www.youtube.com/results?search_query=${encodeURIComponent(`${movie.title} official trailer`)}`;
    try {
      await Linking.openURL(url);
    } catch {
      setError('YouTube could not open. Please try again.');
    }
  }
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.screen,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <View style={styles.header}>
          <Text numberOfLines={1} style={styles.title}>
            {movie.title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close trailer"
            onPress={onClose}
            style={styles.close}
          >
            <X size={24} color="#fff" />
          </Pressable>
        </View>
        <View style={styles.body}>
          {html && !error ? (
            <View style={{ width: playerWidth, height: playerHeight }}>
              <WebView<unknown>
                key={attempt}
                ref={web}
                source={source}
                style={styles.web}
                originWhitelist={['*']}
                onShouldStartLoadWithRequest={(request) => {
                  if (request.isTopFrame === false)
                    return request.url.startsWith('https://') || request.url === 'about:blank';
                  return [TRAILER_ORIGIN, TRAILER_ORIGIN + '/', 'about:blank'].includes(request.url);
                }}
                javaScriptCanOpenWindowsAutomatically={false}
                onOpenWindow={() => {}}
                allowFileAccess={false}
                mixedContentMode="never"
                allowsInlineMediaPlayback
                allowsFullscreenVideo
                mediaPlaybackRequiresUserAction
                javaScriptEnabled
                scrollEnabled={false}
                bounces={false}
                allowsBackForwardNavigationGestures={false}
                allowsLinkPreview={false}
                onMessage={(event) => {
                  try {
                    const message = JSON.parse(event.nativeEvent.data);
                    if (message.type === 'ready') setReady(true);
                    if (message.type === 'error') setError(trailerError(message.code));
                  } catch {}
                }}
                onError={() => setError(trailerError('network'))}
                onHttpError={(event) => {
                  if (event.nativeEvent.url.startsWith(TRAILER_ORIGIN)) setError(trailerError('http'));
                }}
                onRenderProcessGone={() => setError('The player was interrupted. Tap Retry to reload it.')}
                onContentProcessDidTerminate={() => setError('The player was interrupted. Tap Retry to reload it.')}
              />
            </View>
          ) : (
            <View style={styles.message}>
              <Text style={styles.description}>
                {error || 'An embedded trailer is not available for this movie yet.'}
              </Text>
              {html ? (
                <Pressable accessibilityRole="button" onPress={retry} style={styles.button}>
                  <Text style={styles.buttonText}>Retry trailer</Text>
                </Pressable>
              ) : null}
            </View>
          )}
          {(!landscape || error || !html) && (
            <View style={styles.footer}>
              {html && !error ? (
                <Text style={styles.description}>
                  {ready ? 'Tap play or expand to full screen.' : 'Loading trailer…'}
                </Text>
              ) : null}
              {error || !html ? (
                <Pressable
                  accessibilityRole="link"
                  onPress={() => {
                    void openYouTube();
                  }}
                  style={styles.link}
                >
                  <Text style={styles.linkText}>
                    {trailerId(movie.trailer_youtube_id) ? 'Watch on YouTube' : 'Find trailer on YouTube'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#080808' },
  header: { height: 56, paddingLeft: 20, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontFamily: Fonts.uiMedium, fontSize: 16, color: '#fff' },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  web: { flex: 1, backgroundColor: '#000' },
  footer: { padding: 24, gap: 14, width: '100%' },
  description: { color: '#c8c2b9', fontFamily: Fonts.ui, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  message: { padding: 24, gap: 20, maxWidth: 500 },
  button: { padding: 16, borderRadius: 16, backgroundColor: '#eee1d3', alignItems: 'center' },
  buttonText: { fontFamily: Fonts.uiSemiBold, color: '#151515' },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  linkText: { color: '#e6c59e', fontFamily: Fonts.uiMedium, fontSize: 14 },
});
