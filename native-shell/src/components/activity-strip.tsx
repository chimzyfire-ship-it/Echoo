import { Coffee, Drama, Beer, Footprints, Trophy, ShoppingBasket, Snowflake, Utensils, Goal, Sun, Target, Waves, Compass, Music, CalendarDays, Heart, type LucideIcon } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { cityActivities, DISCOVER_CATEGORIES } from '../services/discover-categories';
import { Colors as C, Fonts as F } from '../theme/tokens';

const icons: Record<string, LucideIcon> = {
  tea: Coffee, theatre: Drama, pubs: Beer, walks: Footprints, football: Trophy, farmers: ShoppingBasket,
  skating: Snowflake, poutine: Utensils, hockey: Goal, patios: Sun, curling: Target, water: Waves,
  discover: Compass, food: Utensils, cafes: Coffee, events: CalendarDays, music: Music, liked: Heart,
};

export function ActivityStrip({ country, active, onSelect, home = false }: {
  country: 'CA' | 'GB' | 'US'; active?: string; onSelect: (key: string) => void; home?: boolean;
}) {
  const local = cityActivities(country);
  const quick = ['discover', 'food', 'events', 'cafes', 'music'].map(key => DISCOVER_CATEGORIES.find(c => c.key === key)!);
  const current = DISCOVER_CATEGORIES.find(c => c.key === active);
  const options = home ? local : [...quick, ...local];
  if (current && !options.includes(current)) options.splice(1, 0, current);
  return (
    <ScrollView key={country} horizontal showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" style={home && { marginHorizontal: -20 }} contentContainerStyle={[s.rail, home && { paddingLeft: 20 }]}>
      {options.map(({ key, label }) => {
        const Icon = icons[key] ?? Compass;
        const selected = active === key;
        return (
          <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected }}
            onPress={() => onSelect(key)}
            style={({ pressed }) => [s.pill, selected && s.active, pressed && { opacity: 0.65 }]}>
            <Icon size={16} color={selected ? C.inkDark : C.peach} />
            <Text style={[s.label, selected && { color: C.inkDark }]}>{key === 'discover' ? 'All' : key === 'cafes' ? 'Cafés' : label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  rail: { gap: 8, paddingRight: 20 },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 13, borderWidth: 1, borderColor: C.border, backgroundColor: C.glassPill, flexDirection: 'row', alignItems: 'center', gap: 7 },
  active: { backgroundColor: C.peach, borderColor: C.peach },
  label: { color: C.ink, fontSize: 14, fontFamily: F.uiMedium },
});
