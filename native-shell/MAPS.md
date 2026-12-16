# Echoo Maps on iOS and Android

Maps uses the native app’s existing member access, country picker, Discover pages and calendar. Panning and zooming regroup loaded pins on the phone. Submitting a search, changing category, selecting **Search this area**, refreshing or loading another page can issue a discovery request. The viewport limit is 0.7° latitude by 1.2° longitude. A map search sends the visible rectangle and selected market instead of the device fix. The server checks the country and clips results to the rectangle.

## Release setup

- Include the Canada and UK Discover prerequisites and the updated Supabase `explore-search` function in the release. A client connected to an older function rejects an unscoped response and offers a return to city results.
- For Google Maps on both platforms, set `IOS_GOOGLE_MAPS_API_KEY` and `ANDROID_GOOGLE_MAPS_API_KEY` in the native build environment. Use separate SDK keys restricted to the app’s iOS bundle identifier or Android package and signing certificate. Both app identifiers are `com.echoocity.mobile`. Keep the server’s Places and photo-signing credentials in Supabase.
- Produce new native builds for SDK configuration changes. EAS preview builds allow device checks without compiling either app on the Mac. See [Expo MapView setup](https://docs.expo.dev/versions/latest/sdk/map-view/).
- On Apple Maps, the screen plots Echoo listings and personal dropped pins. Google Places results and calendar stops remain in the separate list. Google-sourced photos stay out of the Apple map preview. See [Google Places display policies](https://developers.google.com/maps/documentation/places/web-service/policies). Android builds without a configured SDK key use a list with directions.

## Member library and filters

Apply `202612150003_native_place_reactions.sql` and deploy the updated `explore-search` before enabling account sync. The member library syncs private likes, bookmarks and collection names. Offline edits stay on the device and retry on library refresh. Profile → Saved & liked places resolves missing cards on demand, up to six per page. Google Place Details lookups can incur usage charges. **Saved here** on Maps limits results to loaded or previously opened nearby places. **My plans** draws stop order for one day, without calculating navigation routes.

Activity filters require matching venue information. Culture uses approved catalogue tags and explicit country names or aliases. These checks can omit relevant places when provider metadata is sparse. Price, hours and ratings come from the provider when available. Confirm Google field usage, costs and scope before release.

## Device smoke test

1. Try both Londons and a manually searched town in each country. Open Maps from Discover and a place page. Confirm the city, selected venue, photo credit and directions agree.
2. Inspect requests to `explore-search`. Drag and zoom repeatedly. Confirm movement alone sends no request. Search a small area near a border and verify all returned venues have the intended country and lie inside the rectangle.
3. Switch map appearance. Tap a cluster, open a venue and return. Try **Fit results**, long-press to drop a pin, add it to the calendar and open **My plans**.
4. Save a Discover card and find it in **Saved here**. Remove it, change accounts and verify bookmark isolation. Deny location permission and verify city search still works.
5. Test a small phone with large text and reduced motion. Confirm the sheet opens by tapping and dragging, provider attribution remains visible and the list works with screen readers. Test poor connectivity and retry.
