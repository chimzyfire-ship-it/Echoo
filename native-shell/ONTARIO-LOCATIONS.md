# Canada and UK discovery

The native app has 70 instant choices across all 13 Canadian provinces and territories and all four UK nations. The country picker also supports an explicit town, neighbourhood or postal search through `location-context`. The published Ontario catalogue is described below.

## Ontario catalogue

## Scope

36 unique manual selections: all 25 GTA municipalities plus 11 curated Ontario
cities already present in the backend registry. This is not the complete list of
Ontario cities or the province's 444 municipalities. Hamilton means the City of
Hamilton, not Hamilton Township, and is not grouped under GTA.

| Group | Selections |
| --- | --- |
| Toronto | Toronto |
| Durham | Ajax, Brock, Clarington, Oshawa, Pickering, Scugog, Uxbridge, Whitby |
| York | Aurora, East Gwillimbury, Georgina, King, Markham, Newmarket, Richmond Hill, Vaughan, Whitchurch-Stouffville |
| Peel | Brampton, Caledon, Mississauga |
| Halton | Burlington, Halton Hills, Milton, Oakville |
| Other Ontario cities | Barrie, Guelph, Hamilton, Kingston, Kitchener, London, Niagara Falls, Ottawa, Thunder Bay, Waterloo, Windsor |

## Official Sources

Verified September 7, 2026:

- [Ontario Ministry of Finance population projections](https://www.ontario.ca/page/ontario-population-projections), Regional population growth: GTA is Toronto plus Durham, Halton, York and Peel.
- [Ministry of Municipal Affairs and Housing municipality directory](https://www.ontario.ca/page/list-ontario-municipalities).
- [Official CSV linked by that directory](https://files.ontario.ca/mmah-list-of-ontario-municipalities-en-utf8-2022-10-05.csv): confirms municipal names, geographic areas and the 24 lower-tier GTA municipalities plus Toronto. All 11 additional selections are listed as City of. The CSV's dated snapshot is not a claim that every Ontario municipality is selectable.

## Search and photo behaviour

- The picker filters shortcuts locally. A submitted search uses country-restricted geocoding. GPS checks GTA polygons first and otherwise uses reverse geocoding. Country, region and centre distinguish namesakes. Manual centres never set GPS mode. Only shortcut names and country identifiers are restored across launches. Custom searches and device coordinates stay in memory.
- The native Home and Discover feeds use `explore-search` version 2. Published Ontario inventory remains available through the existing RPC. Other areas use live Places results. No nationwide venue database is imported. The country and a 50 km maximum distance from the search centre are checked before signing photos. Results represent the wider area and can cross internal region boundaries.
- Live images use short-lived signed URLs on the configured public HTTPS Supabase origin. Failed signed images get one shared renewal attempt. Missing images retain a category fallback. A place without a provider photo can still appear.
- The Calendar inherits the active market. Link Up check-in requires a canonical venue. Quick Plan remains Ontario-specific. Neither the social layer nor automated planning is expanded by this release.

## Release order

1. Verify Geocoding access with `GOOGLE_GEOCODING_API_KEY` or its `GOOGLE_MAPS_API_KEY` fallback. Check Places text search, autocomplete and media permissions, `PLACE_MEDIA_SIGNING_SECRET`, public `SUPABASE_URL` and Ticketmaster in staging. Key presence alone does not establish access. Keep provider secrets on the server.
2. Release `location-context`, `search-suggestions`, `explore-search`, and `discover-feed` together before distributing the new client. Verify `place-photo` accepts signed media requests without app headers. Older endpoints may silently resolve London to Ontario.
3. For the ticket fixes, apply the `202612150002_mobile_member_tickets.sql` migration and shared security helper are included. Coordinate `my-tickets`, `ticket-reserve`, `ticket-confirm` and `ticket-checkin` with the updated app. Orders without a user ID require a separate verified recovery process. Do not infer ownership from an email string.
4. Test on devices with a member session. Switch between both Londons, then Vancouver, Montréal, Cardiff, Edinburgh and Belfast. Try an unlisted town, postcode, GPS denial, a border location and a provider outage. Check the second page, a photo older than ten minutes, directions and Calendar. Confirm subscription enforcement and review real provider usage.

## Local checks

Run `npm run typecheck`, `npm test` and `npm run test:location` from `native-shell`. From the repository root run `git diff --check`. The offline checks use simulated providers and cannot establish actual venue or image coverage.
