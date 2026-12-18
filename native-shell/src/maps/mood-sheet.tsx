import {
  BookOpen,
  Check,
  CloudRain,
  Dices,
  Gamepad2,
  Heart,
  Moon,
  Mountain,
  Music,
  Trees,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors as C, Fonts as F } from '../theme/tokens';
import { moods, type Mood } from './moods';

const icons = {
  romantic: Heart,
  adventure: Mountain,
  hungry: Utensils,
  peaceful: Trees,
  social: Music,
  spontaneous: Dices,
  budget: Wallet,
  rain: CloudRain,
  friends: Gamepad2,
  family: Users,
  late: Moon,
  solo: BookOpen,
};

export function MoodSheet({
  chosen,
  choose,
  suggested,
  close,
}: {
  chosen?: Mood;
  choose: (mood?: Mood) => void;
  suggested: Mood['key'];
  close: () => void;
}) {
  const inset = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const wide = width / fontScale >= 345;
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={s.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close moods" />
        <View style={[s.panel, { paddingBottom: Math.max(inset.bottom, 12) }]} accessibilityViewIsModal>
          <View style={s.row}>
            <Text style={s.heading}>What’s the mood?</Text>
            <Pressable
              style={s.control}
              accessibilityRole="button"
              accessibilityLabel="Close moods"
              onPress={close}
            >
              <X size={21} color={C.ink} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.grid}>
            {moods.map((m) => {
              const selected = chosen?.key === m.key;
              const Icon = selected ? Check : icons[m.key];
              return (
                <Pressable
                  key={m.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => choose(selected ? undefined : m)}
                  style={({ pressed }) => [
                    s.tile,
                    { width: wide ? '48.5%' : '100%' },
                    selected && s.active,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <View style={s.row}>
                    <Icon color={C.peach} size={19} />
                    {m.key === suggested && <Text style={s.badge}>TRY NOW</Text>}
                  </View>
                  <Text style={s.label}>{m.label}</Text>
                  <Text style={s.note}>{m.note}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {chosen && (
            <Pressable style={s.control} accessibilityRole="button" onPress={() => choose()}>
              <Text style={s.label}>Clear mood</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: '#09070688' },
  panel: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '88%',
    backgroundColor: C.cardSolid,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 18,
    paddingTop: 12,
    gap: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { fontFamily: F.display, fontSize: 25, color: C.ink, flexShrink: 1 },
  control: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    paddingBottom: 6,
  },
  tile: {
    borderRadius: 19,
    backgroundColor: C.glassPill,
    borderColor: C.border,
    borderWidth: 1,
    padding: 13,
    gap: 4,
  },
  active: { borderColor: C.peach, backgroundColor: C.peachSubtle },
  label: { fontFamily: F.uiSemiBold, fontSize: 16, color: C.ink },
  note: { fontFamily: F.ui, fontSize: 13, color: C.textSecondary },
  badge: { fontFamily: F.uiSemiBold, fontSize: 10, letterSpacing: 0.8, color: C.peach, flexShrink: 1 },
});
