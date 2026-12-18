"""City of Red Deer open data. https://data.reddeer.ca/about"""
import datetime as dt
import json
import pathlib
import re
import subprocess
import xml.etree.ElementTree as ET
import zipfile
from zoneinfo import ZoneInfo


def address_key(value):
    value = ' '.join(value.upper().replace('.', '').split())
    street, _, suffix = value.rpartition(' ')
    suffix = {'AV': 'AVENUE', 'AVE': 'AVENUE', 'ST': 'STREET', 'DR': 'DRIVE',
              'BL': 'BOULEVARD', 'BLVD': 'BOULEVARD', 'RD': 'ROAD'}.get(suffix, suffix)
    return street + ' ' + suffix


def addresses(path):
    # Match only a unique civic address. Never pin an event at the city centre.
    points = {}
    with zipfile.ZipFile(path) as archive, archive.open('doc.kml') as file:
        for _, node in ET.iterparse(file):
            if not node.tag.endswith('}Placemark'):
                continue
            # The KML uses x,y geometry. The extra Lat and Long attributes
            # in this export are transposed, so read the actual point.
            address = node.findtext('.//{*}SimpleData[@name="Address"]')
            coords = node.findtext('.//{*}Point/{*}coordinates')
            node.clear()
            if not address or not coords:
                continue
            lng, lat = map(float, coords.split(',')[:2])
            if 52.18 < lat < 52.36 and -113.95 < lng < -113.70:
                points.setdefault(address_key(address), set()).add((lat, lng))
    return {key: next(iter(values)) for key, values in points.items() if len(values) == 1}


def occurrences(rows, points):
    zone = 'America/Edmonton'

    def local(value):
        return dt.datetime.strptime(value, '%Y%m%d%H%M%S').replace(tzinfo=ZoneInfo(zone))

    for row in rows:
        if row.get('EventApproved') is not True or row.get('AllDayEvent') is not False:
            continue
        address = (row.get('StreetAddress') or '').strip()
        venue = (row.get('Venue') or '').strip()
        title = (row.get('Title') or '').strip()
        point = points.get(address_key(address))
        if not point or not title or not venue or not re.match(r'^Red Deer\b', row.get('City') or '', re.I):
            continue
        if not isinstance(row.get('Id'), int) or re.search(r'\bcancell?ed\b|\bpostponed\b', title, re.I):
            continue
        try:
            start, end = local(row['StartTime']), local(row['EndTime'])
        except (KeyError, TypeError, ValueError):
            continue
        if end <= start:
            continue
        key = str(row['Id'])
        yield dict(id='reddeer-'+key, source='City of Red Deer', title=title,
                   venue=venue+', '+address, country='CA', city='Red Deer', zone=zone,
                   lat=point[0], lng=point[1], starts=start.isoformat(), ends=end.isoformat(),
                   category='Community event', price=None, url='https://reddeerevents.ca/Events/Details/'+key)


def reddeer():
    for dataset in ('events/download/json', 'parceladdresses/download/kmz'):
        subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '180',
                        'https://data.reddeer.ca/datasets/'+dataset,
                        '-o', 'reddeer.'+dataset.split('/')[-1]], check=True)
    yield from occurrences(json.loads(pathlib.Path('reddeer.json').read_bytes()), addresses('reddeer.kmz'))
