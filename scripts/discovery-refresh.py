"""Refresh named, allowlisted sources. Credentials go only to Echoo's ingestion endpoint."""
import base64
import gzip
import math
import datetime
import json
import os
import pathlib
import subprocess
import sys
import time
import urllib.error
import urllib.request

endpoint = 'https://dlezregdjpdqmooubwvl.supabase.co/functions/v1/discovery-ops'
root = pathlib.Path(__file__).resolve().parent
secret = os.environ.get('ONTARIO_INGESTION_SECRET')
canada = ('alberta british-columbia manitoba new-brunswick newfoundland-and-labrador northwest-territories '
           'nova-scotia nunavut ontario prince-edward-island quebec saskatchewan yukon '
           ).split()
uk = 'england scotland wales ireland-and-northern-ireland'.split()
us = (
    'alabama alaska arizona arkansas california colorado connecticut delaware district-of-columbia '
    'florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland '
    'massachusetts michigan minnesota mississippi missouri montana nebraska nevada new-hampshire '
    'new-jersey new-mexico new-york north-carolina north-dakota ohio oklahoma oregon pennsylvania '
    'puerto-rico rhode-island south-carolina south-dakota tennessee texas us-virgin-islands utah '
    'vermont virginia washington west-virginia wisconsin wyoming '
).split()
pacific = ['american-samoa', 'guam', 'northern-mariana-islands']
regions = canada + uk + us + pacific


def extract_source(name):
    if name not in regions:
        raise ValueError('Unknown region')
    if name in pacific:
        slug = name.replace('-', '_')
        return 'US', f'https://download.openstreetmap.fr/extracts/oceania/{slug}-latest.osm.pbf'
    if name in us:
        country, folder = 'US', 'north-america/us'
    elif name in canada:
        country, folder = 'CA', 'north-america/canada'
    else:
        country = 'GB'
        folder = 'europe' if name == 'ireland-and-northern-ireland' else 'europe/united-kingdom'
    return country, f'https://download.geofabrik.de/{folder}/{name}/{name}-latest.osm.pbf'


def send(data):
    req = urllib.request.Request(endpoint, data=json.dumps(data).encode(), headers={
        'Content-Type': 'application/json', 'x-ingestion-secret': secret})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(2 ** (attempt + 1))


def upload(file, kind):
    rows = {r['id']: r for r in json.loads(file.read_text())}
    if not rows:
        raise ValueError('No records')
    records = list(rows.values())
    for i in range(0, len(records), 400):
        batch = records[i:i+400]
        if send(dict(kind=kind, rows=batch)).get('count') != len(batch):
            raise ValueError('Incomplete refresh')
    print(f'{file.name}: refreshed {len(records)} {kind}', flush=True)
    return records


def us_tiles(name, rows):
    # A stable cell prefix lets bookmarks resolve without a second venue index.
    grouped = {}
    for row in rows:
        if row['country'] != 'US':
            raise ValueError('Cross-country venue')
        y = math.floor((row['lat'] + 90) * 2)
        x = math.floor((row['lng'] + 180) * 2) % 720
        cell = f'{y*720+x:05x}'
        record = dict(row, id='ecc' + cell + row['id'][8:])
        grouped.setdefault(cell, []).append(record)
    for cell, items in grouped.items():
        for i in range(0, len(items), 12000):
            block = items[i:i+12000]
            raw = json.dumps(block, ensure_ascii=False, separators=(',', ':')).encode()
            yield f'{cell}/{name}-{i//12000}.json.gz', gzip.compress(raw, mtime=0), len(block)


def region(name):
    country, url = extract_source(name)
    pbf = pathlib.Path(name+'.osm.pbf')
    subprocess.run(['curl', '-fsSL', '--retry', '2', url, '-o', pbf], check=True)
    subprocess.run([sys.executable, root/'discovery-places.py', '--country', country, pbf], check=True)
    pbf.unlink()
    output = pbf.with_suffix('.json')
    if country != 'US':
        upload(output, 'places')
        return
    total = 0
    for path, content, count in us_tiles(name, json.loads(output.read_text())):
        if len(content) > 5 * 1024**2:
            raise ValueError('Tile exceeds file limit')
        result = send(dict(kind='us-tile', path=path, content=base64.b64encode(content).decode()))
        if result.get('bytes') != len(content):
            raise ValueError('Incomplete tile upload')
        total += count
    if not total:
        raise ValueError('Empty region')
    print(f'{name}: refreshed {total} US venues', flush=True)


def sources(schedule, day):
    # Existing markets keep their daily schedule. Roll out US ingestion
    # only after the schema is live and capacity has been checked.
    enabled = regions if os.getenv('US_DISCOVERY_REFRESH') == 'true' else canada + uk
    jobs = ['civic', 'goodgym', 'reddeer']
    if schedule != '21 16 * * *':
        jobs.extend('places:'+name for index, name in enumerate(enabled)
                    if not schedule or index % 7 == day.toordinal() % 7)
    return jobs


if __name__ == '__main__':
    mode = sys.argv[1]
    if mode == 'plan':
        print(json.dumps(sources(os.getenv('SCHEDULE'), datetime.date.today())))
    elif not secret:
        raise ValueError('Missing ingestion credential')
    elif mode.startswith('places:') and mode[7:] in regions:
        region(mode[7:])
    elif mode in ('civic', 'goodgym', 'reddeer'):
        began = datetime.datetime.now(datetime.timezone.utc).isoformat()
        subprocess.run([sys.executable, root/'discovery-events.py', mode], check=True)
        events = upload(pathlib.Path(mode+'.events.json'), 'events')
        send(dict(kind='finish', source=events[0]['source'], began=began))
    else:
        raise ValueError('Unknown refresh source')
