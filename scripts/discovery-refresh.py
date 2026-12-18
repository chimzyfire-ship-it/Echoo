"""Refresh named, allowlisted sources. Credentials go only to Echoo's ingestion endpoint."""
import datetime
import json
import os
import pathlib
import subprocess
import sys
import urllib.request

endpoint = 'https://dlezregdjpdqmooubwvl.supabase.co/functions/v1/discovery-ops'
root = pathlib.Path(__file__).resolve().parent
secret = os.environ['ONTARIO_INGESTION_SECRET']
regions = ('alberta british-columbia manitoba new-brunswick newfoundland-and-labrador northwest-territories '
           'nova-scotia nunavut ontario prince-edward-island quebec saskatchewan yukon '
           'england scotland wales ireland-and-northern-ireland').split()


def send(data):
    req = urllib.request.Request(endpoint, data=json.dumps(data).encode(), headers={
        'Content-Type': 'application/json', 'x-ingestion-secret': secret})
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.load(response)


def upload(file, kind):
    rows = {r['id']: r for r in json.loads(file.read_text())}
    if not rows:
        raise ValueError('No records')
    records = list(rows.values())
    for i in range(0, len(records), 400):
        batch = records[i:i+400]
        if send(dict(kind=kind, rows=batch)).get('count') != len(batch):
            raise ValueError('Incomplete refresh')
    return records


def region(name):
    folder = 'north-america/canada' if name in regions[:13] else 'europe/united-kingdom'
    if name == 'ireland-and-northern-ireland':
        folder = 'europe'
    url = f'https://download.geofabrik.de/{folder}/{name}/{name}-latest.osm.pbf'
    pbf = pathlib.Path(name+'.osm.pbf')
    subprocess.run(['curl', '-fsSL', '--retry', '2', url, '-o', pbf], check=True)
    subprocess.run([sys.executable, root/'discovery-places.py', pbf], check=True)
    pbf.unlink()
    upload(pbf.with_suffix('.json'), 'places')


if __name__ == '__main__':
    mode = sys.argv[1]
    if not secret:
        raise ValueError('Missing ingestion credential')
    if mode == 'places':
        # Rotate all thirteen provinces/territories and all four UK nations.
        day = datetime.date.today().toordinal()
        for index, name in enumerate(regions):
            if index % 7 == day % 7:
                region(name)
    elif mode in ('civic', 'goodgym'):
        began = datetime.datetime.now(datetime.timezone.utc).isoformat()
        subprocess.run([sys.executable, root/'discovery-events.py', mode], check=True)
        events = upload(pathlib.Path(mode+'.events.json'), 'events')
        send(dict(kind='finish', source=events[0]['source'], began=began))
