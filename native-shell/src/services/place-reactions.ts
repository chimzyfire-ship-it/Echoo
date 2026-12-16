import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

export type Reaction = { kind: 'saved' | 'liked'; place_id: string; collection: string };
export type Edit = Reaction & { remove: boolean };
export type Library = { rows: Reaction[]; pending: Edit[]; offline: boolean };
export const same = (a: Reaction, b: Reaction) => a.place_id === b.place_id && a.kind === b.kind;

export function applyEdit(library: Library, edit: Edit): Library {
  const rows = library.rows.filter(row => !same(row, edit));
  if (!edit.remove) rows.unshift({ kind: edit.kind, place_id: edit.place_id, collection: edit.collection });
  return { ...library, rows, pending: [...library.pending.filter(p => !same(p, edit)), edit] };
}

const key = (owner: string) => 'echoo:library:v2:' + owner;
export async function readLibrary(owner: string): Promise<Library> {
  const stored = await AsyncStorage.getItem(key(owner));
  if (stored) return JSON.parse(stored);
  // Import v1 bookmarks once. No addresses, photos or GPS fixes are stored.
  const previous: string[] = JSON.parse(await AsyncStorage.getItem('echoo:saved:v1:' + owner) ?? '[]');
  const rows: Reaction[] = previous.map(place_id => ({ place_id, kind: 'saved', collection: '' }));
  return { rows, pending: rows.map(r => ({ ...r, remove: false })), offline: false };
}

export async function syncLibrary(owner: string, library: Library): Promise<Library> {
  const store = (data: Library) => AsyncStorage.setItem(key(owner), JSON.stringify(data));
  await store(library);
  try {
    const table = () => supabase.from('member_place_reactions');
    const inserts = library.pending.filter(e => !e.remove).map(({ kind, place_id, collection }) =>
      ({ user_id: owner, kind, place_id, collection }));
    if (inserts.length) {
      const { error } = await table().upsert(inserts, { onConflict: 'user_id,kind,place_id' });
      if (error) throw error;
    }
    for (const kind of ['saved','liked'] as const) {
      const ids = library.pending.filter(e => e.remove && e.kind === kind).map(e => e.place_id);
      if (ids.length) {
        const { error } = await table().delete().eq('user_id', owner).eq('kind', kind).in('place_id', ids);
        if (error) throw error;
      }
    }
    const rows: Reaction[] = [];
    for (let start = 0; ; start += 250) {
      const { data, error } = await table().select('kind,place_id,collection').eq('user_id', owner)
        .order('created_at', {ascending: false}).order('kind').order('place_id').range(start, start + 249);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 250) break;
    }
    const synced = { rows, pending: [], offline: false };
    await store(synced);
    return synced;
  } catch {
    return { ...library, offline: true };
  }
}

// Serialize refresh and mutation work per account. Re-read the durable queue
// after earlier writes, so retries and rapid toggles cannot resurrect a save.
const jobs = new Map<string, Promise<Library>>();
export function reconcile(owner: string, edit?: Edit) {
  const previous = jobs.get(owner);
  const work = Promise.resolve(previous).catch(() => undefined).then(async () => {
    const data = await readLibrary(owner);
    return syncLibrary(owner, edit ? applyEdit(data, edit) : data);
  });
  jobs.set(owner, work);
  const clear = () => { if (jobs.get(owner) === work) jobs.delete(owner); };
  void work.then(clear, clear);
  return work;
}
