import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { DiscoveryCard, DiscoveryImage } from '@/src/models';
import { edgeRequest } from '@/src/services/api';

// The same place can appear on three rails. Share a single renewal for a
// failed signed URL, and never renew the replacement recursively.
export function useDiscoveryImage(place?: DiscoveryCard | null) {
  const [failed = [], setFailed] = useState<string[]>([]);
  const original = place?.image;
  const next = [original, ...(place?.gallery ?? [])].find(photo => photo?.url && !failed.includes(photo.url));
  const renewal = useQuery({
    queryKey: ['discovery-image', place?.id, original?.url],
    enabled: Boolean(place && original?.source === 'google_places' && !next && failed.includes(original.url) && failed.every(url => url === original.url || place.gallery?.some(photo => photo.url === url))),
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
  const image = next ?? renewal.data;
  const usable = image && !failed.includes(image.url) ? image : null;
  const unavailable = !usable && failed.length > 0 &&
    (original?.source !== 'google_places' || !!renewal.data || renewal.isError || renewal.isSuccess);
  return { image: usable, fail: (url: string) => setFailed([...failed, url]), unavailable };
}
export function photoCredit(image?: DiscoveryImage | null) {
  if (image?.source !== 'google_places') return '';
  return ['Google Maps', ...(image.authors ?? []).map(author => author.displayName).filter(Boolean)].join(' · ');
}
