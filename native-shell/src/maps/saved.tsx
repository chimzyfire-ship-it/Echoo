import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Heart } from 'lucide-react-native';
import { Alert, View, Pressable } from 'react-native';
import type { DiscoveryCard } from '../models';
import { useAuth } from '../providers/auth-provider';
import { cachePlace } from '../services/place-cache';
import { applyEdit, reconcile, readLibrary, type Library, type Reaction } from '../services/place-reactions';
import { Colors } from '../theme/tokens';
import { triggerHaptic } from '../utils/haptics';

const pending = new Map<string, number>();
export function useLibrary() {
  const { user } = useAuth();
  const owner = user?.id ?? '';
  const client = useQueryClient();
  const queryKey = ['place-library', owner];
  const result = useQuery({
    queryKey, enabled: !!owner, staleTime: 120000, retry: false, networkMode: 'always',
    queryFn: async ({ signal }) => {
      const local = await readLibrary(owner);
      if (!signal.aborted && !client.getQueryData(queryKey)) client.setQueryData(queryKey, local);
      return reconcile(owner);
    },
  });
  function edit(row: Reaction, remove: boolean) {
    if (!owner) return;
    void client.cancelQueries({ queryKey });
    const library = client.getQueryData<Library>(queryKey);
    if (!library) return;
    const update = { ...row, remove };
    client.setQueryData(queryKey, applyEdit(library, update));
    void triggerHaptic.selection();
    const next = (pending.get(owner) || 0) + 1;
    pending.set(owner, next);
    void reconcile(owner, update).then(data => {
      if (pending.get(owner) === next) client.setQueryData(queryKey, data);
    }).catch(() => {
      if (pending.get(owner) === next) void client.invalidateQueries({queryKey});
      Alert.alert('Could not save on this device', 'Please try again.');
    });
  }
  return { ...result, edit };
}

export function useSavedPlaces() {
  const library = useLibrary();
  return { ...library, data: library.data?.rows.filter(r => r.kind === 'saved').map(r => r.place_id) };
}

type ButtonProps = { place: DiscoveryCard; compact?: boolean };
function ReactionButton({ place, kind, compact }: ButtonProps & { kind: Reaction['kind'] }) {
  const library = useLibrary();
  const place_id = place.canonicalId || place.id;
  const active = library.data?.rows.some(r => r.kind === kind && r.place_id === place_id) ?? false;
  const heart = kind === 'liked';
  const Icon = heart ? Heart : Bookmark;
  const color = heart && active ? '#FF918B' : Colors.ink;
  const label = heart ? active ? 'Unlike' : 'Like' : active ? 'Unsave' : 'Save';
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }}
      accessibilityLabel={library.isError ? 'Retry loading places' : label + ' ' + place.title}
      disabled={!library.data && !library.isError}
      onPress={() => {
        if (library.isError) return void library.refetch();
        cachePlace(place);
        library.edit({ place_id, kind, collection: '' }, active);
      }}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
        transform: [{ scale: pressed ? 0.87 : 1 }], borderRadius: 22, backgroundColor: compact ? 'transparent' : '#201B19D9' })}>
      <View style={compact && {padding:7, borderRadius:16, backgroundColor:'#161411CD'}}>
        <Icon size={compact ? 15 : 19} color={color} fill={active ? color : 'transparent'} />
      </View>
    </Pressable>
  );
}

export const SavePlace = (props: ButtonProps) => <ReactionButton {...props} kind="saved" />;
export const LikePlace = (props: ButtonProps) => <ReactionButton {...props} kind="liked" />;
