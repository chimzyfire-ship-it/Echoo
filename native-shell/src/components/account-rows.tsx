import { Children, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { TourPressable } from './first-use/walkthrough';
import type { Target } from './first-use/steps';
import { Colors, Fonts } from '../theme/tokens';

export function AccountGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={s.group}>
      {title && (
        <Text accessibilityRole="header" style={s.title}>
          {title}
        </Text>
      )}
      <View style={s.list}>
        {Children.toArray(children).map((row, index) => (
          <View key={index}>
            {index > 0 && <View style={s.divider} />}
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}

type RowProps = {
  icon: LucideIcon;
  label: string;
  hint?: string;
  tour?: Target;
  onPress?: () => void;
  disabled?: boolean;
  danger?: boolean;
  expanded?: boolean;
  control?: ReactNode;
};

export function AccountRow({
  icon: Icon,
  label,
  hint,
  tour,
  onPress,
  disabled,
  danger,
  expanded,
  control,
}: RowProps) {
  const Chevron = expanded ? ChevronDown : ChevronRight;
  const content = (
    <>
      <View style={[s.icon, danger && { backgroundColor: Colors.surfaceSubtle }]}>
        <Icon size={18} strokeWidth={1.8} color={danger ? Colors.error : Colors.peach} />
      </View>
      <View style={s.text}>
        <Text style={[s.label, danger && { color: Colors.error }]}>{label}</Text>
        {hint ? <Text style={s.hint}>{hint}</Text> : null}
      </View>
      {control ?? <Chevron size={17} color={Colors.textMuted} />}
    </>
  );
  if (control) return <View style={s.row}>{content}</View>;
  return (
    <TourPressable
      tour={tour}
      accessibilityRole="button"
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.row, pressed && s.pressed, disabled && { opacity: 0.55 }]}
    >
      {content}
    </TourPressable>
  );
}

const s = StyleSheet.create({
  group: { gap: 10 },
  title: { marginLeft: 4, color: Colors.ink, fontFamily: Fonts.uiSemiBold, fontSize: 18, letterSpacing: -0.35 },
  list: {
    backgroundColor: Colors.cardSolid,
    borderRadius: 21,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 60, backgroundColor: Colors.border },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 60,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.peachSubtle,
  },
  text: { flex: 1, gap: 3 },
  label: { color: Colors.ink, fontSize: 16, fontFamily: Fonts.uiMedium },
  hint: { color: Colors.textSecondary, fontFamily: Fonts.ui, fontSize: 13 },
  pressed: { backgroundColor: Colors.surfaceSubtle },
});
