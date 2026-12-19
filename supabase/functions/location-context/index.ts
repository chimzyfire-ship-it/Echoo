import {
  CORS_HEADERS,
  findMarkets,
  resolveDiscoveryGps,
  jsonResponse,
  normalizeCityName,
  getSupabaseAdmin,
} from "../_shared/location.ts";

type Payload = {
  lookup?: unknown;
  country?: unknown;
  lat?: unknown;
  lng?: unknown;
  city?: unknown;
  accuracyMeters?: unknown;
};

function optionalNumber(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function clean(value: unknown) {
  return String(value || "").trim();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "GET" && req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const url = new URL(req.url);
    const body: Payload = req.method === "POST"
      ? await req.json().catch(() => ({}))
      : {};
    if (body.lookup !== undefined) {
      const { requireMobileAccess } = await import('../_shared/mobile-access.ts');
      const blocked = await requireMobileAccess(req);
      if (blocked) return blocked;
      const query = clean(body.lookup);
      if (query.length < 2 || query.length > 100 || (body.country !== 'CA' && body.country !== 'GB' && body.country !== 'US')) {
        return jsonResponse({ error: 'Enter a town, city or postcode in Canada, the UK or the USA.' }, 422);
      }
      return jsonResponse({ choices: await findMarkets(query, body.country) });
    }
    const lat = optionalNumber(body.lat ?? url.searchParams.get("lat"));
    const lng = optionalNumber(body.lng ?? url.searchParams.get("lng"));
    const suppliedCity = clean(body.city ?? url.searchParams.get("city"));

    const rawLat = body.lat ?? url.searchParams.get('lat');
    const rawLng = body.lng ?? url.searchParams.get('lng');
    if ((rawLat != null && rawLat !== '' && lat === undefined) ||
        (rawLng != null && rawLng !== '' && lng === undefined)) {
      return jsonResponse({ error: 'Coordinates must be finite numbers' }, 422);
    }

    if ((lat !== undefined && Math.abs(lat) > 90) || (lng !== undefined && Math.abs(lng) > 180)) {
      return jsonResponse({ error: "Coordinates are outside valid ranges" }, 422);
    }
    if ((lat === undefined) !== (lng === undefined)) {
      return jsonResponse({ error: "lat and lng must be provided together" }, 422);
    }

    if (lat === undefined || lng === undefined) {
      const city = normalizeCityName(suppliedCity || "GTA");
      if (!city) {
        return jsonResponse({
          supported: false,
          reason: "unsupported_municipality",
          message: "Choose a listed Ontario city or GTA municipality.",
        });
      }
      return jsonResponse({
        supported: true,
        scope: "ontario",
        mode: city.coverageLevel === "municipality" ? "manual_city" : "gta_fallback",
        municipality: city.coverageLevel === "municipality" ? city.name : null,
        regionalMunicipality: null,
        label: city.coverageLevel === "municipality"
          ? `Exploring ${city.name}`
          : "Exploring across the GTA",
        timezone: "America/Toronto",
      });
    }

    const { requireMobileAccess } = await import('../_shared/mobile-access.ts');
    const blocked = await requireMobileAccess(req);
    if (blocked) return blocked;
    const market = await resolveDiscoveryGps(getSupabaseAdmin(), lat, lng);
    if (!market) return jsonResponse({
      supported: false, reason: 'outside_coverage',
      message: 'Choose a location in Canada, the UK or the USA.',
    });
    const accuracyMeters = optionalNumber(body.accuracyMeters ?? url.searchParams.get("accuracyMeters"));
    return jsonResponse({
      supported: true,
      market,
      scope: market.country,
      mode: 'gps_precise',
      municipality: market.name,
      label: 'Near you in ' + market.name,
      accuracyMeters: accuracyMeters === undefined
        ? null
        : Math.max(0, Math.round(accuracyMeters)),
    });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Location context failed" },
      500,
    );
  }
});
