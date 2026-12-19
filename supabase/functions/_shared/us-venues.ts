import type { getSupabaseAdmin } from './location.ts';

type Db = ReturnType<typeof getSupabaseAdmin>;
type Venue = { id: string; ref: string; title: string; city: string; kind: string; tags: string[];
  lat: number; lng: number; country: 'US'; details: Record<string, string> };
type File = { path: string; refreshed: string };
type Search = { p_lat: number; p_lng: number; p_km: number; p_tag?: string | null; p_text?: string | null };
const rad = Math.PI / 180;

// Half-degree cells, including both sides of the Aleutian date line.
export function cells(lat: number, lng: number, km: number) {
  const dy = km / 110;
  const dx = dy / Math.cos((Math.abs(lat) + dy) * rad);
  const ids = [];
  for (let y = Math.floor((lat + 90 - dy) * 2); y <= Math.floor((lat + 90 + dy) * 2); y++) {
    for (let x = Math.floor((lng + 180 - dx) * 2); x <= Math.floor((lng + 180 + dx) * 2); x++) {
      ids.push((y * 720 + (x + 720) % 720).toString(16).padStart(5, '0'));
    }
  }
  return ids;
}

// Only cache public records. Bound memory across queries on a warm worker.
const cache = new Map<string, Venue[]>();
let cachedRows = 0;
async function read(db: Db, file: File) {
  const key = file.path + ':' + file.refreshed;
  const hit = cache.get(key);
  if (hit) return hit;
  const { data, error } = await db.storage.from('us-open-places').download(file.path);
  if (error || !data) throw new Error('US venue download unavailable');
  const stream = data.stream().pipeThrough(new DecompressionStream('gzip'));
  const rows = await new Response(stream).json() as Venue[];
  if (!Array.isArray(rows) || rows.length > 12000) throw new Error('Invalid US venue file');
  if (!cache.has(key)) {
    while (cachedRows + rows.length > 24000 && cache.size) {
      const first = cache.keys().next().value!;
      cachedRows -= cache.get(first)!.length;
      cache.delete(first);
    }
    cache.set(key, rows);
    cachedRows += rows.length;
  }
  return rows;
}

async function files(db: Db, tiles: string[]): Promise<File[]> {
  const { data, error } = await db.rpc('discovery_us_files', { p_tiles: tiles });
  if (error) throw new Error('US venue index unavailable');
  return data ?? [];
}

export async function usVenue(db: Db, id: string) {
  if (!/^ecc[0-9a-f]{5}-/i.test(id)) return null;
  for (const file of await files(db, [id.slice(3, 8)])) {
    const venue = (await read(db, file)).find(p => p.id === id && p.country === 'US');
    if (venue) return venue;
  }
  return null;
}

export async function nearbyUS(db: Db, query: Search) {
  const { p_lat: lat, p_lng: lng, p_tag: tag } = query;
  const km = Math.min(query.p_km, 80);
  const term = query.p_text?.toLowerCase();
  const found = new Map<string, { item: Venue; meters: number }>();
  const selected = await files(db, cells(lat, lng, km));
  for (let i = 0; i < selected.length; i += 3) {
    const groups = await Promise.all(selected.slice(i, i + 3).map(file => read(db, file)));
    for (const rows of groups) for (const p of rows) {
      if (p.country !== 'US' || (tag && !p.tags.includes(tag)) ||
          (term && !(p.title + ' ' + p.kind).toLowerCase().includes(term))) continue;
      const a = Math.sin((p.lat - lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(p.lat * rad)
        * Math.sin((p.lng - lng) * rad / 2) ** 2;
      const meters = 12742000 * Math.asin(Math.min(1, Math.sqrt(a)));
      if (meters <= km * 1000) found.set(p.id, { item: p, meters });
    }
  }
  return [...found.values()].sort((a,b) => a.meters - b.meters || a.item.id.localeCompare(b.item.id)).slice(0, 30);
}
