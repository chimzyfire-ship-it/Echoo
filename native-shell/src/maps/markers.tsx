import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Marker, type MapStyleElement } from 'react-native-maps';
import { CalendarDays, Coffee, Landmark, MapPin, Martini, Music2, Trees, Utensils } from 'lucide-react-native';
import { DarkColors as Colors, Fonts } from '../theme/tokens';
import type { Cluster, MapItem } from './model';

export function mapStyle(dark: boolean): MapStyleElement[] {
  const ink = dark ? '#D8D3C9' : '#595651';
  const ground = dark ? '#242526' : '#F2EEE6';
  return [
    { elementType: 'geometry', stylers: [{ color: ground }] },
    { elementType: 'labels.text.fill', stylers: [{ color: ink }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: ground }] },
    { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: dark ? '#253832' : '#DAE5CF' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: dark ? '#3D3D3F' : '#FFFFFF' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: dark ? '#655344' : '#EEDABC' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: dark ? '#122733' : '#C2DBE8' }] },
    { featureType: 'transit.line', elementType: 'geometry', stylers: [{ color: dark ? '#574F46' : '#D9C9B8' }] },
  ];
}

export function pinKind(item: MapItem) {
  const category = item.place?.category || '';
  if (item.plan || item.place?.type === 'event') return { Icon: CalendarDays, color: '#C9BFFF' };
  if (/café|cafe|coffee|bakery/i.test(category)) return { Icon: Coffee, color: '#F7D5B2' };
  if (/restaurant|food|meal|dining/i.test(category)) return { Icon: Utensils, color: '#FFAB89' };
  if (/bar|night|pub|lounge/i.test(category)) return { Icon: Martini, color: '#F9ABC7' };
  if (/park|garden|trail|hike/i.test(category)) return { Icon: Trees, color: '#9AD9BE' };
  if (/art|museum|gallery/i.test(category)) return { Icon: Landmark, color: '#ADCBF8' };
  if (/concert|music|theat/i.test(category)) return { Icon: Music2, color: '#D8AFFB' };
  return { Icon: MapPin, color: Colors.peach };
}

export function VenueMarker({ group, selected, onPress, saved, number }: { saved: boolean; number?: number; group: Cluster; selected: boolean; onPress: () => void }) {
  const count = group.items.length;
  const { Icon, color } = pinKind(group.items[0]);
  const photo = selected && count===1 ? group.items[0].place?.image?.url : undefined;
  const [loaded,setLoaded]=useState<string>();
  const tone = saved ? Colors.gold : count > 1 ? Colors.ink : color;
  const [tracking, setTracking] = useState(true);
  useEffect(() => {
    // Android renders custom marker views to bitmaps. Stop repainting after
    // the initial snapshot and only refresh the bitmap when its content changes.
    setTracking(true);
    const timer = setTimeout(() => setTracking(false), 250);
    return () => clearTimeout(timer);
  }, [count, selected, tone, Icon, loaded, number]);
  return (
    <Marker coordinate={{ latitude: group.latitude, longitude: group.longitude }}
      accessibilityLabel={count > 1 ? count + ' places, zoom in' : group.items[0].title}
      zIndex={selected ? 5 : count > 1 ? 3 : 2} anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={tracking} onPress={onPress} stopPropagation>
      <View collapsable={false} style={styles.target}>
        <View style={[styles.dot, { borderColor: tone }, selected && styles.selected, selected && { backgroundColor: tone },saved && {borderColor:Colors.gold,borderWidth:3}]}>
          {photo ? <Image source={{uri:photo}} onLoad={()=>setLoaded(photo)} style={{position:'absolute',height:35,width:35,borderRadius:18}}/>:null}
          {count > 1 || number
            ? <Text style={[styles.count, selected && { color: Colors.inkDark }]}>{count>1?count:number}</Text>
            : photo && loaded===photo ? null : <Icon size={selected ? 22 : 17} strokeWidth={2.2} color={selected ? Colors.inkDark : tone} />}
        </View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  target: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  dot: { backgroundColor: '#201E1D', width: 35, height: 35, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  selected: { width: 43, height: 43, borderRadius: 22, borderWidth: 3, borderColor: '#201E1D' },
  count: { fontFamily: Fonts.uiBold, fontSize: 14, color: Colors.ink },
});
