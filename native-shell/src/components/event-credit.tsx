import { Linking, StyleSheet, Text } from 'react-native';
import { Colors, Fonts } from '../theme/tokens';

const sources: Readonly<Record<string, [string, string]>> = {
  'City of Red Deer': [
    'Contains information licensed under the Open Government Licence – The City of Red Deer',
    'https://data.reddeer.ca/about',
  ],
  'City of Toronto': [
    'City of Toronto · Open Government Licence',
    'https://open.toronto.ca/open-data-license/',
  ],
  GoodGym: ['GoodGym · CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
};

export function EventCredit({ source }: { source?: string }) {
  const credit = source && Object.hasOwn(sources, source) ? sources[source] : undefined;
  if (!credit) return null;
  const [label, url] = credit;
  return (
    <Text
      style={styles.credit}
      accessibilityRole="link"
      onPress={(event) => {
        event.stopPropagation();
        void Linking.openURL(url).catch(() => {});
      }}
    >
      {label}
    </Text>
  );
}
const styles = StyleSheet.create({
  credit: { fontSize: 11, fontFamily: Fonts.ui, color: Colors.textSecondary },
});
