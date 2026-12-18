import type { DiscoveryFeed, EchooLocation, SearchArea } from '../models';
import { getDiscovery } from './api';
import { cultureQueryFor, cultureQueryForIntent, type CultureCountry } from './culture';
import { discoveryCategoryRequest } from './discover-categories';

// The list and map share pages and in-flight work. Only a submitted viewport
// creates a separate query, so moving the camera never calls Places.
export function discoveryQuery(
  intent: string,
  search: string,
  location: EchooLocation,
  culture: CultureCountry | null,
  mapArea?: SearchArea,
  activity?: string,
) {
  const category = discoveryCategoryRequest(intent, search);
  return {
    queryKey: [
      'discover',
      category.intent,
      intent,
      search,
      location.market,
      location.city,
      location.latitude,
      location.longitude,
      culture?.slug ?? '',
      ...(mapArea ? [mapArea] : []),
      ...(activity ? ['activity', activity] : []),
    ],
    staleTime: search ? 120_000 : 300_000,
    gcTime: search ? 300_000 : 900_000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (
      lastPage: DiscoveryFeed,
      _pages: DiscoveryFeed[],
      _lastParam: string | undefined,
      pageParams: (string | undefined)[],
    ) => {
      const cursor = lastPage.all.nextCursor;
      return lastPage.all.hasMore && cursor && !pageParams.includes(cursor) ? cursor : undefined;
    },
    queryFn: ({ signal, pageParam }: { signal: AbortSignal; pageParam?: string }) =>
      getDiscovery(
        {
          intent: category.intent,
          query: search
            ? culture
              ? cultureQueryFor(search, culture)
              : search
            : category.query
              ? cultureQueryFor(category.query, culture)
              : cultureQueryForIntent(category.intent, '', culture),
          location,
          mapArea,
          activity,
          cultureSlug: culture?.slug,
          cursor: pageParam,
        },
        signal,
      ),
  };
}
