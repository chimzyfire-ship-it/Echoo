import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/src/services/supabase';
import { runRequest } from '@/src/services/request';

type Result = 'cancelled' | 'finished';
const key = (id: string) => 'echoo:walkthrough:v2:' + id;

async function progress(id: string, chapter?: number, result?: Result) {
  const { data, error } = await runRequest(
    (signal) =>
      supabase
        .rpc('native_walkthrough_progress', {
          p_user_id: id,
          p_chapter: chapter ?? null,
          p_result: result ?? null,
        })
        .abortSignal(signal),
    { timeoutMs: 6000 },
  );
  if (error) throw error;
  return Number(data);
}

// Retry a terminal write on the next launch without repeating the tour.
export async function endTour(id: string, result: Result) {
  await AsyncStorage.setItem(key(id), result).catch(() => {});
  await progress(id, undefined, result);
  await AsyncStorage.setItem(key(id), 'done');
}

export async function resumeChapter(id: string) {
  const saved = await AsyncStorage.getItem(key(id)).catch(() => null);
  if (saved === 'done') return -1;
  if (saved === 'finished' || saved === 'cancelled') {
    void endTour(id, saved).catch(() => {});
    return -1;
  }
  const chapter = await progress(id);
  if (chapter === -1) await AsyncStorage.setItem(key(id), 'done').catch(() => {});
  return chapter;
}

export function checkpoint(id: string, chapter: number) {
  void progress(id, chapter).catch(() => {});
}
