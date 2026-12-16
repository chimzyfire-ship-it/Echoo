import {AddToCalendar} from '@/src/calendar/shared';
import {flowEntry} from '@/src/calendar/model';
import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { QuickPlan, QuickPlanStop } from '@/src/models';
import { formatPlanBudget, formatStopCost } from '@/src/services/plan-format';

import { PlanConnection } from '@/src/components/plan-connection';
import { Colors, Fonts } from '@/src/theme/tokens';

function PlacePhoto({ place }: { place: QuickPlanStop }) {
  const [failed, setFailed] = useState(false);
  return place.imageUrl && !failed ? <Image source={{ uri: place.imageUrl }} accessibilityLabel={place.name} style={styles.photo} resizeMode="cover" onError={() => setFailed(true)} /> :
    null;
}

export function QuickPlanCard({ plan, renderProgress, onPlaceLayout }: { plan: QuickPlan; renderProgress?: (place: QuickPlanStop, index: number) => React.ReactNode; onPlaceLayout?: (id: string, y: number) => void }) {
  return <View style={styles.root}>
    <View style={styles.intro}>
      <Text style={styles.kicker}>YOUR OUTING{plan.city ? ` IN ${plan.city.toUpperCase()}` : ''}</Text>
      <Text style={styles.title}>{plan.title}</Text>
      <Text style={styles.body}>{plan.stopCount} of {plan.requestedStopCount} stops · About {plan.totalDurationMinutes ?? (plan.stopCount * 75 + plan.totalTravelMinutes)} min</Text>
      <Text style={styles.budget}>{formatPlanBudget(plan)}</Text>
      <Text style={styles.caption}>CAD estimate excluding travel, tax and tips.</Text>
      <AddToCalendar entry={flowEntry(plan)} />
    </View>
    {plan.stops.map((place, index) => <View key={place.id} onLayout={(event) => onPlaceLayout?.(place.id, event.nativeEvent.layout.y)}>
      {index > 0 ? <PlanConnection minutes={place.travelMinutes} mode={plan.travelMode} verified={plan.travelVerified} /> : null}
      <View style={styles.place}>
        <PlacePhoto key={place.imageUrl} place={place} />
        <View style={styles.copy}>
          <Text style={styles.kicker}>{index + 1}  {place.isAnchor ? '· YOUR PICK' : ''}</Text>
          <Text style={styles.name}>{place.name}</Text>
          <Text style={styles.body}>{place.category.replace(/[_-]+/g, ' ')}{place.address ? `, ${place.address}` : ''}</Text>
          <View style={styles.facts}><Text style={styles.fact}>Suggested {place.arrivalAt ? `${new Date(place.arrivalAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: plan.timezone || 'America/Toronto' })}, ` : ''}{place.time}</Text><Text style={styles.fact}>Allow {place.durationMinutes ?? 75} min</Text></View>
          <Text style={styles.budget}>{formatStopCost(place)}</Text>
          <Text style={styles.caption}>{place.availability === 'open' ? 'Within listed hours' : place.availability === 'check_hours' ? 'Outside listed hours. Change the time.' : 'Check hours with the venue'}</Text>
          {renderProgress?.(place, index)}
        </View>
      </View>
    </View>)}
    <Text style={styles.caption}>{plan.availabilityNote}</Text>
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: 22 }, intro: { gap: 12, paddingBottom: 6 }, kicker: { fontFamily: Fonts.uiSemiBold, color: Colors.peach, fontSize: 10, letterSpacing: 1.5 },
  title: { fontFamily: Fonts.display, color: Colors.ink, fontSize: 29, lineHeight: 34, letterSpacing: -1 },
  body: { fontFamily: Fonts.ui, color: Colors.textSecondary, fontSize: 14, lineHeight: 21 },
  caption: { fontFamily: Fonts.ui, color: Colors.textSecondary, fontSize: 12, lineHeight: 18 },
  budget: { fontFamily: Fonts.uiSemiBold, color: Colors.peach, fontSize: 16, lineHeight: 23 },
  place: { borderRadius: 22, overflow: 'hidden', backgroundColor: Colors.surfaceElevated },
  photo: { width: '100%', aspectRatio: 2.15, backgroundColor: Colors.surface },
  fallback: { minHeight: 180, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 12, backgroundColor: Colors.surface },
  fallbackName: { fontFamily: Fonts.display, color: Colors.textSecondary, fontSize: 28 },
  copy: { padding: 20, gap: 10 }, name: { fontFamily: Fonts.display, color: Colors.ink, fontSize: 26, lineHeight: 32 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingTop: 6 }, fact: { fontFamily: Fonts.uiMedium, color: Colors.ink, fontSize: 14 },
  connection: { alignItems: 'center', gap: 9, paddingBottom: 22 }, line: { height: 17, width: 1, backgroundColor: Colors.peachBorder },
  connectionText: { fontFamily: Fonts.ui, color: Colors.textSecondary, fontSize: 12 },
});
