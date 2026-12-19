"""Build the native offline town and ZIP index from US Census Bureau public data.

Run with Python 3 and pyshp. The optional argument is a reusable download cache.
Gazetteer and TIGER/Line internal points represent areas, never user positions.
https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html
https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html
"""
import csv
import io
import json
import pathlib
import re
import sys
import tempfile
import urllib.request
import zipfile
from collections import defaultdict
import shapefile

root = pathlib.Path(__file__).resolve().parents[1] / 'native-shell/src/content'
base = 'https://www2.census.gov/geo/'
temp = tempfile.TemporaryDirectory()
cache = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else temp.name)
cache.mkdir(parents=True, exist_ok=True)


def download(name, path):
    dest = cache / (name + '.zip')
    if not dest.exists():
        urllib.request.urlretrieve(base + path, dest)
    return dest


def gazetteer(kind):
    path = download('places' if kind == 'place' else kind,
                    'docs/maps-data/data/gazetteer/2025_Gazetteer/2025_Gaz_' + kind + '_national.zip')
    with zipfile.ZipFile(path) as source, source.open(source.namelist()[0]) as file:
        yield from csv.DictReader(io.TextIOWrapper(file, encoding='utf-8-sig'), delimiter='|')


def point(row):
    return [round(float(row[key]) * 10000) for key in ('INTPTLAT', 'INTPTLONG')]


cities = defaultdict(list)
counties = {r['GEOID']: r['NAME'] for r in gazetteer('counties')}
for r in gazetteer('place'):
    name = re.sub(r' (?:CDP|city(?: and borough)?|town|village|municipality|borough|corporation|'
                  r'comunidad|zona urbana|(?:unified|consolidated|metropolitan) government|urban county)'
                  r'(?: \(balance\))?$', '', r['NAME'])
    cities[r['USPS']].append([name, r['GEOID'], *point(r)])
for r in gazetteer('cousubs'):
    # Many incorporated towns (especially in New England) only appear here.
    if r['FUNCSTAT'] == 'A' and r['NAME'].endswith((' town', ' township', ' plantation')):
        name = r['NAME'].removesuffix(' town')
        cities[r['USPS']].append([name, r['GEOID'], *point(r)])
for fips, code in [('60', 'AS'), ('66', 'GU'), ('69', 'MP'), ('78', 'VI')]:
    with shapefile.Reader(str(download(fips, f'tiger/TIGER2025/PLACE/tl_2025_{fips}_place.zip'))) as src:
        for r in src.iterRecords():
            cities[code].append([r.NAME, r.GEOID, *point(dict(INTPTLAT=r.INTPTLAT, INTPTLONG=r.INTPTLON))])

# One string per state. The picker need only decode matching rows for display.
index = {}
for code, rows in sorted(cities.items()):
    counts = defaultdict(int)
    for name, *_ in rows:
        counts[name] += 1
    packed = []
    for name, geoid, y, x in sorted(rows):
        if counts[name] > 1 and len(geoid) == 10:
            name += ', ' + counties[geoid[:5]]
        if '|' in name or len(name) > 100:
            raise ValueError(name)
        packed.append(f'{name}|{geoid}|{y}|{x}')
    index[code] = '\n'.join(packed)
zips = {r['GEOID']: point(r) for r in gazetteer('zcta')}
assert len(index) == 56 and len(zips) > 33000
for file, data in [('us-towns', index), ('us-zip-areas', zips)]:
    (root / (file + '.json')).write_text(json.dumps(data, ensure_ascii=False, indent=None,
                                                   separators=(',\n', ':')) + '\n')
print(sum(map(len, cities.values())), 'places and subdivisions,', len(zips), 'ZIP areas')
