import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import type { Market } from '../models';
import { isDark } from '../theme/appearance';

// Two photographs per country and appearance, all bundled for offline starts.
const photos = {
  CA: {
    day: [require('../../assets/countries/toronto-day.jpg'), require('../../assets/countries/lake-louise.jpg')],
    night: [
      require('../../assets/countries/toronto-night.jpg'),
      require('../../assets/countries/vancouver-night.jpg'),
    ],
  },
  GB: {
    day: [require('../../assets/countries/edinburgh.jpg'), require('../../assets/countries/westminster.jpg')],
    night: [require('../../assets/soho.jpg'), require('../../assets/countries/tower-bridge.jpg')],
  },
  US: {
    day: [require('../../assets/countries/golden-gate.jpg'), require('../../assets/countries/manhattan.jpg')],
    night: [
      require('../../assets/countries/new-york-night.jpg'),
      require('../../assets/countries/chicago-night.jpg'),
    ],
  },
};

type Country = Market['country'];
type Layer = { id: number; source: number; first: boolean };

function Frame({ layer, ready }: { layer: Layer; ready: (id: number) => void }) {
  const opacity = useRef(new Animated.Value(layer.first ? 1 : 0)).current;
  const reduced = useReducedMotion();
  useEffect(() => () => opacity.stopAnimation(), [opacity]);
  return (
    <Animated.Image
      source={layer.source}
      accessible={false}
      resizeMode="cover"
      fadeDuration={0}
      style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity }]}
      onLoad={() => {
        if (layer.first) return;
        // Start after the location sheet dismisses. Keep the previous photo
        // underneath until the replacement has actually loaded and faded in.
        Animated.timing(opacity, {
          toValue: 1,
          duration: reduced ? 0 : 620,
          delay: reduced ? 0 : 240,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) ready(layer.id);
        });
      }}
    />
  );
}

export function CountryWallpaper({ country, city }: { country: Country; city: string }) {
  const period = isDark ? 'night' : 'day';
  const [first] = useState(() => Math.floor(Math.random() * 2));
  const last = useRef({ country, city });
  const indexes = useRef<Partial<Record<Country, number>>>({ [country]: first });
  const [layers, setLayers] = useState<Layer[]>(() => [
    { id: 0, source: photos[country][period][first], first: true },
  ]);
  useEffect(() => {
    if (last.current.country === country && last.current.city === city) return;
    last.current = { country, city };
    const prior = indexes.current[country];
    const index = prior == null ? Math.floor(Math.random() * 2) : 1 - prior;
    indexes.current[country] = index;
    setLayers((current) => [
      current[0],
      {
        id: current[current.length - 1].id + 1,
        source: photos[country][period][index],
        first: false,
      },
    ]);
  }, [country, city, period]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {layers.map((layer) => (
        <Frame
          key={layer.id}
          layer={layer}
          ready={(id) =>
            setLayers((current) =>
              current[current.length - 1].id === id ? [current[current.length - 1]] : current,
            )
          }
        />
      ))}
    </View>
  );
}
