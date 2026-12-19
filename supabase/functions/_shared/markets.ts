// Coarse search windows. Country identity still comes from the source record.
export function inMarket(country: string, lat: number, lng: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lng) > 180) return false;
  if (country === 'GB') return lat >= 49.8 && lat <= 61.1 && lng >= -8.8 && lng <= 2;
  if (country === 'CA') return lat >= 41.6 && lat <= 83.2 && lng >= -141.1 && lng <= -52.5;
  return country === 'US' && (
    (lat >= 24 && lat <= 49.5 && lng >= -125 && lng <= -66.8) ||
    (lat >= 51 && lat <= 72 && (lng <= -129.9 || lng >= 172)) ||
    (lat >= 18.8 && lat <= 28.6 && lng >= -179 && lng <= -154.7) ||
    (lat >= 17.5 && lat <= 18.6 && lng >= -68 && lng <= -64.4) ||
    (lat >= 13 && lat <= 20.7 && lng >= 144.5 && lng <= 146.2) ||
    (lat >= -14.6 && lat <= -10.9 && lng >= -171.2 && lng <= -168)
  );
}

const territories = ['PR', 'VI', 'GU', 'MP', 'AS'];
export function countryForProvider(code: string | undefined) {
  return code && territories.includes(code) ? 'US' : code;
}

export function countryName(country: string) {
  return country === 'US' ? 'United States' : country === 'GB' ? 'United Kingdom' : 'Canada';
}
