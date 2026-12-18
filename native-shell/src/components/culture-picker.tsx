import { TourPressable, TourLayer, useWalkthrough } from '@/src/components/first-use/walkthrough';
import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, Search, X } from 'lucide-react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCulture } from '../providers/culture-provider';
import { COUNTRIES } from '../services/culture';
import { Colors } from '../theme/tokens';

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export function CulturePicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { active, setActive, clear } = useCulture();
  const list = React.useRef<FlatList<(typeof COUNTRIES)[number]>>(null);
  const [search, setSearch] = useState('');

  const touring = !!useWalkthrough()?.step;
  const insets = useSafeAreaInsets();
  const results = useMemo(() => {
    const term = normalize(search.trim());
    if (!term) return active ? [active, ...COUNTRIES.filter((c) => c.slug !== active.slug)] : COUNTRIES;
    return COUNTRIES.filter(
      (country) =>
        normalize(country.label).includes(term) ||
        country.code.toLowerCase().includes(term) ||
        country.aliases.some((alias) => normalize(alias).includes(term)),
    );
  }, [search, active]);

  function choose(slug: string) {
    setActive(slug);
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onShow={() => setSearch('')} onRequestClose={touring ? () => {} : onClose}>
      <TourLayer name="culture-sheet">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={s.scrim} accessibilityLabel="Dismiss culture lens" onPress={onClose} />
        <View style={[s.panel, { marginTop: insets.top + 8 }]}>
          <View style={s.header}>
            <Text accessibilityRole="header" style={s.title}>
              Culture lens
            </Text>
            {active ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  clear();
                  onClose();
                }}
                style={s.button}
              >
                <Text style={s.action}>Turn off</Text>
              </Pressable>
            ) : null}
            <TourPressable tour="culture-close"
              accessibilityRole="button"
              accessibilityLabel="Close culture lens"
              style={s.button}
              onPress={onClose}
            >
              <X size={19} color={Colors.ink} />
            </TourPressable>
          </View>
          <View style={s.input}>
            <Search color={Colors.textSecondary} size={17} />
            <TextInput
              placeholder="Search a country or culture"
              accessibilityLabel="Find a culture"
              value={search}
              placeholderTextColor={Colors.textSecondary}
              onChangeText={(value) => {
                list.current?.scrollToOffset({ offset: 0, animated: false });
                setSearch(value);
              }}
              autoCorrect={false}
              clearButtonMode="while-editing"
              style={{ color: Colors.ink, flex: 1, fontSize: 16, minHeight: 44 }}
            />
          </View>
          <FlatList
            ref={list}
            numColumns={2}
            data={results}
            keyExtractor={(item) => item.code}
            keyboardShouldPersistTaps="handled"
            key={search.trim() ? 'search' : 'all'}
            style={{ flexShrink: 1 }}
            initialNumToRender={6}
            ListEmptyComponent={<Text style={s.empty}>No matches. Try a country name.</Text>}
            renderItem={({ item }) => {
              const selected = active?.slug === item.slug;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => choose(item.slug)}
                  style={({ pressed }) => [s.tile, (pressed || selected) && s.selected]}
                >
                  <Text style={{ fontSize: 20 }}>{item.flag}</Text>
                  <Text numberOfLines={2} style={s.label}>
                    {item.label}
                  </Text>
                  {selected ? <Check color={Colors.peach} size={15} /> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </TourLayer>
    </Modal>
  );
}
const s = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: '#07060999' },
  panel: {
    marginHorizontal: 14,
    alignSelf: 'center',
    width: '93%',
    maxWidth: 500,
    maxHeight: '59%',
    padding: 12,
    borderRadius: 26,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    gap: 7,
  },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8 },
  title: { flex: 1, fontSize: 21, fontWeight: '700', letterSpacing: -0.5, color: Colors.ink },
  button: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  action: { fontWeight: '600', color: Colors.peach },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 17,
    backgroundColor: Colors.glassPill,
    paddingHorizontal: 13,
  },
  tile: {
    width: '49%',
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 15,
    gap: 7,
  },
  selected: { backgroundColor: Colors.peachSubtle },
  label: { color: Colors.ink, flex: 1, fontWeight: '500', fontSize: 14 },
  empty: { color: Colors.textSecondary, padding: 20 },
});
