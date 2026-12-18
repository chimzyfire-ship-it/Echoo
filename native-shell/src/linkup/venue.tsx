import { PlaceCredit } from '../components/place-credit';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MapPin, Search, X } from 'lucide-react-native';
import type { DiscoveryCard } from '../models';
import { useEchooLocation } from '../providers/location-provider';
import { useDiscoveryImage } from '../components/use-discovery-image';
import { discoveryQuery } from '../services/discovery-query';
import { venueId, venues } from '../services/linkup';
import { Colors as C } from '../theme/tokens';
import { Button, s } from './ui';

function Place({ place }: { place: DiscoveryCard }) {
  const { image, fail } = useDiscoveryImage(place);
  return (
    <View style={s.row}>
      {image ? (
        <Image
          style={[s.avatar, { borderRadius: 16 }]}
          source={{ uri: image.url }}
          onError={() => fail(image.url)}
        />
      ) : (
        <View style={s.icon}>
          <MapPin color={C.peach} size={21} />
        </View>
      )}
      <View style={s.copy}>
        <Text style={s.name}>{place.title}</Text>
        <Text style={s.body}>{place.address || place.city}</Text>
        <PlaceCredit source={place.source} image={image} />
      </View>
    </View>
  );
}

export function VenueSheet({
  initial,
  busy,
  error,
  close,
  join,
}: {
  initial?: DiscoveryCard;
  busy: boolean;
  error: string;
  close: () => void;
  join: (p: DiscoveryCard, m: number) => void;
}) {
  const [place, pick] = useState(initial),
    [minutes, time] = useState(60);
  const [text, edit] = useState(''),
    [query, search] = useState('');
  const { location } = useEchooLocation();
  useEffect(() => {
    const timer = setTimeout(() => search(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);
  const ready = !place && query === text.trim();
  const feed = useInfiniteQuery({
    ...discoveryQuery('discover', query, location, null),
    enabled: ready,
    retry: false,
  });
  const rows = ready ? venues(feed.data?.pages || []) : [];
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={[s.page, s.content, { paddingTop: 24 }]}>
        <View style={s.row}>
          <View style={s.copy}>
            <Text style={s.name}>{place ? 'Check in' : 'Choose your venue'}</Text>
            <Text style={s.hint}>{location.city}</Text>
          </View>
          <Pressable
            style={s.icon}
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={close}
            disabled={busy}
          >
            <X color={C.ink} size={20} />
          </Pressable>
        </View>
        {place ? (
          <ScrollView contentContainerStyle={{ gap: 22 }}>
            <View style={s.panel}>
              <Place place={place} />
              <Button label="Change venue" quiet disabled={busy} onPress={() => pick(undefined)} />
            </View>
            <Text style={s.name}>How long are you here?</Text>
            <View style={s.row}>
              {[30, 60, 120].map((n) => (
                <Pressable
                  key={n}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: n === minutes }}
                  onPress={() => time(n)}
                  disabled={busy}
                  style={[s.pill, { backgroundColor: n === minutes ? C.peach : C.glassPill }]}
                >
                  <Text style={[s.action, { color: n === minutes ? C.inkDark : C.ink }]}>
                    {n === 30 ? '30 min' : n === 60 ? '1 hour' : '2 hours'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.body}>
              We check your location once. People matched at this venue can see your name, photo and bio. Your exact
              position stays private.
            </Text>
            <Text style={s.body}>Chat opens when you both agree. You can leave at any time.</Text>
            {!!error && (
              <Text accessibilityLiveRegion="polite" style={s.error}>
                {error}
              </Text>
            )}
            <Button
              label={busy ? 'Checking location…' : 'Check in & meet people'}
              disabled={busy}
              onPress={() => join(place, minutes)}
            />
          </ScrollView>
        ) : (
          <>
            <View style={[s.row, { backgroundColor: C.glassPill, borderRadius: 18, paddingHorizontal: 14 }]}>
              <Search size={18} color={C.textSecondary} />
              <TextInput
                style={s.input}
                accessibilityLabel="Search venues"
                placeholder="Café, restaurant or venue"
                placeholderTextColor={C.textMuted}
                value={text}
                onChangeText={edit}
                returnKeyType="search"
                onSubmitEditing={() => search(text.trim())}
                clearButtonMode="while-editing"
              />
            </View>
            <FlatList
              data={rows}
              keyExtractor={venueId}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              renderItem={({ item }) => (
                <Pressable accessibilityRole="button" style={s.line} onPress={() => pick(item)}>
                  <Place place={item} />
                </Pressable>
              )}
              ListEmptyComponent={
                !ready || feed.isPending ? (
                  <ActivityIndicator color={C.peach} />
                ) : feed.isError ? (
                  <Button label="Retry search" onPress={() => void feed.refetch()} />
                ) : (
                  <Text style={s.body}>No venues found. Try the place name or a nearby street.</Text>
                )
              }
              ListFooterComponent={
                feed.hasNextPage ? (
                  <Button
                    quiet
                    label={feed.isFetching ? 'Loading…' : 'More venues'}
                    disabled={feed.isFetching}
                    onPress={() => void feed.fetchNextPage()}
                  />
                ) : undefined
              }
            />
          </>
        )}
      </View>
    </Modal>
  );
}
