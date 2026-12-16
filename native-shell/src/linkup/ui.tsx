import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, G } from 'react-native-svg';
import type { Connection } from '../services/linkup';
import { Colors as C, Fonts as F } from '../theme/tokens';

export function Coffee() {
  return (
    <Svg width="100%" height={136} viewBox="0 0 320 136" accessible={false}>
      <Circle cx={160} cy={73} r={59} fill="#FFBA88" />
      <Path d="M42 116Q92 92 164 107T283 113Q239 135 135 130T42 116" fill="#442F32" />
      <Path
        d="M38 77h14m-7-7v14M251 31h18m-9-9v18M82 21h8m-4-4v8"
        stroke="#FEDEAB"
        strokeWidth={2}
        strokeLinecap="round"
      />
      <G rotation={12} origin="111,85">
        <Path d="M81 68C28 45 44 113 87 100" stroke="#F8E2C6" strokeWidth={10} fill="none" />
        <Path d="M70 58H154Q154 115 114 115T70 58" fill="#FFECD6" />
        <Path d="M73 80Q111 90 151 80L147 91Q110 101 77 91Z" fill="#E77B55" />
        <Path d="M70 58Q111 42 154 58Q111 72 70 58" fill="#693C35" stroke="#FFECD6" strokeWidth={4} />
      </G>
      <G rotation={-12} origin="209,85">
        <Path d="M239 68C292 45 276 113 233 100" stroke="#96C3AC" strokeWidth={10} fill="none" />
        <Path d="M166 58H250Q250 115 208 115T166 58" fill="#96C3AC" />
        <Path d="M166 58Q209 42 250 58Q209 72 166 58" fill="#693C35" stroke="#96C3AC" strokeWidth={4} />
        <Circle cx={208} cy={86} r={13} fill="#FFECD6" />
        <Path d="M201 86Q208 73 215 86Q208 99 201 86" fill="#E77B55" />
      </G>
      <Path
        d="M116 36q-9-6 0-14t0-14M193 33q-9-6 0-14M151 32l-6-10m15 8V16m9 16 7-11"
        stroke="#FFF1D6"
        strokeWidth={3}
        fill="none"
        strokeLinecap="round"
      />
    </Svg>
  );
}
export function Avatar({ item }: { item: Connection }) {
  const [failed, set] = useState(false);
  const { photoUrl, displayName } = item.peer;
  return photoUrl && !failed ? (
    <Image source={{ uri: photoUrl }} style={s.avatar} onError={() => set(true)} />
  ) : (
    <View style={s.avatar}>
      <Text style={s.name}>{displayName[0]?.toUpperCase()}</Text>
    </View>
  );
}
export function Button({
  label,
  onPress,
  quiet = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        quiet && { backgroundColor: C.glassPill },
        (disabled || pressed) && { opacity: 0.55 },
      ]}
    >
      <Text style={[s.action, !quiet && { color: C.inkDark }]}>{label}</Text>
    </Pressable>
  );
}
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.background },
  content: { paddingHorizontal: 20, gap: 20, paddingBottom: 42 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, gap: 4 },
  title: { fontFamily: F.display, color: C.ink, fontSize: 34 },
  name: { fontFamily: F.uiSemiBold, color: C.ink, fontSize: 19 },
  body: { fontFamily: F.ui, color: C.textSecondary, fontSize: 15, lineHeight: 21 },
  hint: { fontFamily: F.uiMedium, color: C.peach, fontSize: 14 },
  action: { fontFamily: F.uiSemiBold, color: C.ink, fontSize: 16, textAlign: 'center' },
  hero: { borderRadius: 26, padding: 20, gap: 12, overflow: 'hidden' },
  panel: { borderRadius: 22, padding: 16, backgroundColor: C.surface, gap: 14 },
  button: {
    borderRadius: 18,
    backgroundColor: C.peach,
    paddingHorizontal: 16,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  icon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.glassPill,
    borderRadius: 22,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: C.peachSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: { color: C.ink, fontFamily: F.ui, fontSize: 17, flex: 1, minHeight: 48, paddingVertical: 10 },
  line: { paddingVertical: 14, borderBottomColor: C.border, borderBottomWidth: 1 },
  pill: { flex: 1, minHeight: 44, justifyContent: 'center', borderRadius: 16, paddingHorizontal: 4 },
  error: { fontFamily: F.uiMedium, fontSize: 15, color: C.error, lineHeight: 21 },
});
