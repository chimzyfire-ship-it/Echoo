module.exports = ({ config }) => {
  const androidMapsKey = process.env.ANDROID_GOOGLE_MAPS_API_KEY || config.android?.config?.googleMaps?.apiKey;
  const iosMapsKey = process.env.IOS_GOOGLE_MAPS_API_KEY || config.ios?.config?.googleMapsApiKey;
  const projectId = process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId;
  return {
    ...config,
    plugins: [
      ...(config.plugins || []),
      ...(iosMapsKey || androidMapsKey ? [['react-native-maps', {
        iosGoogleMapsApiKey: iosMapsKey,
        androidGoogleMapsApiKey: androidMapsKey,
      }]] : []),
    ],
    android: {
      ...config.android,
      config: {
        ...config.android?.config,
        ...(androidMapsKey ? { googleMaps: { apiKey: androidMapsKey } } : {}),
      },
    },
    extra: {
      ...config.extra,
      iosMapsConfigured: Boolean(iosMapsKey),
      androidMapsConfigured: Boolean(androidMapsKey),
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}),
    },
  };
};
