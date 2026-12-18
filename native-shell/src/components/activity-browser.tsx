import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Gamepad2,
  Utensils,
  Mountain,
  HeartPulse,
  Dumbbell,
  Heart,
  Music,
  Palette,
  CalendarDays,
  Landmark,
  Trees,
  Compass,
  ChevronRight,
  ChevronLeft,
  Search,
  X,
  ArrowUpRight,
  type LucideIcon,
} from 'lucide-react-native';
import { Linking, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import type { DiscoveryCard } from '../models';
import {
  allEvents,
  catalog,
  cost,
  searchActivities,
  type Activity,
  type Budget,
  type Category,
} from '../services/activities';
import { supabase } from '../services/supabase';
import { Colors as C, Fonts as F } from '../theme/tokens';

const icons: Record<string, LucideIcon> = {
  games: Gamepad2,
  food: Utensils,
  outdoors: Mountain,
  wellness: HeartPulse,
  sports: Dumbbell,
  dates: Heart,
  nightlife: Music,
  arts: Palette,
  events: CalendarDays,
  tourism: Landmark,
  nature: Trees,
};
export function useCatalog() {
  const { data } = useQuery({
    queryKey: ['discovery-categories'],
    staleTime: 300000,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from('discovery_categories')
        .select('id,label,activities,position,enabled')
        .abortSignal(signal);
      if (error) throw error;
      return catalog(data);
    },
  });
  return data ?? catalog();
}

export function CategoryGrid({ groups, open }: { groups: Category[]; open: (id: string) => void }) {
  const { width, fontScale } = useWindowDimensions();
  const columns = width / fontScale < 330 ? 1 : width / fontScale > 700 ? 3 : 2;
  const tile = (width - 40 - 10 * (columns - 1)) / columns;
  return (
    <View style={{ gap: 12 }}>
      <Text style={s.heading}>What are you into?</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => open('all')}
        style={({ pressed }) => [s.box, pressed && s.pressed]}
      >
        <LinearGradient
          colors={[C.mint, C.mintEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[s.row, { padding: 15 }]}
        >
          <Compass size={24} color={C.ink} />
          <View style={{ flex: 1 }}>
            <Text style={s.name}>All Places</Text>
            <Text style={s.hint}>Browse everything nearby</Text>
          </View>
          <ChevronRight size={18} color={C.ink} />
        </LinearGradient>
      </Pressable>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {groups.map((g, i) => {
          const Icon = icons[g.id] ?? Compass;
          const tint = [C.peachSubtle, C.rose, C.mint, C.goldSubtle][i % 4];
          return (
            <Pressable
              accessibilityRole="button"
              key={g.id}
              accessibilityLabel={g.label + ', ' + g.activities.length + ' activities'}
              style={({ pressed }) => [s.box, { width: tile - 0.5 }, pressed && s.pressed]}
              onPress={() => open(g.id)}
            >
              <LinearGradient
                colors={[tint, C.cardSolid]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0.9 }}
                style={s.tile}
              >
                <View style={s.row}>
                  <Icon color={C.peach} size={23} strokeWidth={1.7} />
                  <View style={{ flex: 1 }} />
                  <ChevronRight size={17} color={C.textSecondary} />
                </View>
                <Text style={[s.name, { flexGrow: 1 }]}>{g.label}</Text>
                <Text style={s.hint}>{g.activities.length} activities</Text>
              </LinearGradient>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Back({ label, go }: { label: string; go: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={go} style={s.row}>
      <ChevronLeft size={18} color={C.peach} />
      <Text style={[s.name, { color: C.peach, flexShrink: 1 }]}>{label}</Text>
    </Pressable>
  );
}
export function ActivityList({
  group,
  search,
  edit,
  select,
}: {
  group: Category;
  search: string;
  edit: (s: string) => void;
  select: (a: Activity) => void;
}) {
  const results = searchActivities(group, search);
  return (
    <View style={{ gap: 14 }}>
      <Text style={s.heading}>{group.label}</Text>
      <View style={[s.row, s.box, { paddingHorizontal: 14 }]}>
        <Search size={18} color={C.textSecondary} />
        <TextInput
          style={[s.name, { flex: 1, minHeight: 48 }]}
          placeholderTextColor={C.textSecondary}
          placeholder="Find an activity"
          accessibilityLabel={'Search ' + group.label}
          autoCorrect={false}
          value={search}
          onChangeText={edit}
          returnKeyType="search"
        />
        {search ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => edit('')}
            hitSlop={12}
          >
            <X size={18} color={C.ink} />
          </Pressable>
        ) : null}
      </View>
      {!results.length ? (
        <Text style={s.hint}>No activities found. Try a shorter search or choose another category.</Text>
      ) : null}
      {group.id === 'events' && !search ? (
        <Pressable
          accessibilityRole="button"
          style={[s.row, s.box, { padding: 14 }]}
          onPress={() => select(allEvents)}
        >
          <CalendarDays size={20} color={C.peach} />
          <Text style={[s.name, { flex: 1 }]}>All upcoming events</Text>
          <ChevronRight size={17} color={C.peach} />
        </Pressable>
      ) : null}
      {results.map((a, i) => (
        <View key={a.id}>
          {!search && a.group !== results[i - 1]?.group ? (
            <Text style={[s.hint, { marginVertical: 8 }]}>{a.group || 'More to explore'}</Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => select(a)}
            style={({ pressed }) => [s.row, s.option, pressed && s.pressed]}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{a.label}</Text>
              {a.alias ? <Text style={s.hint}>{a.alias}</Text> : null}
            </View>
            <ChevronRight size={17} color={C.peach} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
export function Budgets({ value, change, uk }: { value: Budget; change: (b: Budget) => void; uk: boolean }) {
  const symbol = uk ? '£' : '$';
  return (
    <View style={{ gap: 8 }}>
      <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>
        {(['Any', 'Free', 'Paid', 'Under 25', '25–50', '50+'] as const).map((b) => (
          <Pressable
            key={b}
            accessibilityRole="button"
            accessibilityState={{ selected: value === b }}
            style={[s.pill, value === b && { backgroundColor: C.cardAccent }]}
            onPress={() => change(value === b ? 'Any' : b)}
          >
            <Text style={[s.small, value === b && { color: C.inkDark }]}>
              {b === 'Any' ? 'Any price' : b.replace(/\d+/, (n) => symbol + n)}
            </Text>
          </Pressable>
        ))}
      </View>
      {value !== 'Any' ? (
        <Text style={s.hint}>
          Based on published prices. Ranges use the starting price. Unpriced listings are hidden.
        </Text>
      ) : null}
    </View>
  );
}
export function ActivityDetails({ place: p }: { place: DiscoveryCard }) {
  const [hours, showHours] = useState(false);
  const kind = cost(p);
  const money = p.country === 'GB' ? '£' : '$';
  const reviews = p.providerRatingCount ?? p.community?.ratingCount;
  const links = [
    ['Website', p.website],
    ['Book', p.bookingUrl],
    ['Call', p.phone ? 'tel:' + p.phone.replace(/[^+0-9]/g, '') : ''],
  ];
  return (
    <View style={{ gap: 4, paddingHorizontal: 8, paddingBottom: 8 }}>
      <Text style={s.hint}>
        {[
          kind === 'Unknown' ? 'Check price' : kind === 'Mixed' ? 'Free & paid' : kind,
          p.minPrice != null && kind !== 'Free' ? 'From ' + money + p.minPrice : '',
          reviews ? reviews + ' reviews' : '',
          p.openNow == null ? '' : p.openNow ? 'Open now' : 'Closed now',
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {p.address ? <Text style={s.hint}>{p.address}</Text> : null}
      <View style={[s.row, { flexWrap: 'wrap', minHeight: 0 }]}>
        {p.weekdayHours?.length ? (
          <Pressable
            accessibilityRole="button"
            style={s.row}
            accessibilityState={{ expanded: hours }}
            onPress={() => showHours((v) => !v)}
          >
            <Text style={s.small}>Hours {hours ? '↑' : '↓'}</Text>
          </Pressable>
        ) : null}
        {links.map(([label, url]) =>
          url && /^(https:\/\/|tel:\+?\d)/i.test(url) ? (
            <Pressable
              accessibilityRole="link"
              key={label}
              onPress={() => void Linking.openURL(url).catch(() => {})}
              style={s.row}
            >
              <Text style={s.small}>{label}</Text>
              <ArrowUpRight size={14} color={C.peach} />
            </Pressable>
          ) : null,
        )}
      </View>
      {hours
        ? p.weekdayHours?.map((line) => (
            <Text key={line} style={s.hint}>
              {line}
            </Text>
          ))
        : null}
    </View>
  );
}
const s = StyleSheet.create({
  heading: { fontFamily: F.display, fontSize: 28, color: C.ink },
  name: { fontFamily: F.uiSemiBold, fontSize: 16, color: C.ink },
  hint: { fontFamily: F.ui, fontSize: 14, color: C.textSecondary },
  small: { fontFamily: F.uiSemiBold, fontSize: 14, color: C.peach },
  box: {
    backgroundColor: C.cardSolid,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
  },
  tile: { padding: 14, gap: 8, minHeight: 144, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  option: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.borderLight,
    paddingBottom: 10,
    paddingHorizontal: 4,
  },
  pill: {
    minHeight: 44,
    paddingHorizontal: 13,
    justifyContent: 'center',
    borderRadius: 23,
    backgroundColor: C.glassPill,
  },
  pressed: { opacity: 0.7, transform: [{ scale: 0.985 }] },
});
