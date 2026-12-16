import { reloadAppAsync } from 'expo';
import { File, Paths } from 'expo-file-system';
import { Appearance, Platform } from 'react-native';

function preferenceFile() {
  return new File(Paths.document, 'echoo-appearance.txt');
}

// Read before route modules create their static StyleSheets.
function readPreference() {
  try {
    const file = preferenceFile();
    return file.exists && file.textSync() === 'dark';
  } catch {
    return false;
  }
}

export const isDark = Platform.OS !== 'web' && readPreference();
export const appearance = isDark ? 'dark' : 'light';

if (Platform.OS !== 'web') Appearance.setColorScheme(appearance);

export async function changeAppearance() {
  const file = preferenceFile();
  if (!file.exists) file.create();
  file.write(isDark ? 'light' : 'dark');
  await reloadAppAsync('Apply appearance');
}
