import { Pressable, StyleSheet, Text } from 'react-native';

import { Colors, Fonts } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

export function ChoiceChip({
  label,
  emoji,
  selected,
  onPress,
}: {
  label: string;
  emoji?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={() => {
        void triggerHaptic.selection();
        onPress();
      }}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}
    >
      {emoji ? <Text accessible={false} style={styles.emoji}>{emoji}</Text> : null}
      <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  emoji: { fontSize: 18 },
  chip: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    maxWidth: '100%',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    backgroundColor: Colors.card,
    paddingHorizontal: 15,
  },
  selected: {
    borderColor: Colors.peach,
    backgroundColor: 'rgba(247, 213, 178, 0.15)',
  },
  label: {
    flexShrink: 1,
    color: Colors.textSecondary,
    fontFamily: Fonts.uiMedium,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  selectedLabel: {
    color: Colors.peach,
    fontFamily: Fonts.uiSemiBold,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.97 }],
  },
});
