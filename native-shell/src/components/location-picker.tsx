import { TourPressable, TourLayer, useWalkthrough } from '@/src/components/first-use/walkthrough';
import type { Market } from '@/src/models';
import { edgeRequest } from '@/src/services/api';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Crosshair, X } from 'lucide-react-native';

import { MUNICIPALITY_GROUPS, searchFeatured, searchMunicipalities } from '@/src/services/location';
import { Colors, Fonts, Spacing } from '@/src/theme/tokens';
import { useEchooLocation } from '@/src/providers/location-provider';

export function LocationPicker({ visible, onClose, onSelected, featuredOnly = false }: {
  visible: boolean;
  onClose: () => void;
  onSelected?: () => void;
  featuredOnly?: boolean;
}) {
  function selectedCity() {
    onSelected?.();
    onClose();
  }
  const touring = !!useWalkthrough()?.step;
  const { location, chooseMunicipality, isResolving, useDeviceLocation, error, needsSettings } = useEchooLocation();
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState<Market['country']>(location.market?.country ?? 'CA');
  const [submitted, setSubmitted] = useState('');
  const matches = new Set(country === 'CA' ? searchMunicipalities(search) : []);
  const featured = visible ? searchFeatured(country, search) : [];
  const lookup = useQuery({
    queryKey: ['location-lookup', country, submitted],
    enabled: visible && !featuredOnly && Boolean(submitted),
    queryFn: async ({ signal }) => {
      const data = await edgeRequest<{ choices: Market[] }>('location-context', {
        body: { lookup: submitted, country }, signal,
      });
      if (!Array.isArray(data?.choices) || data.choices.some(choice => choice?.country !== country)) {
        throw new Error('Location search is unavailable.');
      }
      return data;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  function submit() {
    if (featuredOnly || search.trim().length < 2) return;
    if (submitted === search.trim()) void lookup.refetch();
    else setSubmitted(search.trim());
  }
  function row(m: Market) {
    const selected = location.mode === 'manual' && location.market?.country === m.country &&
      location.market.lat === m.lat && location.market.lng === m.lng;
    return <Pressable key={m.country + m.name + m.lat + m.lng} accessibilityRole="button"
      accessibilityState={{ selected }} onPress={() => { if (chooseMunicipality(m)) selectedCity(); }}
      style={({ pressed }) => [styles.city, selected && styles.citySelected, pressed && styles.pressed]}>
      <Text style={[styles.cityName, selected && styles.cityNameSelected]}>{m.name}</Text>
      <Text style={styles.region}>{selected ? 'Selected' : m.region}</Text>
    </Pressable>;
  }

  async function handleDeviceLocation() {
    try {
      if (await useDeviceLocation()) selectedCity();
    } catch {
      // The provider exposes a clear, actionable error in this sheet.
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={touring ? () => {} : onClose} onShow={() => { setSearch(''); setSubmitted(''); setCountry(location.market?.country ?? 'CA'); }}>
      <TourLayer name="city-sheet">
      <View style={styles.screen}>
        <View style={styles.header}>
          <View style={styles.deviceCopy}>
            <Text style={styles.title}>Explore a city</Text>
            <Text style={styles.deviceBody}>Current: {location.label}</Text>
          </View>
          <TourPressable tour="city-close" accessibilityRole="button" accessibilityLabel="Close location picker" onPress={onClose} style={styles.close}>
            <X size={20} color={Colors.ink} />
          </TourPressable>
        </View>

        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <View style={styles.searchRow}>
            {(['CA', 'GB', 'US'] as const).map(code => <Pressable key={code} accessibilityRole="button"
              accessibilityState={{ selected: code === country }}
              onPress={() => { setSubmitted(''); setSearch(''); setCountry(code); }}
              style={[styles.country, country === code && styles.citySelected]}>
              <Text style={[styles.deviceTitle, country === code && styles.cityNameSelected]}>
                {code === 'CA' ? 'Canada' : code === 'GB' ? 'UK' : 'USA'}
              </Text>
            </Pressable>)}
          </View>
          <View style={styles.searchRow}>
            <TextInput
              value={search}
              onChangeText={text => { setSubmitted(''); setSearch(text); }}
              maxLength={100}
              onSubmitEditing={submit}
              accessibilityLabel="Search cities, towns or postal codes"
              placeholder={country === 'US' ? 'City, state or ZIP code' : featuredOnly ? 'Search featured cities' : country === 'CA' ? 'City, town or postal code' : 'City, town or postcode'}
              placeholderTextColor={Colors.textMuted}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              style={styles.searchInput}
            />
            {search ? <Pressable accessibilityRole="button" accessibilityLabel="Clear municipality search" onPress={() => { setSubmitted(''); setSearch(''); }} style={styles.close}><X size={18} color={Colors.ink} /></Pressable> : null}
          </View>
          {featuredOnly ? (
            <Text style={styles.deviceBody}>Choose a starting city. Members can search any town or postcode in Canada, the UK or the USA.</Text>
          ) : <>
          {search.trim().length >= 2 ? <Pressable accessibilityRole="button" onPress={submit}
            disabled={lookup.isFetching} style={styles.deviceRow}>
            {lookup.isFetching ? <ActivityIndicator color={Colors.peach} /> : null}
            <Text style={[styles.deviceTitle, styles.cityNameSelected]}>
              Search all of {country === 'CA' ? 'Canada' : country === 'GB' ? 'the UK' : 'the USA'} for “{search.trim()}”
            </Text>
          </Pressable> : null}
          {submitted && lookup.isError ? <Text accessibilityLiveRegion="polite" style={styles.error}>
            Location search is unavailable. Try again or choose a featured city.
          </Text> : null}
          {submitted && lookup.data ? <View>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Google Maps</Text>
            {lookup.data.choices.length ? lookup.data.choices.map(row) :
              <Text style={styles.deviceBody}>No match. Check the country or add a region to your search.</Text>}
          </View> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isResolving, busy: isResolving }}
            accessibilityHint="Shares your coordinates with location providers for this session."
            onPress={handleDeviceLocation}
            disabled={isResolving}
            style={({ pressed }) => [styles.deviceRow, pressed && styles.pressed, isResolving && styles.disabled]}
          >
            {isResolving ? <ActivityIndicator color={Colors.peach} /> : <Crosshair size={20} color={Colors.peach} />}
            <View style={styles.deviceCopy}>
              <Text style={styles.deviceTitle}>{isResolving ? 'Finding your location...' : 'Use my location'}</Text>
            </View>
          </Pressable>
          <Text style={styles.deviceBody}>Optional. Google and Echoo use your coordinates to find nearby places. You can choose a city instead.</Text>
          {error ? <Text selectable accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}

          {needsSettings ? <Pressable accessibilityRole="button" onPress={() => { void Linking.openSettings().catch(() => {}); }} style={styles.deviceRow}><Text style={styles.deviceTitle}>Open Settings</Text></Pressable> : null}

          </>}
          {featured.length ? <View>
            <Text accessibilityRole="header" style={styles.sectionTitle}>{country === 'US' && search.trim() ? 'US locations' : 'Featured cities'}</Text>
            {featured.map(row)}
          </View> : null}
          {MUNICIPALITY_GROUPS.map(({ region, municipalities }) => {
            const visibleMunicipalities = municipalities.filter((municipality) => matches.has(municipality));
            if (!visibleMunicipalities.length) return null;
            return <View key={region} style={styles.cityList}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>{region === 'Other Ontario cities' ? region : `GTA / ${region}`}</Text>
            {visibleMunicipalities.map((municipality) => {
              const selected = location.mode === 'manual' && !location.market && location.city === municipality.name;
              return (
                <Pressable
                  key={municipality.name}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    if (chooseMunicipality(municipality.name)) selectedCity();
                  }}
                  style={({ pressed }) => [styles.city, selected && styles.citySelected, pressed && styles.pressed]}
                >
                  <Text style={[styles.cityName, selected && styles.cityNameSelected]}>{municipality.name}</Text>
                  {selected ? <Text style={styles.region}>Selected</Text> : null}
                </Pressable>
              );
            })}
          </View>;
          })}
        </ScrollView>
      </View>
    </TourLayer>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  title: {
    color: Colors.ink,
    fontFamily: Fonts.display,
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.7,
    marginTop: 4,
  },
  close: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: 48,
    gap: Spacing.sm,
  },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 48,
    paddingVertical: Spacing.sm,
  },
  deviceCopy: {
    flex: 1,
    gap: 3,
  },
  deviceTitle: {
    color: Colors.ink,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 15,
    fontWeight: '600',
  },
  deviceBody: {
    color: Colors.textSecondary,
    fontFamily: Fonts.ui,
    fontSize: 12,
    lineHeight: 17,
  },
  error: {
    color: Colors.error,
    fontFamily: Fonts.ui,
    fontSize: 13,
    lineHeight: 18,
  },
  sectionTitle: {
    color: Colors.textMuted,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 12,
    letterSpacing: 0.8,
    marginTop: Spacing.sm,
    textTransform: 'uppercase',
  },
  cityList: {
    gap: 0,
  },
  country: {
    flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46,
    borderRadius: 16, backgroundColor: Colors.surfaceElevated,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: Spacing.md,
    borderRadius: 16,
    backgroundColor: Colors.surfaceElevated,
    color: Colors.ink,
    fontFamily: Fonts.ui,
    fontSize: 15,
  },
  city: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
  },
  citySelected: {
    backgroundColor: Colors.peachSubtle,
  },
  cityName: {
    flex: 1,
    marginRight: Spacing.sm,
    color: Colors.ink,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 15,
    fontWeight: '600',
  },
  cityNameSelected: {
    color: Colors.peach,
  },
  region: {
    maxWidth: '45%',
    color: Colors.textMuted,
    fontFamily: Fonts.ui,
    fontSize: 12,
  },
  pressed: {
    opacity: 0.74,
  },
  disabled: {
    opacity: 0.55,
  },
});
