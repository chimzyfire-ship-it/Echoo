# Native discovery release

The country picker covers Canada, the UK and the USA. The US list includes 50 states, DC, Puerto Rico, Guam, American Samoa, the US Virgin Islands and the Northern Mariana Islands. Town and ZIP area centres come from the [2025 US Census Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html) and [TIGER/Line](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html). To rebuild the bundled indexes, install pyshp in a Python environment and run `python3 scripts/build-us-locations.py` from the repository root. ZIP areas are approximate. They do not cover every postal delivery code.

## Data refresh

The discovery workflow starts after merge to main with the repository variable `US_DISCOVERY_REFRESH=true`. It includes a weekly rotation and supports manual dispatch. An import can finish for one region while another is still downloading. Check each job before claiming coverage. Set the variable to false to pause US jobs without interrupting Canadian or UK jobs.

US jobs store compressed half-degree files in the public us-open-places bucket. Only public OSM data belongs there. The importer refuses writes above 800 million bytes across file storage, with some variation from concurrent writes. Each refresh replaces matching files. Files older than 35 days drop out of search. Monitor file space, database size, function requests and egress independently. There is no automatic plan upgrade. Sparse locations can have no matching venues.

Open venue data is adapted from © OpenStreetMap contributors under [ODbL 1.0](https://www.openstreetmap.org/copyright), via Geofabrik and OpenStreetMap France. The database is available separately from profile and vendor information. For redistribution, page through public.discovery_open_places for Canada and the UK and public.discovery_us_files(null) for the USA. Download every listed path from the public us-open-places bucket. Include the attribution and licence with exports. No private key is needed.

## Launch controls

- Existing members with no qualifying birth date must complete the 18+ check. This is a self-declared age check. Account deletion and legal documents stay accessible.
- Link Up is hidden. Keep LINKUP_ENABLED off. Existing photos are private and the native app requests temporary owner links.
- AI planning needs explicit permission in Edit profile and GEMINI_PAID_PROJECT_CONFIRMED=true on the server. Custom AI routes remain Ontario-only. Manual outing suggestions use nearby results in all three countries.
- Leave GOOGLE_PLACES_DIRECTORY_ENABLED, TICKETMASTER_DISCOVERY_ENABLED and TMDB_COMMERCIAL_ENABLED off until the corresponding use is cleared. Cinema also requires EXPO_PUBLIC_CINEMA_ENABLED=true in the mobile build. The optional Open-Meteo planner request requires OPEN_METEO_CUSTOMER_API_KEY. Historical provider-derived data still needs review.
- Expo Go previews the app. Test actual local prices, renewals, refunds and cancellation using store sandbox builds. Business sign-off, jurisdiction-specific notices, French localization, provider rights and review of UK representation and fees are separate launch tasks.
