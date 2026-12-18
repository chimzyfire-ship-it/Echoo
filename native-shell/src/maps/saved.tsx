import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Heart } from 'lucide-react-native';
import { Alert, View, Pressable, Text } from 'react-native';
import type { DiscoveryCard } from '../models';
import { useAuth } from '../providers/auth-provider';
import { cachePlace } from '../services/place-cache';
import { applyEdit, reconcile, readLibrary, type Library, type Reaction } from '../services/place-reactions';
import { compactCount, likeCount } from '../services/like-counts';
import { Colors, Fonts } from '../theme/tokens';
import { triggerHaptic } from '../utils/haptics';

const pending = new Map<string, number>();
export function useLibrary() {
  const { user } = useAuth();
  const owner = user?.id ?? '';
  const client = useQueryClient();
  const queryKey = ['place-library', owner];
  const result = useQuery({
    queryKey,
    enabled: !!owner,
    staleTime: 120000,
    retry: false,
    networkMode: 'always',
    queryFn: async ({ signal }) => {
      const local = await readLibrary(owner);
      if (!signal.aborted && !client.getQueryData(queryKey)) client.setQueryData(queryKey, local);
      const synced = await reconcile(owner);
      if (!synced.offline)
        for (const edit of local.pending) {
          if (edit.kind === 'liked') void client.invalidateQueries({ queryKey: ['like-count', edit.place_id] });
        }
      return synced;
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
    void reconcile(owner, update)
      .then((data) => {
        if (pending.get(owner) === next) client.setQueryData(queryKey, data);
        if (!data.offline && row.kind === 'liked')
          void client.invalidateQueries({ queryKey: ['like-count', row.place_id] });
      })
      .catch(() => {
        if (pending.get(owner) === next) void client.invalidateQueries({ queryKey });
        Alert.alert('Could not save on this device', 'Please try again.');
      });
  }
  return { ...result, edit };
}

export function useSavedPlaces() {
  const library = useLibrary();
  const data = useMemo(() => library.data?.rows.filter((r) => r.kind === 'saved').map((r) => r.place_id), [library.data]);
  return { ...library, data };
}

type ButtonProps = { place: DiscoveryCard; compact?: boolean };
function ReactionButton({ place, kind, compact }: ButtonProps & { kind: Reaction['kind'] }) {
  const library = useLibrary();
  const place_id = place.canonicalId || place.id;
  const active = library.data?.rows.some((r) => r.kind === kind && r.place_id === place_id) ?? false;
  const heart = kind === 'liked';
  const { data: count } = useQuery({
    queryKey: ['like-count', place_id],
    enabled: heart && !!library.data && !!place_id,
    queryFn: () => likeCount(place_id),
    staleTime: 60000,
    retry: false,
  });
  const Icon = heart ? Heart : Bookmark;
  const color = active ? (heart ? Colors.error : Colors.peach) : Colors.ink;
  const label = heart ? (active ? 'Unlike' : 'Like') : active ? 'Unsave' : 'Save';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={
        library.isError
          ? 'Retry loading places'
          : label + ' ' + place.title + (heart && count != null ? ', ' + count + ' likes' : '')
      }
      disabled={!library.data && !library.isError}
      onPress={() => {
        if (library.isError) return void library.refetch();
        cachePlace(place);
        library.edit({ place_id, kind, collection: '' }, active);
      }}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ scale: pressed ? 0.87 : 1 }],
        borderRadius: 22,
        backgroundColor: compact ? 'transparent' : Colors.glassBackground,
      })}
    >
      <View
        style={{
          alignItems: 'center',
          gap: 1,
          ...(compact && { padding: 5, borderRadius: 16, backgroundColor: Colors.glassBackground }),
        }}
      >
        <Icon
          size={compact ? 17 : 19}
          color={color}
          fill={active ? color : 'transparent'}
        />
        {heart && count != null && (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ fontFamily: Fonts.uiSemiBold, fontSize: 11, lineHeight: 13, color: Colors.ink, maxWidth: 34 }}
          >
            {compactCount(count)}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

export const SavePlace = (props: ButtonProps) => <ReactionButton {...props} kind="saved" />;
export const LikePlace = (props: ButtonProps) => <ReactionButton {...props} kind="liked" />;
