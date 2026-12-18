import type { DiscoveryCard } from '../models';
import { cost } from '../services/activities';
import { opening, priceBand } from './model';

export const moods = [
  {
    key: 'romantic',
    label: 'Romantic',
    query: 'romantic restaurants and wine bars',
    note: 'Date spots & wine bars',
  },
  {
    key: 'adventure',
    label: 'Adventurous',
    query: 'climbing kayaking and outdoor adventure',
    note: 'Climbing & paddling',
  },
  { key: 'hungry', label: 'Hungry', query: 'restaurants and street food', note: 'Restaurants & markets' },
  { key: 'peaceful', label: 'Peaceful', query: 'gardens and nature walks', note: 'Parks & gardens' },
  { key: 'social', label: 'Social', query: 'live music and comedy venues', note: 'Gigs & comedy' },
  { key: 'spontaneous', label: 'Spontaneous', query: 'things to do open now', note: 'Open right now' },
  { key: 'budget', label: 'On a budget', query: 'free things to do', note: 'Free & inexpensive' },
  { key: 'rain', label: 'Rainy day', query: 'indoor activities and museums', note: 'Indoor escapes' },
  { key: 'friends', label: 'With friends', query: 'bowling karaoke escape rooms', note: 'Games & karaoke' },
  { key: 'family', label: 'Family day', query: 'family attractions for children', note: 'Family attractions' },
  { key: 'late', label: 'Late night', query: 'late night food and bars open now', note: 'Still open late' },
  { key: 'solo', label: 'Solo', query: 'art galleries and bookshops', note: 'Books, cafés & art' },
] as const;
export type Mood = (typeof moods)[number];

const patterns = {
  romantic:
    /\b(romantic|date night|fine dining|wine bar|rooftop|cocktail bar|couples spa|bistro|sunset viewpoint|bar a vin)\b/,
  adventure:
    /\b(climbing|kayak\w*|ziplin\w*|boulder\w*|canoe\w*|rafting|paintball|paddleboard\w*|hiking|escalade|tyrolienne)\b/,
  hungry:
    /\b(restaurant\w*|food (truck|court|market|hall)|street food|bistro|brunch|diner|deli|pizzeria|takeaway|poutine|cantine)\b/,
  peaceful:
    /\b(park|parks|garden\w*|nature reserve|trail\w*|botanical|arboretum|meditation|conservation area|parc|jardin|sentier)\b/,
  social:
    /\b(live music|concert\w*|comedy|jazz|music venue|dance club|nightclub|open mic|pub quiz|cabaret|stand up|spectacle)\b/,
  rain: /\b(indoor|arcade|cinema|theat\w*|museum|gallery|bowling|escape room|aquarium|trampoline|laser tag|karaoke|billiards?|virtual reality|climbing gym|musee|galerie|quilles)\b/,
  friends:
    /\b(bowling|karaoke|escape rooms?|board game\w*|laser tag|billiards?|arcade|go kart\w*|mini golf|tenpin|quilles|jeux de societe)\b/,
  family:
    /\b(family friendly|children\w*|kids|playground|aquarium|zoo|amusement park|science (centre|center)|petting farm|soft play|enfants)\b/,
  solo: /\b(library|museum|cafe|coffee shop|art gallery|book\s*(shop|store)|bibliotheque|librairie|musee|galerie)\b/,
};

// Provider text search supplies candidates, never proof of a mood match.
export function matchesMood(p: DiscoveryCard, key: Mood['key'], now: number) {
  if (key === 'spontaneous') return opening(p, now).startsWith('Open');
  if (key === 'late') return opening(p, now) === 'Open late';
  if (key === 'budget') return cost(p) === 'Free' || priceBand(p) === 1;
  const text = [p.category, p.title, ...p.features]
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_-]/g, ' ');
  if (
    key === 'peaceful' &&
    /car park|parking|restaurant|cafe|garden cent|hotel|theme park|amusement park|retail park/.test(text)
  )
    return false;
  if (key === 'rain' && /outdoor|open air/.test(text)) return false;
  return patterns[key].test(text);
}

export function suggestedMood(hour: number, rain: boolean) {
  if (rain) return 'rain';
  if (hour >= 22 || hour < 5) return 'late';
  if (hour < 11) return 'peaceful';
  if (hour < 14 || (hour >= 17 && hour < 19)) return 'hungry';
  return hour < 17 ? 'adventure' : 'social';
}
