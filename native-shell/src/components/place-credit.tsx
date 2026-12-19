import { Linking, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { DiscoveryImage } from '../models';
import { safeLink } from '../services/place-presentation';
import { isDark } from '../theme/appearance';
import { Colors, Fonts } from '../theme/tokens';

type Props = {
  source?: string;
  image?: Pick<DiscoveryImage, 'source' | 'authors'> | null;
  style?: StyleProp<ViewStyle>;
  dark?: boolean;
  grouped?: boolean;
};

// Keep the source and photographer beside the content, outside its image.
// Discovery acknowledges its OSM inventory once for the entire results list.
export function PlaceCredit({ source, image, style, dark = isDark, grouped }: Props) {
  const google = source === 'google_places' || image?.source === 'google_places';
  const osm = source === 'openstreetmap';
  if (!google && !osm) return null;
  const authors = (image?.authors ?? []).filter(
    (a, i, list) =>
      a.displayName?.trim() && list.findIndex((b) => b.displayName === a.displayName && b.uri === a.uri) === i,
  );
  if (grouped && google && !authors.length && !osm) return null;
  return (
    <View style={[styles.line, style]}>
      {osm && (
        <Text
          accessibilityRole="link"
          style={styles.credit}
          onPress={(e) => {
            e.stopPropagation();
            void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {});
          }}
        >
          © OpenStreetMap contributors
        </Text>
      )}
      {google && !grouped && (
        <Text style={[styles.credit, { color: dark ? '#FFFFFF' : '#5E5E5E' }]} maxFontSizeMultiplier={1.33}>
          Google Maps
        </Text>
      )}
      {google &&
        authors.map(({ displayName, uri }, i) => {
          const url = safeLink(uri);
          return (
            <Text
              key={i}
              style={[styles.credit, styles.author, dark && { color: '#ccc' }]}
              accessibilityRole={url ? 'link' : undefined}
              accessibilityLabel={'Photo by ' + displayName}
              onPress={
                url
                  ? (e) => {
                      e.stopPropagation();
                      void Linking.openURL(url).catch(() => {});
                    }
                  : undefined
              }
            >
              {grouped ? 'Photo by ' : '· '}
              {displayName}
            </Text>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 5, rowGap: 1 },
  credit: { fontSize: 12, fontFamily: Fonts.ui, color: Colors.textSecondary },
  author: { flexShrink: 1 },
});
