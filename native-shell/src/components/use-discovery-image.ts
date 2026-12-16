import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { DiscoveryCard, DiscoveryImage } from '@/src/models';
import { edgeRequest } from '@/src/services/api';

// The same place can appear on three rails. Share a single renewal for a
// failed signed URL, and never renew the replacement recursively.
export function useDiscoveryImage(place?: DiscoveryCard | null) {
  const [failed, setFailed] = useState<string>();
  const original = place?.image;
  const renewal = useQuery({
    queryKey: ['discovery-image', place?.id, original?.url],
    enabled: Boolean(place && original?.source === 'google_places' && original.url === failed),
    retry: false,
    staleTime: Infinity,
    gcTime: 60_000,
    queryFn: async ({ signal }) => {
      if (!place) return null;
      const response = await edgeRequest<{ photos: { key: string; image: DiscoveryImage }[] }>(
        'explore-search', {
          signal,
          body: { photoCards: [{
            key: place.id, title: place.title, canonicalId: place.canonicalId,
            googlePlaceId: place.id.startsWith('google:') ? place.id.slice(7) : undefined,
          }] },
        },
      );
      return response.photos.find(photo => photo.key === place.id)?.image ?? null;
    },
  });
  const image = renewal.data ?? original;
  const unavailable = Boolean(failed && image?.url === failed &&
    (original?.source !== 'google_places' || failed !== original.url || renewal.isError || renewal.isSuccess));
  return { image: image?.url === failed ? null : image, fail: setFailed, unavailable };
}

export function photoCredit(image?: DiscoveryImage | null) {
  if (image?.source !== 'google_places') return '';
  return ['Google Maps', ...(image.authors ?? []).map(author => author.displayName).filter(Boolean)].join(' · ');
}
