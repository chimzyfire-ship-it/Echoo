# Discovery activities

Apply `202612180001_activity_catalog.sql`, deploy `explore-search`, `discover-feed` and `calendar-events` with their shared modules, then release the native client. The existing Places and Ticketmaster secrets are required. Activity searches request additional Places fields including editorial summaries, contact details and service attributes. Check provider usage and billing before rollout.

## Editing the catalogue

The app ships with `native-shell/src/services/activity-catalog.json`. The Supabase table editor can override a category or add a new one through `public.discovery_categories`. Members can read the catalogue. Only administrators with database or service access can change it.

* Use the bundled parent ID to override that group. Copy its full activities array into the JSONB field, edit the records and save. Use a new ID for a new group. Position is zero-based.
* Set enabled to false to hide a group. Deleting an override restores the bundled version. Remove an activity by omitting it from the replacement array.
* Keep activity IDs stable across parents. Each activity needs an ID, label, search query and terms. Use lowercase ASCII IDs with hyphens. Terms are alternatives. A plus sign requires both phrases. Use optional uk and canada fields for regional queries. Alias adds a searchable synonym. Group is a presentation hint and never determines actual price.
* Topic enables event search. Use a keyword or an @ prefix for a Ticketmaster classification. Set eventsOnly to true to suppress venue results for dated activities. The events group also has an All upcoming events shortcut.
* The app caches the catalogue for five minutes. Reopen Discovery after the cache expires to refresh it.

## Verified listings

Edit the existing published location entity. Add an array of verified IDs to metadata.activity_ids. Keep other metadata intact. One record can support several activities. A venue that offers bowling and private karaoke can use the following fields.

```json
{
  "activity_ids": ["bowling", "karaoke-rooms"],
  "min_price": 15,
  "max_price": 35
}
```

Use numeric local prices only when they apply to the listing. Leave unknown prices blank. Optional metadata fields include address, website, phone, booking_url, ticket_url, venue_name and price_label. Use HTTPS links. For an event, set the entity type to event and supply starts_at and ends_at with time zones. Listings without an end leave upcoming results at the start. Date-only provider listings use their venue day.

Tagged results use the selected country and a 50 km radius. Untagged places need evidence in the provider name, type, service fields or description. Sparse Ticketmaster searches widen from 35 km to 80 km within the same country. The calendar can use exact city lookup when coordinates are unavailable. Neither service guarantees complete local coverage.

## Football

UK Football loads ESPN soccer scoreboards for eng.1 and eng.2 directly on demand without an API key. The first response supplies match dates. The app caches each day for ten minutes and uses Europe/London time. This is a third-party endpoint with no availability guarantee. Confirm commercial display rights for fixture data and crests before public release.
