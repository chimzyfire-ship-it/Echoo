import type { Region } from 'react-native-maps';
import type { EchooProfile } from '../models';
import { cost } from '../services/activities';
import { dateMatch } from '../services/browse';
import { surpriseProfileAffinity } from '../services/surprise';
import { opening, type Cluster, type MapItem } from './model';

export type Highlight = 'live' | 'trending' | 'tonight' | 'saved' | 'free' | 'personal';
export type Bubble = { photo?: string; reason?: Highlight };
export const descriptions: Record<Highlight, string> = {
  live: 'Happening now',
  trending: 'Trending this week',
  tonight: 'Tonight',
  saved: 'Saved',
  free: 'Free entry',
  personal: 'For you',
};
const weight: Record<Highlight, number> = { live: 7, trending: 6, tonight: 5, saved: 4, free: 3, personal: 2 };

export function highlight(
  item: MapItem,
  now: number,
  zone: string,
  saved: ReadonlySet<string>,
  profile?: EchooProfile | null,
): Highlight | undefined {
  const p = item.place;
  if (!p || p.placement?.sponsored) return;
  if (p.type === 'event' && p.startsAt?.includes('T')) {
    if (Date.parse(p.startsAt) <= now && Date.parse(p.endsAt || '') > now) return 'live';
    if (dateMatch(p.startsAt, 'tonight', now, zone)) return 'tonight';
  }
  if (p.trending === true) return 'trending';
  if (saved.has(item.id)) return 'saved';
  if (cost(p) === 'Free') return 'free';
  if (profile && surpriseProfileAffinity(profile, p) >= 0.65) return 'personal';
}

// Rank only the already filtered, provider-safe markers inside the viewport.
// No requests on camera movement. Keep counts, numbered stops and shared
// entrances intact. Nearby icons and other bubbles need their own tap space.
export function mapBubbles(
  groups: Cluster[],
  region: Region,
  size: { width: number; height: number },
  selected: string | undefined,
  now: number,
  zone: string,
  saved: ReadonlySet<string>,
  profile?: EchooProfile | null,
) {
  const result = new Map<string, Bubble>();
  const { width, height } = size;
  if (width <= 0 || height <= 0 || region.longitudeDelta <= 0 || region.latitudeDelta <= 0) return result;
  const budget = Math.min(8, Math.max(1, Math.floor((width * height) / 20500)));
  const points = groups.map((group) => ({
    group,
    x: width * (0.5 + (group.longitude - region.longitude) / region.longitudeDelta),
    y: height * (0.5 - (group.latitude - region.latitude) / region.latitudeDelta),
  }));
  const candidates = points
    .flatMap((point) => {
      const { group, x, y } = point;
      const item = group.items[0];
      const p = item?.place;
      if (group.items.length !== 1 || !p || p.placement?.sponsored) return [];
      const chosen = selected === item.id;
      if (!chosen && (opening(p, now) === 'Closed' || x < 30 || x > width - 30 || y < 30 || y > height - 30))
        return [];
      const reason = highlight(item, now, zone, saved, profile);
      // A photo with named contributors only appears beside its credited preview.
      const photo =
        p.image?.url && /^https:\/\//i.test(p.image.url) && (chosen || !p.image.authors?.length)
          ? p.image.url
          : undefined;
      if (!reason && !photo) return [];
      const score = (chosen ? 100 : 0) + (reason ? weight[reason] : 0) + (photo ? 1.5 : 0);
      return [{ point, id: item.id, reason, photo, score, chosen }];
    })
    .sort((a, b) => b.score - a.score);
  const placed: typeof points = [];
  for (const candidate of candidates) {
    if (placed.length >= budget) break;
    const { point, id, reason, photo, chosen } = candidate;
    const distance = (other: typeof point) => Math.hypot(point.x - other.x, point.y - other.y);
    if (
      !chosen &&
      (placed.some((p) => distance(p) < 82) || points.some((p) => p !== point && distance(p) < 54))
    )
      continue;
    placed.push(point);
    result.set(id, { photo, reason });
  }
  return result;
}
