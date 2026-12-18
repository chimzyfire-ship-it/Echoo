"""Normalise licensed event occurrences only, with source links and exact coordinates."""
import datetime as dt
import json
import pathlib
import subprocess
import sys
import urllib.request
from red_deer import reddeer

now = dt.datetime.now(dt.timezone.utc)
until = now + dt.timedelta(days=90)


def read(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Echoocity/1.0 https://echoocity.com'})
    with urllib.request.urlopen(req, timeout=120) as data:
        return json.load(data)


def goodgym():
    base = url = 'https://www.goodgym.org/api/openactive/events'
    entries = {}
    for _ in range(30):
        page = read(url)
        if not page['items']:
            break
        for row in page['items']:
            key = str(row['id'])
            if row['state'] == 'deleted':
                entries.pop(key, None)
            else:
                entries[key] = row['data']
        url = page.get('next')
        if not url:
            break
        if not url.startswith(base+'?'):
            raise ValueError('Unexpected pagination')
    else:
        raise ValueError('Incomplete OpenActive feed')
    for key, e in entries.items():
        location = e.get('location') or {}
        address = location.get('address') or {}
        geo = location.get('geo') or {}
        city = address.get('addressLocality')
        link = e.get('url', '')
        if (not geo or not city or address.get('addressCountry') != 'GB' or not location.get('name')
                or not link.startswith('https://www.goodgym.org/') or not e.get('endDate')
                or 'cancel' in str(e.get('eventStatus')).lower()):
            continue
        offers = e.get('offers') or []
        price = offers[0].get('price') if len(offers) == 1 and offers[0].get('priceCurrency') == 'GBP' else None
        yield dict(id='goodgym-'+key, source='GoodGym', title=e['name'], venue=location['name'],
                   country='GB', city=city, zone='Europe/London', lat=geo['latitude'], lng=geo['longitude'],
                   starts=e['startDate'], ends=e['endDate'], category='Community fitness', price=price, url=link)


def civic():
    src = 'https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/9201059e-43ed-4369-885e-0b867652feac/resource/8900fdb2-7f6c-4f50-8581-b463311ff05d/download/file.json'
    file = pathlib.Path('civic-feed.json')
    if len(sys.argv) > 2:
        file = pathlib.Path(sys.argv[2])
    else:
        subprocess.run(['curl', '-fsSL', '--retry', '3', '--retry-all-errors', src, '-o', file], check=True)
    for e in json.loads(file.read_bytes())['value']:
        venues = e.get('event_locations') or []
        link = e.get('ticket_website') or e.get('event_website') or ''
        if len(venues) != 1 or e.get('event_status') != 'Approved' or not link.startswith('https://'):
            continue
        v = venues[0]
        try:
            latlng = json.loads(v['location_gps'])[0]
        except (ValueError, KeyError, IndexError, TypeError):
            continue
        venue = ', '.join(filter(None, [v.get('location_name'), v.get('location_address')]))
        if not venue or not latlng.get('gps_lat') or not latlng.get('gps_lng'):
            continue
        start = e['calendar_date']
        # A series expiry is not the end of each occurrence.
        end = e.get('event_expirydate') if start == e.get('event_enddate') else None
        yield dict(id='civic-'+e['id'], source='City of Toronto', title=e['event_name'], venue=venue,
                   country='CA', city='Toronto', zone='America/Toronto', lat=latlng['gps_lat'], lng=latlng['gps_lng'],
                   starts=start, ends=end if end and end > start else None,
                   category=' · '.join(e.get('event_category') or ['Community event']),
                   price=0 if e.get('free_event') == 'Yes' else None, url=link)


if __name__ == '__main__':
    name = sys.argv[1]
    rows = {}
    for event in {'goodgym': goodgym, 'civic': civic, 'reddeer': reddeer}[name]():
        lat, lng = float(event['lat']), float(event['lng'])
        valid = {
            'goodgym': 49.8 <= lat <= 61 and -8.8 <= lng <= 2,
            'civic': 43.5 <= lat <= 43.9 and -79.7 <= lng <= -79,
            'reddeer': 52.18 < lat < 52.36 and -113.95 < lng < -113.70,
        }[name]
        if valid and now < dt.datetime.fromisoformat(event['starts']) < until:
            rows[event['id']] = event
    print(name, len(rows))
    if not rows:
        raise ValueError('No valid events')
    pathlib.Path(name + '.events.json').write_text(json.dumps(list(rows.values())))
