import { ArrowUp, CalendarPlus, Frame, X } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors as C, Fonts as F } from '../theme/tokens';
import { leg } from './flow';
import { type MapItem } from './model';
import { PlaceCredit } from '../components/place-credit';

export function FlowSheet({
  stops,
  change,
  close,
  calendar,
  fit,
}: {
  stops: MapItem[];
  change: (items: MapItem[]) => void;
  close: () => void;
  calendar: () => void;
  fit?: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={s.root}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close Flow" onPress={close} />
        <View style={[s.panel, { paddingBottom: Math.max(insets.bottom, 20) }]} accessibilityViewIsModal>
          <View style={s.row}>
            <Text style={s.title}>Your Flow</Text>
            <Pressable
              accessibilityRole="button"
              style={s.icon}
              onPress={close}
              accessibilityLabel="Close Flow"
            >
              <X size={21} color={C.ink} />
            </Pressable>
          </View>
          <ScrollView>
            {stops.map((stop, i) => {
              const approach = i ? leg(stops[i - 1], stop) : null;
              return (
                <View key={stop.id}>
                  {approach && (
                    <Text style={s.leg}>
                      {approach.distance} direct
                      {approach.walk ? ' · about ' + approach.walk + ' min on foot' : ''}
                    </Text>
                  )}
                  <View style={s.row}>
                    <Text style={s.number}>{i + 1}</Text>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={s.name}>{stop.title}</Text>
                      <Text style={s.note}>{stop.address}</Text>
                      <PlaceCredit source={stop.place?.source} />
                    </View>
                    {i > 0 && (
                      <Pressable
                        accessibilityRole="button"
                        style={s.icon}
                        accessibilityLabel={'Move ' + stop.title + ' earlier'}
                        onPress={() => {
                          const next = stops.slice();
                          [next[i - 1], next[i]] = [next[i], next[i - 1]];
                          change(next);
                        }}
                      >
                        <ArrowUp color={C.peach} size={17} />
                      </Pressable>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      style={s.icon}
                      accessibilityLabel={'Remove ' + stop.title}
                      onPress={() => {
                        change(stops.filter((s) => s.id !== stop.id));
                        if (stops.length === 1) close();
                      }}
                    >
                      <X color={C.textSecondary} size={17} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
            <Text style={[s.note, { marginTop: 16 }]}>
              {stops.length < 3 ? 'Add up to three places on the map. ' : ''}Distances are straight lines. Check
              directions for actual travel time.
            </Text>
          </ScrollView>
          {fit && (
            <Pressable style={s.fit} accessibilityRole="button" onPress={fit}>
              <Frame size={17} color={C.peach} />
              <Text style={s.name}>Show stops on map</Text>
            </Pressable>
          )}
          <Pressable style={s.action} accessibilityRole="button" onPress={calendar}>
            <CalendarPlus size={18} color={C.inkDark} />
            <Text style={[s.name, { color: C.inkDark }]}>Choose date &amp; time</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: '#09070688' },
  panel: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '85%',
    backgroundColor: C.cardSolid,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    gap: 14,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: F.display, fontSize: 26, color: C.ink, flex: 1 },
  number: {
    borderRadius: 16,
    width: 32,
    lineHeight: 32,
    backgroundColor: C.peachSubtle,
    color: C.peach,
    textAlign: 'center',
    fontFamily: F.uiSemiBold,
    marginRight: 5,
  },
  name: { fontFamily: F.uiSemiBold, fontSize: 16, color: C.ink },
  note: { fontFamily: F.ui, fontSize: 13, color: C.textSecondary, lineHeight: 18 },
  leg: {
    fontFamily: F.uiMedium,
    fontSize: 13,
    color: C.peach,
    borderLeftWidth: 1,
    borderLeftColor: C.peachBorder,
    padding: 12,
    marginVertical: 7,
    marginLeft: 15,
  },
  icon: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  fit: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  action: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.peach,
    minHeight: 52,
    borderRadius: 22,
  },
});
