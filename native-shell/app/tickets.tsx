import { EventCredit } from '@/src/components/event-credit';
import { TourPressable, TourScrollView } from '@/src/components/first-use/walkthrough';
import {AddToCalendar,useOpenCalendar} from '@/src/calendar/shared';
import {cityEntry,ticketEntry} from '@/src/calendar/model';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Sparkles,
  Ticket as TicketIcon,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { BrandMark } from '@/src/components/brand-mark';
import { PrimaryButton } from '@/src/components/primary-button';
import { ScreenLoading, ScreenMessage } from '@/src/components/screen-state';
import type { Ticket, TicketSaleItem } from '@/src/models';
import { useAuth } from '@/src/providers/auth-provider';
import { useEchooLocation } from '@/src/providers/location-provider';
import { activeEvent } from '@/src/services/activities';
import { areaZone } from '@/src/services/browse';
import { getMyTickets, getTicketsForSale } from '@/src/services/api';
import { Colors, Fonts, Spacing } from '@/src/theme/tokens';
import { triggerHaptic } from '@/src/utils/haptics';

function formatEventDate(value: string | null | undefined, zone: string): string {
  if (!value) return 'Dates to be announced';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Dates to be announced';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat(zone === 'Europe/London' ? 'en-GB' : 'en-CA', {
    timeZone: dateOnly ? 'UTC' : zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: dateOnly ? undefined : 'numeric',
    minute: dateOnly ? undefined : '2-digit',
  }).format(date);
}

function formatFullDate(value: string | null | undefined): string {
  if (!value) return 'Date to be confirmed';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Date to be confirmed';
  return new Intl.DateTimeFormat('en-CA', {
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(date);
}

export default function TicketsScreen() {
  const router = useRouter();
  const openCalendar = useOpenCalendar();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { location } = useEchooLocation();
  const { tab: initialTab } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'on_sale' | 'my_passes'>(initialTab === 'my_passes' ? 'my_passes' : 'on_sale');
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const onSaleQuery = useQuery({
    staleTime: 120_000,
    enabled: tab === 'on_sale',
    queryKey: ['tickets-for-sale', location.market, location.city],
    queryFn: ({ signal }) => getTicketsForSale(location.city, signal, location.market),
  });

  const [now, setNow] = useState(Date.now);
  React.useEffect(() => {
    if (tab !== 'on_sale') return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [tab]);
  const upcoming = onSaleQuery.data?.filter(item => activeEvent(item, now, item.venueTimeZone || areaZone(location)));

  const myTicketsQuery = useQuery({
    queryKey: ['my-tickets', user?.id],
    enabled: Boolean(user?.id),
    queryFn: ({ signal }) => getMyTickets(signal),
  });

  async function handleCopyCode(code: string, index: number) {
    if (!code) return;
    void triggerHaptic.selection();
    try {
      const result = await Share.share({
        message: `Echoo Pass Code: ${code}`,
        title: 'Echoo Ticket Pass',
      });
      if (result.action !== Share.sharedAction) return;
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex(null), 2000);
    } catch {
      // Best-effort
    }
  }

  function handleOpenTicket(url: string) {
    if (!url) {
      Alert.alert('Ticket link unavailable', 'Check with the organiser for booking details.');
      return;
    }
    void triggerHaptic.light();
    void Linking.openURL(url).catch(() => Alert.alert('Could not open ticket link', 'Try again later.'));
  }

  function handleAddToCalendar(ticket: Ticket) {
    openCalendar(ticketEntry(ticket));
  }

  return (
    <View style={styles.screen}>
      <LinearGradient
        pointerEvents="none"
        colors={[Colors.glow, Colors.background, Colors.background]}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 44) + 6 }]}>
        <TourPressable tour="tickets-back"
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <ArrowLeft size={19} color={Colors.ink} />
        </TourPressable>
        <BrandMark size="small" />
        <View style={{ width: 40 }} />
      </View>

      <TourScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={tab === 'on_sale' ? onSaleQuery.isRefetching : myTicketsQuery.isRefetching}
            onRefresh={() => {
              if (tab === 'on_sale') void onSaleQuery.refetch();
              else void myTicketsQuery.refetch();
            }}
            tintColor={Colors.peach}
          />
        }
      >
        <View style={styles.topCopy}>
          <Text style={styles.eyebrow}>ECHOO TICKETING</Text>
          <Text style={styles.title}>Passes & live access.</Text>
          <Text style={styles.subtitle}>
            Live event drops around {location.label}, priority booking, and your confirmed passes.
          </Text>
        </View>

        {/* Tab Selector */}
        <View style={styles.tabTrack}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: tab === 'on_sale' }}
            onPress={() => {
              void triggerHaptic.selection();
              setTab('on_sale');
            }}
            style={[styles.tabButton, tab === 'on_sale' && styles.tabButtonActive]}
          >
            <Sparkles size={14} color={tab === 'on_sale' ? Colors.inkDark : Colors.textMuted} />
            <Text style={[styles.tabButtonText, tab === 'on_sale' && styles.tabButtonTextActive]}>
              On Sale Now
            </Text>
          </Pressable>
          <TourPressable tour="passes"
            accessibilityRole="button"
            accessibilityState={{ selected: tab === 'my_passes' }}
            onPress={() => {
              void triggerHaptic.selection();
              setTab('my_passes');
            }}
            style={[styles.tabButton, tab === 'my_passes' && styles.tabButtonActive]}
          >
            <TicketIcon size={14} color={tab === 'my_passes' ? Colors.inkDark : Colors.textMuted} />
            <Text style={[styles.tabButtonText, tab === 'my_passes' && styles.tabButtonTextActive]}>
              My Passes {myTicketsQuery.data?.length ? `(${myTicketsQuery.data.length})` : ''}
            </Text>
          </TourPressable>
        </View>

        {/* ON SALE TAB */}
        {tab === 'on_sale' ? (
          onSaleQuery.isLoading ? (
            <ScreenLoading label="Loading live ticket drops…" />
          ) : onSaleQuery.isError ? (
            <ScreenMessage
              title="Tickets could not load"
              body="Unable to fetch live event drops. Pull to refresh."
              action={<PrimaryButton label="Try again" onPress={() => onSaleQuery.refetch()} />}
            />
          ) : upcoming?.length ? (
            <View style={styles.salesList}>
              {upcoming.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => handleOpenTicket(item.detailUrl)}
                  style={({ pressed }) => [styles.saleCard, pressed && styles.pressed]}
                >
                  <View style={styles.saleArt}>
                    {item.imageUrl ? (
                      <Image source={{ uri: item.imageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                    ) : (
                      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#2a2723' }]} />
                    )}
                  </View>
                  <View style={styles.saleCopy}>
                    <View style={styles.ticketMetaRow}>
                      <Text style={styles.saleCategory}>{item.category || 'Live Event'}</Text>
                      {item.priceLabel && item.priceLabel.toLowerCase() !== 'see tickets' ? (
                        <View style={styles.priceBadge}>
                          <Text style={styles.priceBadgeText}>{item.priceLabel}</Text>
                        </View>
                      ) : null}
                    </View>
                    <AddToCalendar entry={cityEntry(item)} />
                    <Text style={styles.saleTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.saleMeta} numberOfLines={1}>
                      {formatEventDate(item.startsAt, item.venueTimeZone || areaZone(location))}
                      {item.subtitle ? ` · ${item.subtitle}` : ''}
                    </Text>
                    <EventCredit source={item.source} />
                    <View style={styles.saleActionRow}>
                      <Text style={styles.saleCity}>{item.city || location.city}</Text>
                      <View style={styles.saleGetBtn}>
                        <Text style={styles.saleGetText}>{item.actionLabel || 'See tickets'}</Text>
                      </View>
                    </View>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No live ticket drops right now</Text>
              <Text style={styles.emptyBody}>
                Live show allocations around {location.label} will appear here as promoters drop them.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/(tabs)/discover', params: { intent: 'events' } })}
                style={styles.browseLink}
              >
                <Text style={styles.browseLabel}>Explore city events</Text>
                <ChevronRight size={16} color={Colors.peach} />
              </Pressable>
            </View>
          )
        ) : null}

        {/* MY PASSES TAB */}
        {tab === 'my_passes' ? (
          <View style={styles.myPassesWrap}>
            {myTicketsQuery.isLoading ? (
              <ScreenLoading label="Looking up your passes…" />
            ) : myTicketsQuery.isError ? (
              <ScreenMessage title="Could not load your passes" body="Check your connection and sign in with your verified account."
                action={<PrimaryButton label="Try again" onPress={() => void myTicketsQuery.refetch()} />} />
            ) : myTicketsQuery.data?.length ? (
              <View style={styles.passList}>
                {myTicketsQuery.data.map((ticket, idx) => (
                  <View key={ticket.id || idx} style={styles.passCard}>
                    <View style={styles.passArt}>
                      {ticket.imageUrl ? (
                        <Image source={{ uri: ticket.imageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                      ) : (
                        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#24221d' }]} />
                      )}
                    </View>

                    <View style={styles.passBody}>
                      <View style={styles.ticketMetaRow}>
                        <View style={styles.statusBadge}>
                          <View style={styles.statusDot} />
                          <Text style={styles.statusBadgeText}>{(ticket.status || 'CONFIRMED').toUpperCase()}</Text>
                        </View>
                        {ticket.tierName ? (
                          <View style={styles.priceBadge}>
                            <Text style={styles.priceBadgeText}>{ticket.tierName}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.passTitle} numberOfLines={2}>
                        {ticket.eventTitle || 'Echoo Event Pass'}
                      </Text>
                      <Text style={styles.passDate}>{formatFullDate(ticket.startsAt)}</Text>
                      <Text style={styles.passLocation} numberOfLines={1}>
                        {[ticket.venueName, ticket.city].filter(Boolean).join(' · ')}
                      </Text>

                      {/* Display Code Monospace Box */}
                      <View style={styles.codeCard}>
                        <View style={styles.codeWrap}>
                          <Text style={styles.codeLabel}>ENTRY CODE</Text>
                          <Text style={styles.codeText} numberOfLines={1}>
                            {ticket.ticketCode || 'TICKET-CODE-PENDING'}
                          </Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => handleCopyCode(ticket.ticketCode, idx)}
                          style={styles.copyBtn}
                        >
                          {copiedIndex === idx ? (
                            <>
                              <Check size={13} color={Colors.peachLight} />
                              <Text style={styles.copyBtnText}>Shared</Text>
                            </>
                          ) : (
                            <>
                              <Copy size={13} color={Colors.peachLight} />
                              <Text style={styles.copyBtnText}>Share</Text>
                            </>
                          )}
                        </Pressable>
                      </View>

                      {/* Actions */}
                      <View style={styles.passActions}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => handleAddToCalendar(ticket)}
                          style={styles.passActionSecondary}
                        >
                          <Calendar size={14} color={Colors.ink} />
                          <Text style={styles.passActionSecondaryText}>Calendar</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() =>
                            router.push({
                              pathname: '/(tabs)/discover',
                              params: { intent: 'events' },
                            })
                          }
                          style={styles.passActionPrimary}
                        >
                          <ExternalLink size={14} color={Colors.inkDark} />
                          <Text style={styles.passActionPrimaryText}>Explore events</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>Nothing saved here yet</Text>
                <Text style={styles.emptyBody}>
                  Passes confirmed through Echoo appear here when you sign in with the account you used at checkout.
                </Text>
              </View>
            )}
          </View>
        ) : null}
      </TourScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.glassPill,
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 80,
    gap: 18,
  },
  topCopy: {
    gap: 6,
  },
  eyebrow: {
    color: Colors.peach,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {
    color: Colors.ink,
    fontFamily: Fonts.display,
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.8,
    lineHeight: 38,
  },
  subtitle: {
    color: Colors.textSecondary,
    fontFamily: Fonts.ui,
    fontSize: 14,
    lineHeight: 20,
  },
  tabTrack: {
    flexDirection: 'row',
    borderRadius: 16,
    backgroundColor: Colors.glassPill,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 4,
    gap: 6,
  },
  tabButton: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
  },
  tabButtonActive: {
    backgroundColor: Colors.peach,
  },
  tabButtonText: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 13,
    color: Colors.textMuted,
  },
  tabButtonTextActive: {
    color: Colors.inkDark,
  },
  salesList: {
    gap: 16,
  },
  saleCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    overflow: 'hidden',
  },
  saleArt: {
    height: 180,
    position: 'relative',
    backgroundColor: '#262420',
  },
  saleCopy: {
    padding: 18,
    gap: 10,
  },
  ticketMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(247, 213, 178, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(247, 213, 178, 0.3)',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Colors.peach,
  },
  statusBadgeText: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 10,
    color: Colors.peachLight,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  priceBadge: {
    backgroundColor: Colors.glassPill,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  priceBadgeText: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 11,
    color: Colors.ink,
    fontWeight: '700',
  },
  saleCategory: {
    fontFamily: Fonts.uiMedium,
    fontSize: 12,
    color: Colors.textSecondary,
    marginLeft: 'auto',
  },
  saleTitle: {
    color: Colors.ink,
    fontFamily: Fonts.display,
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 27,
    letterSpacing: -0.4,
  },
  saleMeta: {
    color: Colors.textSecondary,
    fontFamily: Fonts.ui,
    fontSize: 13,
    lineHeight: 18,
  },
  saleActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    marginTop: 2,
  },
  saleCity: {
    fontFamily: Fonts.ui,
    fontSize: 12,
    color: Colors.textMuted,
    flexShrink: 1,
  },
  saleGetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.peach,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 9,
    minHeight: 38,
  },
  saleGetText: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.inkDark,
    letterSpacing: 0.2,
  },
  myPassesWrap: {
    gap: 16,
  },
  passList: {
    gap: 18,
  },
  passCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    overflow: 'hidden',
  },
  passArt: {
    height: 140,
    position: 'relative',
    backgroundColor: '#24221d',
  },
  passStatusPill: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: Colors.glassBackground,
    borderWidth: 1,
    borderColor: Colors.peach,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  passStatusText: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 9,
    color: Colors.peach,
    letterSpacing: 0.8,
  },
  passTierPill: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    backgroundColor: Colors.glassBackground,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  passTierText: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 10,
    color: Colors.ink,
    letterSpacing: 0.4,
  },
  passBody: {
    padding: 16,
    gap: 8,
  },
  passTitle: {
    color: Colors.ink,
    fontFamily: Fonts.display,
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 27,
  },
  passDate: {
    color: Colors.peach,
    fontFamily: Fonts.uiMedium,
    fontSize: 13,
  },
  passLocation: {
    color: Colors.textMuted,
    fontFamily: Fonts.ui,
    fontSize: 12,
  },
  codeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.glassBackground,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 4,
  },
  codeWrap: {
    gap: 2,
  },
  codeLabel: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 9,
    letterSpacing: 1,
    color: Colors.textSecondary,
  },
  codeText: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 16,
    letterSpacing: 1.2,
    color: Colors.peachLight,
    fontWeight: '700',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(247, 213, 178, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(247, 213, 178, 0.3)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  copyBtnText: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 11,
    color: Colors.peachLight,
  },
  passActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  passActionSecondary: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    backgroundColor: Colors.glassPill,
  },
  passActionSecondaryText: {
    color: Colors.ink,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 12,
  },
  passActionPrimary: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    backgroundColor: Colors.peach,
  },
  passActionPrimaryText: {
    color: Colors.inkDark,
    fontFamily: Fonts.uiSemiBold,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: 20,
    backgroundColor: Colors.glassPill,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    gap: 8,
  },
  emptyTitle: {
    color: Colors.ink,
    fontFamily: Fonts.display,
    fontSize: 20,
    fontWeight: '600',
  },
  emptyBody: {
    color: Colors.textSecondary,
    fontFamily: Fonts.ui,
    fontSize: 13,
    lineHeight: 19,
  },
  browseLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  browseLabel: {
    fontFamily: Fonts.uiSemiBold,
    fontSize: 13,
    color: Colors.peach,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.99 }],
  },
});
