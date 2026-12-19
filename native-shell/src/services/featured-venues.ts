import { Image } from 'react-native';
import type { DiscoveryCard, EchooLocation, Market } from '../models';
import { SELECTABLE_MUNICIPALITIES } from './location';

type Venue = Pick<
  DiscoveryCard,
  'title' | 'category' | 'description' | 'city' | 'region' | 'address' | 'website'
> & {
  id: string;
  country: Market['country'];
  latitude: number;
  longitude: number;
  asset: number;
};

// Each asset depicts the named destination. These are independent listings,
// never substitute images for a feed result. See assets/PHOTOGRAPHY.md.
const venues: Venue[] = [
  {
    id: 'cn-tower',
    title: 'CN Tower',
    category: 'Observation deck',
    city: 'Toronto',
    region: 'Ontario',
    country: 'CA',
    address: '290 Bremner Boulevard, Toronto',
    latitude: 43.6426,
    longitude: -79.3871,
    description:
      'Look across downtown Toronto, the islands and Lake Ontario from the tower’s observation levels.',
    website: 'https://www.cntower.ca/',
    asset: require('../../assets/features/cn-tower.jpg'),
  },
  {
    id: 'steam-clock',
    title: 'Gastown Steam Clock',
    category: 'Landmark',
    city: 'Vancouver',
    region: 'British Columbia',
    country: 'CA',
    address: 'Water Street and Cambie Street, Vancouver',
    latitude: 49.2844,
    longitude: -123.1089,
    description:
      'Stop on the cobbled stretch of Water Street to hear the steam whistles mark the quarter hour.',
    asset: require('../../assets/features/steam-clock.jpg'),
  },
  {
    id: 'chateau-frontenac',
    title: 'Fairmont Le Château Frontenac',
    category: 'Historic hotel',
    city: 'Québec City',
    region: 'Québec',
    country: 'CA',
    address: '1 rue des Carrières, Québec',
    latitude: 46.812,
    longitude: -71.205,
    description: 'Walk along Dufferin Terrace beside the château for views over the St. Lawrence River.',
    website: 'https://www.chateau-frontenac.com/',
    asset: require('../../assets/features/chateau-frontenac.jpg'),
  },
  {
    id: 'london-eye',
    title: 'London Eye',
    category: 'Observation wheel',
    city: 'London',
    region: 'England',
    country: 'GB',
    address: 'Riverside Building, County Hall, Westminster Bridge Road, London',
    latitude: 51.5033,
    longitude: -0.1196,
    description: 'See the Thames, Westminster and the South Bank from a glass pod above the river.',
    website: 'https://www.londoneye.com/',
    asset: require('../../assets/features/london-eye.jpg'),
  },
  {
    id: 'edinburgh-castle',
    title: 'Edinburgh Castle',
    category: 'Castle',
    city: 'Edinburgh',
    region: 'Scotland',
    country: 'GB',
    address: 'Castlehill, Edinburgh',
    latitude: 55.9486,
    longitude: -3.1999,
    description: 'Follow the Royal Mile up to Castle Rock for the historic fortress and views over Edinburgh.',
    website: 'https://www.edinburghcastle.scot/',
    asset: require('../../assets/features/edinburgh-castle.jpg'),
  },
  {
    id: 'tower-bridge',
    title: 'Tower Bridge',
    category: 'Landmark',
    city: 'London',
    region: 'England',
    country: 'GB',
    address: 'Tower Bridge Road, London',
    latitude: 51.5055,
    longitude: -0.0754,
    description:
      'Explore the high walkways above the Thames and the Victorian engine rooms beneath the bridge.',
    website: 'https://www.towerbridge.org.uk/',
    asset: require('../../assets/features/tower-bridge-venue.jpg'),
  },
  {
    id: 'liberty',
    title: 'Statue of Liberty',
    category: 'National monument',
    city: 'New York',
    region: 'New York',
    country: 'US',
    address: 'Liberty Island, New York',
    latitude: 40.6892,
    longitude: -74.0445,
    description: 'Take the ferry to Liberty Island to see the statue and look back across New York Harbor.',
    website: 'https://www.nps.gov/stli/',
    asset: require('../../assets/features/liberty.jpg'),
  },
  {
    id: 'lincoln-memorial',
    title: 'Lincoln Memorial',
    category: 'Memorial',
    city: 'Washington, DC',
    region: 'District of Columbia',
    country: 'US',
    address: '2 Lincoln Memorial Circle NW, Washington, DC',
    latitude: 38.8893,
    longitude: -77.0502,
    description: 'Climb the steps at the west end of the National Mall for a view down the Reflecting Pool.',
    website: 'https://www.nps.gov/linc/',
    asset: require('../../assets/features/lincoln-memorial.jpg'),
  },
  {
    id: 'miami-beach',
    title: 'South Beach',
    category: 'Beach',
    city: 'Miami Beach',
    region: 'Florida',
    country: 'US',
    address: 'Ocean Drive and 10th Street, Miami Beach',
    latitude: 25.7803,
    longitude: -80.1294,
    description: 'Walk from Lummus Park toward the ocean to see the colorful lifeguard towers along the sand.',
    asset: require('../../assets/features/miami-beach.jpg'),
  },
  {
    id: 'battersea',
    title: 'Battersea Power Station',
    category: 'Shopping and dining',
    city: 'London',
    region: 'England',
    country: 'GB',
    address: 'Circus Road West, London',
    latitude: 51.4818,
    longitude: -0.1446,
    description: 'Explore the restored turbine halls and riverside promenade beside the Thames.',
    website: 'https://batterseapowerstation.co.uk/',
    asset: require('../../assets/features/battersea.jpg'),
  },
  {
    id: 'palace-of-fine-arts',
    title: 'Palace of Fine Arts',
    category: 'Landmark',
    city: 'San Francisco',
    region: 'California',
    country: 'US',
    address: '3601 Lyon Street, San Francisco',
    latitude: 37.802,
    longitude: -122.4484,
    description: 'Walk around the lagoon and under the rotunda in San Francisco’s Marina District.',
    website: 'https://palaceoffinearts.com/',
    asset: require('../../assets/features/palace-of-fine-arts.jpg'),
  },
];

function card({ asset, ...venue }: Venue): DiscoveryCard {
  return {
    ...venue,
    id: 'editorial:' + venue.id,
    source: 'editorial',
    type: 'place',
    canonicalId: null,
    distanceMeters: null,
    startsAt: null,
    placement: null,
    community: null,
    features: [],
    image: {
      url: Image.resolveAssetSource(asset)?.uri ?? 'editorial:' + venue.id,
      alt: venue.title,
      source: 'editorial',
      asset,
    },
  };
}

export function featuredVenueById(id: string) {
  const venue = venues.find((item) => 'editorial:' + item.id === id);
  return venue ? card(venue) : null;
}

export function featuredVenues(location: EchooLocation) {
  const town = !location.market && SELECTABLE_MUNICIPALITIES.find((item) => item.name === location.city);
  const lat = location.latitude ?? location.market?.lat ?? (town ? town.latitude : undefined);
  const lng = location.longitude ?? location.market?.lng ?? (town ? town.longitude : undefined);
  function distance(v: Venue) {
    if (v.city === location.city) return -1;
    if (lat == null || lng == null) return 0;
    const radians = Math.PI / 180;
    return (
      Math.sin(((lat - v.latitude) * radians) / 2) ** 2 +
      Math.cos(lat * radians) *
        Math.cos(v.latitude * radians) *
        Math.sin(((lng - v.longitude) * radians) / 2) ** 2
    );
  }
  return venues
    .filter((v) => v.country === (location.market?.country ?? 'CA'))
    .sort((a, b) => distance(a) - distance(b))
    .map(card);
}

export function photoVenues(cards: DiscoveryCard[], country: Market['country']) {
  const seen = new Set<string>();
  return cards.filter((place) => {
    const key = place.canonicalId || place.id;
    if (
      place.type !== 'place' ||
      place.placement?.sponsored ||
      (place.country && place.country !== country) ||
      seen.has(key)
    )
      return false;
    if (![place.image, ...(place.gallery ?? [])].some((photo) => /^https?:\/\//i.test(photo?.url ?? '')))
      return false;
    seen.add(key);
    return true;
  });
}
