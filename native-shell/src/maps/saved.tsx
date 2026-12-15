import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react-native';
import { Alert, Pressable } from 'react-native';
import type { DiscoveryCard } from '../models';
import { useAuth } from '../providers/auth-provider';
import { cachePlace } from '../services/place-cache';
import { Colors } from '../theme/tokens';
import { triggerHaptic } from '../utils/haptics';

// Persist only stable references per member. Photos, addresses, coordinates
// and the member's search history stay out of the bookmark store.
let writes = Promise.resolve();

export function useSavedPlaces() {
  const { user } = useAuth();
  const client = useQueryClient();
  const storage = 'echoo:saved:v1:' + user?.id;
  const queryKey = ['map-saves', user?.id];
  const saved = useQuery({
    queryKey, enabled: !!user, staleTime: Infinity, retry: false,
    queryFn: async () => {
      const value: unknown = JSON.parse(await AsyncStorage.getItem(storage) ?? '[]');
      if (!Array.isArray(value) || value.some(id => typeof id !== 'string')) throw Error('Invalid saved places');
      return value as string[];
    },
  });
  function toggle(place: DiscoveryCard) {
    if (!user || !saved.data) return;
    const id = place.canonicalId || place.id;
    const previous = client.getQueryData<string[]>(queryKey) ?? [];
    const ids = previous.includes(id) ? previous.filter(key => key !== id) : [id, ...previous];
    cachePlace(place);
    void triggerHaptic.light();
    client.setQueryData(queryKey, ids);
    writes = writes.then(() => AsyncStorage.setItem(storage, JSON.stringify(ids))).catch(() => {
      // Reconcile with storage after pending writes finish, including rapid taps.
      void writes.then(() => client.invalidateQueries({ queryKey }));
      Alert.alert('Could not update saved places', 'Please try again.');
    });
  }
  return { ...saved, toggle };
}

export function SavePlace({ place }: { place: DiscoveryCard }) {
  const saved = useSavedPlaces();
  const active = saved.data?.includes(place.canonicalId || place.id) ?? false;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }}
      accessibilityLabel={saved.isError ? 'Retry loading bookmarks' : active ? 'Remove from saved places' : 'Save place on this device'}
      disabled={saved.isPending} onPress={() => saved.isError ? void saved.refetch() : saved.toggle(place)}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: Colors.peachSubtle }}>
      <Bookmark size={19} color={Colors.peach} fill={active ? Colors.peach : 'transparent'} />
    </Pressable>
  );
}
