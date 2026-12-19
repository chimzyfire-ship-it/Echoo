"""Build a separate ODbL index from regional OpenStreetMap PBFs. No user or provider data."""
import argparse
import collections
import datetime
import json
import math
import pathlib
import re
import uuid

import osmium

# Use explicit venue types. An amenity across the street, a name match, or a
# general sports centre is never evidence for a particular sport.
TYPES = {
    'amenity': {
        'cafe': 'cafes-specialty-coffee', 'restaurant': 'food', 'ice_cream': 'ice-cream-parlours',
        'fast_food': 'food', 'pub': '', 'bar': '', 'biergarten': '', 'marketplace': '',
        'music_venue': 'live-music-venues', 'library': '',
        'nightclub': 'nightclubs', 'theatre': 'theatre-cultural-performances',
        'boat_rental': 'boat-rentals', 'cinema': '', 'arts_centre': '', 'planetarium': 'planetariums',
    },
    'tourism': {
        'aquarium': 'aquariums', 'zoo': 'zoos-wildlife-parks', 'theme_park': 'amusement-parks',
        'museum': 'museums-exhibitions', 'gallery': 'art-galleries art-gallery-dates',
        'viewpoint': 'scenic-viewpoints', 'picnic_site': 'picnic-spots', 'camp_site': 'camping-grounds',
    },
    'leisure': {
        'escape_game': 'escape-rooms', 'bowling_alley': 'bowling', 'miniature_golf': 'mini-golf',
        'amusement_arcade': 'arcade-centres', 'fitness_centre': 'fitness-gyms', 'sauna': 'saunas-steam-rooms',
        'nature_reserve': 'nature-reserves-conservation-areas', 'horse_riding': 'horseback-riding',
        'trampoline_park': 'trampoline-parks', 'park': '', 'water_park': '',
    },
    'natural': {'beach': 'beaches-swimming-spots'},
    'garden:type': {'botanical': 'botanical-gardens'},
    'artwork_type': {'mural': 'street-art-murals'},
    'waterway': {'waterfall': 'waterfall-visits'},
    'shop': {'bakery': 'bakeries-patisseries', 'pastry': 'bakeries-patisseries', 'massage': 'massage-therapy'},
}
SPORTS = dict(tennis='tennis-courts', basketball='basketball-courts', soccer='football',
              pickleball='pickleball', padel='padel', curling='curling', badminton='badminton-courts',
              volleyball='volleyball-courts', boxing='boxing-gyms', yoga='yoga-studios-classes',
              karting='go-kart-racing', climbing='rock-climbing', ice_hockey='ice-hockey',
              swimming='swimming-pools', skateboard='skate-parks')
CENTRES = {
    'Vancouver': (49.2827, -123.1207), 'Montreal': (45.5017, -73.5673),
    'Ottawa': (45.4215, -75.6972), 'Halifax': (44.6488, -63.5752), 'Calgary': (51.0447, -114.0719),
    'Toronto': (43.6532, -79.3832), 'London': (51.5074, -0.1278), 'Leeds': (53.8008, -1.5491),
    'Liverpool': (53.4084, -2.9916), 'Manchester': (53.4808, -2.2426), 'Glasgow': (55.8642, -4.2518),
    'Bristol': (51.4545, -2.5879), 'Birmingham': (52.4862, -1.8904), 'Edinburgh': (55.9533, -3.1883),
}


def classify(t):
    if (t.get('access') in ('private', 'no', 'members', 'permit') or t.get('disused') == 'yes'
            or t.get('abandoned') == 'yes' or t.get('construction') or t.get('end_date')
            or t.get('name', '').lower().startswith(('closed', 'disused', 'former '))):
        return
    if t.get('leisure') in ('pitch', 'sports_centre', 'fitness_centre', 'sports_hall', 'ice_rink'):
        sport = t.get('sport', '')
        if sport in SPORTS:
            tags = [SPORTS[sport]]
            if sport in ('tennis', 'basketball') and t.get('access') == 'yes' and t.get('fee') == 'no':
                tags.append('public-' + SPORTS[sport])
            if sport == 'climbing' and t.get('leisure') == 'sports_centre':
                tags.append('climbing-gyms')
            return sport, tags
    for key, values in TYPES.items():
        kind = t.get(key)
        if kind in values:
            if kind == 'fitness_centre' and t.get('sport') not in (None, 'fitness', 'weightlifting'):
                continue
            return kind.replace('_', ' '), values[kind].split()


def candidates(path):
    # Keep one reference per way, then recover just these nodes in a second
    # pass, avoiding a country-sized node-location cache on a small runner.
    ways = collections.defaultdict(list)
    stream = osmium.FileProcessor(str(path), osmium.osm.NODE | osmium.osm.WAY)
    for obj in stream.with_filter(osmium.filter.KeyFilter('name')).with_filter(osmium.filter.KeyFilter(*TYPES)):
        tags = dict(obj.tags)
        match = classify(tags)
        if not match:
            continue
        if obj.is_node() and obj.location.valid():
            yield obj.location.lat, obj.location.lon, 'node/' + str(obj.id), tags, match
        elif obj.is_way() and len(obj.nodes):
            ways[obj.nodes[0].ref].append(('way/' + str(obj.id), tags, match))
    for node in osmium.FileProcessor(str(path), osmium.osm.NODE).with_filter(osmium.filter.IdFilter(ways.keys())):
        if node.location.valid():
            for row in ways[node.id]:
                yield node.location.lat, node.location.lon, *row


def extract(path, country):
    area = path.name.split('.')[0]
    # Retain every distinct venue. Search already limits the response by
    # distance and category. A geographic quota drops entire neighbourhoods.
    venues = {}
    today = datetime.date.today().isoformat()
    for lat, lng, ref, t, (kind, tags) in candidates(path):
        accepted = {country}
        if country == 'US':
            # Territories also use their own ISO country codes in OSM.
            territory = {'puerto-rico': 'PR', 'us-virgin-islands': 'VI', 'guam': 'GU',
                         'american-samoa': 'AS', 'northern-mariana-islands': 'MP'}.get(area)
            if territory:
                accepted.add(territory)
        if area in CENTRES:
            y, x = CENTRES[area]
            # Bound urban extracts that extend over an international border.
            if math.hypot(lat-y, (lng-x)*math.cos(math.radians(y))) > (0.22 if area == 'Vancouver' else 0.37):
                continue
        if area == 'ireland-and-northern-ireland' and not re.match(r'^BT\d', t.get('addr:postcode', '')):
            continue
        if t.get('addr:country', country).strip().upper() not in accepted:
            continue
        name = t['name'].strip()
        if len(name) < 3 or len(name) > 150:
            continue
        city = t.get('addr:city', '')[:90]
        street = ' '.join(filter(None, [t.get('addr:housenumber'), t.get('addr:street')]))
        address = ', '.join(filter(None, [street, city, t.get('addr:postcode')]))
        website = t.get('website', t.get('contact:website', ''))
        details = {k: v for k, v in {
            'region': area if country == 'US' else t.get('addr:state', '')[:80],
            'address': address[:240], 'website': website if re.fullmatch(r'https://[^\s]{3,480}', website) else '',
            'fee': t.get('fee') if t.get('fee') in ('yes', 'no') else '',
            'phone': t.get('phone', t.get('contact:phone', ''))[:55],
            'hours': t.get('opening_hours', '')[:145],
        }.items() if v}
        opened = t.get('opening_date', '')
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}', opened):
            if opened > today:
                continue
            details['opened'] = opened
        record = dict(id=str(uuid.uuid5(uuid.NAMESPACE_URL, 'https://www.openstreetmap.org/' + ref)),
                      ref=ref, country=country, lat=lat, lng=lng, title=name, city=city, kind=kind,
                      tags=tags, details=details)
        key = (name.casefold(), round(lat, 3), round(lng, 3))
        prior = venues.get(key)
        if not prior or len(details) > len(prior['details']):
            venues[key] = record
    yield from venues.values()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('files', nargs='+', type=pathlib.Path)
    parser.add_argument('--country', choices=['CA', 'GB', 'US'], required=True)
    args = parser.parse_args()
    for source in args.files:
        rows = list(extract(source, args.country))
        print(source.name, len(rows), flush=True)
        if not rows:
            raise ValueError('Empty extract')
        source.with_suffix('.json').write_text(json.dumps(rows, ensure_ascii=False))
