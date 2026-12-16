import { supabase } from './supabase';

type Request = { id: string; resolve: (count: number) => void; reject: (error: unknown) => void };
const queue: Request[] = [];
async function flush(batch: Request[]) {
  try {
    const ids = [...new Set(batch.map((item) => item.id))];
    const { data, error } = await supabase.rpc('place_like_counts', { p_ids: ids });
    if (error || !Array.isArray(data)) throw error || new Error('Counts unavailable');
    const counts = new Map(data.map((row) => [row.place_id, Number(row.like_count)]));
    for (const item of batch) item.resolve(counts.get(item.id) ?? 0);
  } catch (error) {
    for (const item of batch) item.reject(error);
  }
}
// A feed of visible hearts shares one aggregate request per 50 cards.
export function likeCount(id: string) {
  return new Promise<number>((resolve, reject) => {
    if (!queue.length)
      setTimeout(() => {
        while (queue.length) void flush(queue.splice(0, 50));
      }, 25);
    queue.push({ id, resolve, reject });
  });
}
export function compactCount(n: number) {
  if (n < 1000) return String(n);
  return n < 1000000 ? Math.floor(n / 100) / 10 + 'k' : Math.floor(n / 100000) / 10 + 'm';
}
