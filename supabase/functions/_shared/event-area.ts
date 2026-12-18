// Ticketmaster's geoPoint parameter uses a base32 geohash.
export function eventArea(lat: number, lng: number, radius = 35) {
  const bounds = [[-180, 180], [-90, 90]];
  let geoPoint = '', word = 0;
  for (let bit = 0; bit < 40; bit++) {
    const axis = bit % 2;
    const range = bounds[axis];
    const mid = (range[0] + range[1]) / 2;
    const high = (axis ? lat : lng) >= mid;
    range[high ? 0 : 1] = mid;
    word = word * 2 + Number(high);
    if (bit % 5 === 4) {
      geoPoint += '0123456789bcdefghjkmnpqrstuvwxyz'[word];
      word = 0;
    }
  }
  return { geoPoint, radius: String(radius), unit: 'km' };
}
