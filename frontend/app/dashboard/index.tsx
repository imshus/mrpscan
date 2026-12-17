import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  InteractionManager,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';

import { scopedKey } from '@/utils/userScopedStorage';

import { BottomNav } from '@/components/dashboard/BottomNav';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { EmployeeWelcomePopup } from '@/components/dashboard/EmployeeWelcomePopup';
import { fetchBusinessProfile } from '@/utils/businessProfileApi';
import { SubscriptionBanner } from '@/components/dashboard/SubscriptionBanner';
import { GradientView } from '@/components/ui/GradientView';
import { Colors, Gradients, Spacing } from '@/constants/theme';
import type { GoldRate, GoldRatesResponse } from '@/types/rates';
import type { SubscriptionOverview } from '@/types/subscription';
import { useAuthStore } from '@/store/authStore';
import { useGetGoldRatesQuery } from '@/store/goldRatesApi';
import { useGoldRateFigures } from '@/hooks/useGoldRateFigures';
import { karatFigure } from '@/utils/goldRateFigures';
import { formatKaratLabel } from '@/utils/goldRateUtils';
import {
  fetchSubscriptionOverview,
  fetchSubscriptionSummary,
  startFreeTrial,
  type SubscriptionSummary,
} from '@/utils/subscriptionApi';
import { licencePurchaseRoute } from '@/utils/platformCommerce';
import { useMatricesStore } from '@/store/matricesStore';
import { useSettingsAccess } from '@/hooks/useSettingsAccess';
import { rateViewFor, type RateViewKarat } from '@/constants/dashboardMatrices';

const CARAT_ORDER = ['22Kt', '20Kt', '18Kt', '14Kt', '9Kt'];

function sortGoldRates(rates: GoldRate[]): GoldRate[] {
  return [...rates].sort((a, b) => {
    const ai = CARAT_ORDER.indexOf(a.carat);
    const bi = CARAT_ORDER.indexOf(b.carat);
    if (ai === -1 && bi === -1) return a.carat.localeCompare(b.carat);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });
}

/**
 * Champagne metallic badge showing one rate value + label (mockup
 * .dash-rate-badge).
 *
 * `light` is for the two badla bhaw tiles, which sit on the metallic MCX card
 * rather than on white: the same champagne fill there made them disappear
 * into the card they were meant to stand out from.
 */
function RateBadge({
  value,
  label,
  light = false,
}: {
  value: string;
  label: string;
  light?: boolean;
}) {
  const body = (
    <>
      <Text style={[styles.rateBadgeValue, light && styles.rateBadgeValueLight]}>{value}</Text>
      <Text style={[styles.rateBadgeLabel, light && styles.rateBadgeLabelLight]}>{label}</Text>
    </>
  );

  if (light) {
    return <View style={[styles.rateBadge, styles.rateBadgeLight]}>{body}</View>;
  }

  return (
    <GradientView
      colors={Gradients.metallic}
      borderRadius={10}
      style={styles.rateBadge}
    >
      {body}
    </GradientView>
  );
}

/**
 * One of the two big tiles on the MCX card: the house's own Cash or RTGS
 * rate off its board, over its label. The signed badla figures under them
 * came off again at the shop's asking — the board rate already carries the
 * bhaw. A house that has not published shows a dash, never a zero.
 */
function BhawTile({ rate, label }: { rate: number | null; label: string }) {
  return (
    <View style={styles.bhawTile}>
      <Text style={styles.bhawTileRate}>
        {rate === null ? '—' : rate.toLocaleString('en-IN')}
      </Text>
      <Text style={styles.bhawTileLabel}>{label}</Text>
    </View>
  );
}

/** Live day / date / time tile (mockup .dash-time-tile). */
function TimeTile() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const dayLabel = now.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  const monthLabel = now.toLocaleDateString('en-US', { month: 'short' });
  const timeLabel = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  return (
    <GradientView
      colors={Gradients.metallic}
      borderRadius={16}
      style={styles.timeTile}
    >
      <Text style={styles.timeDay}>{dayLabel}</Text>
      <Text style={styles.timeDate}>
        {now.getDate()} {monthLabel}
      </Text>
      <Text style={styles.timeClock}>{timeLabel}</Text>
    </GradientView>
  );
}

// The last market data this phone showed. Home paints it instantly on the
// next open and refreshes behind the numbers instead of behind a spinner.
const HOME_SNAPSHOT_KEY = 'pratham-home-market-snapshot';
interface HomeSnapshot {
  gold: GoldRatesResponse;
  subscription: SubscriptionOverview | null;
}
async function readHomeSnapshot(): Promise<HomeSnapshot | null> {
  try {
    // One snapshot per signed-in account: the rows an employee sees are
    // their own, and a shared phone must not paint another account's.
    const raw = await AsyncStorage.getItem(scopedKey(HOME_SNAPSHOT_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HomeSnapshot;
    return parsed && parsed.gold && Array.isArray(parsed.gold.rates) ? parsed : null;
  } catch {
    return null;
  }
}
function writeHomeSnapshot(snapshot: HomeSnapshot, keyAtFetchStart: string): void {
  // The fetch may still be in flight when the account changes; resolving the
  // key now would file the old account's rates under the new account's
  // snapshot. The write only happens while the scope is the one it started in.
  if (scopedKey(HOME_SNAPSHOT_KEY) !== keyAtFetchStart) return;
  AsyncStorage.setItem(keyAtFetchStart, JSON.stringify(snapshot)).catch(() => {});
}

/** The read-only tile has no buttons; its handlers are never called. */
const noop = () => {};

export default function DashboardScreen() {
  const router = useRouter();
  const authUserRole = useAuthStore((s) => s.userRole);
  const [loading, setLoading] = useState(true);
  // True once any market data (snapshot or fresh) is on screen; the blocking
  // loader shows only before that.
  const hasDataRef = useRef(false);
  const subscriptionRef = useRef<SubscriptionOverview | null>(null);
  // The rates are the one cached response Gold Rate Settings reads and
  // saves into, so Home shows the figures Gold Rate Settings arrives at,
  // at the shop's asking. The last snapshot paints until it has answered.
  const [snapshotGold, setSnapshotGold] = useState<GoldRatesResponse | null>(null);
  const { data: liveGold, refetch: refetchGold } = useGetGoldRatesQuery();
  const gold = liveGold ?? snapshotGold ?? undefined;
  const mcxLiveRate = gold ? gold.mcxLiveRate : null;
  const goldRates = useMemo(() => gold?.rates ?? [], [gold]);
  const goldTaxSettings = gold?.taxSettings;
  const [subscriptionOverview, setSubscriptionOverview] = useState<SubscriptionOverview | null>(null);
  // An employee's read-only view of the shop's plan, for the same tile.
  const [employeeSubscription, setEmployeeSubscription] = useState<SubscriptionSummary | null>(null);
  const [trialActionLoading, setTrialActionLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void readHomeSnapshot().then((snapshot) => {
      if (cancelled || !snapshot || hasDataRef.current) return;
      setSnapshotGold(snapshot.gold);
      if (snapshot.subscription) {
        subscriptionRef.current = snapshot.subscription;
        setSubscriptionOverview(snapshot.subscription);
      }
      hasDataRef.current = true;
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  // A fresh answer is on screen and kept for the next open.
  useEffect(() => {
    if (!liveGold) return;
    hasDataRef.current = true;
    setLoading(false);
    writeHomeSnapshot({ gold: liveGold, subscription: subscriptionRef.current }, scopedKey(HOME_SNAPSHOT_KEY));
  }, [liveGold]);
  const { employee, userRole: settingsUserRole } = useSettingsAccess();
  const globalMatrixValues = useMatricesStore((s) => s.values);

  // Use employee's granular matrix permissions if logged in as employee, otherwise fallback to global device values
  const matrixValues = settingsUserRole === 'employee' && employee
    ? employee.permissions
    : globalMatrixValues;

  const sortedGoldRates = useMemo(
    // Dashboard Settings decides what the home screen shows. The rate table's
    // own "hide" flag used to override it here, so every karat card could
    // vanish while every matrix toggle was on — with nothing on this screen to
    // say why. That flag now only affects the rate table.
    () => sortGoldRates(goldRates),
    [goldRates],
  );
  // The figures Gold Rate Settings arrives at — MCX final, Retail final and
  // the RTGS rate ticked there — through the same calculation it uses, so
  // the two screens can never disagree. The karat rows are those figures'
  // share by purity.
  const { figures, houseName } = useGoldRateFigures(gold);
  // Shown only when the value says so. This read `!== false` before, which
  // made a key that was simply absent count as on — the opposite of a rule
  // whose whole point is that nothing but MCX appears unless it is chosen.
  // The Choose Gold Rate View grid: per karat, MCX / RTGS1 / RTGS2 / RETAIL.
  const view24k = rateViewFor(matrixValues as Record<string, boolean>, '24k');
  const show24kMcx = view24k.mcx;
  const show24kCard = view24k.mcx || view24k.rtgs1 || view24k.rtgs2 || view24k.retail;
  // RTGS1 is Gold Rate Settings' RTGS Rate 1, RTGS2 its Rate 2. Before the
  // grid, a karat's RTGS was the rate ticked there.
  const rtgs1Figure = (legacy: boolean) => (figures ? (legacy ? figures.rtgsSelected : figures.rtgsRate1) : null);

  const loadMarketData = useCallback(async (showLoader = true) => {
    // The blocking loader is for the first paint only; after that the numbers
    // stay on screen and update in place. Rates and the subscription are
    // fetched side by side and each lands as soon as it arrives.
    if (showLoader && !hasDataRef.current) setLoading(true);
    // The shared rates query, the one Gold Rate Settings saves into.
    const goldPromise = Promise.resolve().then(() => refetchGold().unwrap());
    const subscriptionPromise =
      authUserRole === 'business'
        ? fetchSubscriptionOverview().then((subscription) => {
            subscriptionRef.current = subscription;
            setSubscriptionOverview(subscription);
            return subscription;
          })
        : authUserRole === 'employee'
          ? fetchSubscriptionSummary().then((summary) => {
              setEmployeeSubscription(summary);
              return summary;
            })
          : Promise.resolve(null);
    const [goldResult, subscriptionResult] = await Promise.allSettled([goldPromise, subscriptionPromise]);
    if (subscriptionResult.status === 'rejected' && authUserRole === 'business') {
      subscriptionRef.current = null;
      setSubscriptionOverview(null);
    }
    // A server without the summary yet, or a failed read, leaves the space
    // empty as before rather than showing a made-up plan.
    if (subscriptionResult.status === 'rejected' && authUserRole === 'employee') {
      setEmployeeSubscription(null);
    }
    if (goldResult.status === 'rejected' && showLoader && !hasDataRef.current) {
      const reason = goldResult.reason as { data?: unknown } | undefined;
      const message =
        typeof reason?.data === 'string'
          ? reason.data
          : 'Failed to load market rates. Showing last known values.';
      Alert.alert('Market Data', message);
    }
    if (showLoader) setLoading(false);
  }, [authUserRole, refetchGold]);

  useEffect(() => {
    if (authUserRole !== 'business') return;
    if (!subscriptionOverview) return;
    if (subscriptionOverview.status !== 'FREE_TRIAL_LICENSE') return;
    if (!subscriptionOverview.trialEndDate) return;

    const endMs = new Date(subscriptionOverview.trialEndDate).getTime();
    if (!Number.isFinite(endMs)) return;

    const delay = endMs - Date.now();
    if (delay <= 0) {
      void loadMarketData(false);
      return;
    }

    const timeoutId = setTimeout(() => {
      void loadMarketData(false);
    }, delay + 500);

    return () => clearTimeout(timeoutId);
  }, [authUserRole, loadMarketData, subscriptionOverview]);

  // The header's title is the shop's GST-verified name. The cached copy paints
  // at once and this refresh keeps it true — after a reinstall, for an employee
  // who never went through signup, and if the shop's GST details change.
  const updateRegistration = useAuthStore((s) => s.updateRegistration);
  useEffect(() => {
    let cancelled = false;
    void fetchBusinessProfile().then((fresh) => {
      if (cancelled || !fresh?.businessName) return;
      updateRegistration({
        businessId: fresh.businessId,
        businessName: fresh.businessName,
        gstNumber: fresh.gstNumber,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [updateRegistration]);

  useFocusEffect(
    useCallback(() => {
      // Only the very first paint gets the blocking loader. The refresh waits
      // for the navigation transition to finish so coming back from the scan
      // flow never fetches rates and credits mid-animation — that contention
      // made the page look stuck.
      const task = InteractionManager.runAfterInteractions(() => {
        void loadMarketData(!hasDataRef.current);
      });
      return () => task.cancel();
    }, [loadMarketData]),
  );

  // Auto-refresh every 60 seconds, only while Home is on screen: under the
  // scanner these reads would compete with the tag's upload and analysis.
  // Coming back refreshes at once (the focus effect above).
  useFocusEffect(
    useCallback(() => {
      const intervalId = setInterval(() => {
        void loadMarketData(false);
      }, 60000);
      return () => clearInterval(intervalId);
    }, [loadMarketData]),
  );

  const handleStartTrial = useCallback(async () => {
    try {
      setTrialActionLoading(true);
      // The numbers come back from the server, so this cannot go stale when
      // the trial length or the credit grant changes in billing settings.
      const started = await startFreeTrial();
      await loadMarketData(false);
      Alert.alert(
        'Free Trial Started',
        `${started.creditBalance} scanning credits have been granted.`
          + (started.trialDays
            ? `\n\nYour free trial is valid for ${started.trialDays} days.`
            : '\n\nYour free trial is now active.'),
        [{ text: 'Continue' }],
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start free trial.';
      Alert.alert('Subscription', message);
    } finally {
      setTrialActionLoading(false);
    }
  }, [loadMarketData]);

  const handlePurchaseLicense = useCallback(() => {
    // Razorpay's screen on Android, Credits & Licence (Apple In-App Purchase)
    // on iPhone — never the other platform's (utils/platformCommerce.ts).
    router.push(licencePurchaseRoute() as Href);
  }, [router]);

  // A business sees the tile in every licence state — a bought subscription
  // included — because it is the home screen's only route to that page. An
  // employee sees the same tile, at the shop's asking, read-only: the plan and
  // credits, with no way to start a trial or buy.
  const showTopBanner = authUserRole === 'business';
  const showEmployeeBanner = authUserRole === 'employee' && employeeSubscription !== null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* The header stays put; only the market data scrolls beneath it. */}
      <DashboardHeader />
      <EmployeeWelcomePopup />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.cardsWrap}>
          {loading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={Colors.brandDeep} />
              <Text style={styles.loadingText}>Loading live MCX rates...</Text>
            </View>
          ) : (
            <>
              <View style={styles.topRow}>
                {showTopBanner ? (
                  <SubscriptionBanner
                    licenseStatus={subscriptionOverview?.status ?? 'NO_LICENSE'}
                    trialDaysRemaining={subscriptionOverview?.trialDaysRemaining || 0}
                    trialHoursRemaining={subscriptionOverview?.trialHoursRemaining || 0}
                    trialEndDate={subscriptionOverview?.trialEndDate || null}
                    // The configured length first: a trial that has not started
                    // is offered whatever the shop will actually get, and the
                    // licence's own figure — written when the licence was — can
                    // still say 10 on an account from before the seven-day rule.
                    trialDays={subscriptionOverview?.trialDaysConfigured ?? subscriptionOverview?.trialDays ?? 15}
                    onStartTrial={handleStartTrial}
                    onPurchase={handlePurchaseLicense}
                    trialExpiredAt={subscriptionOverview?.trialExpiredAt || null}
                    creditBalance={subscriptionOverview?.creditBalance}
                    loading={trialActionLoading}
                  />
                ) : showEmployeeBanner && employeeSubscription ? (
                  <SubscriptionBanner
                    readOnly
                    licenseStatus={employeeSubscription.status}
                    trialDaysRemaining={employeeSubscription.trialDaysRemaining || 0}
                    trialEndDate={employeeSubscription.trialEndDate || null}
                    trialExpiredAt={employeeSubscription.trialExpiredAt || null}
                    creditBalance={employeeSubscription.creditBalance}
                    onStartTrial={noop}
                    onPurchase={noop}
                  />
                ) : (
                  <View style={styles.topRowSpacer} />
                )}
                <TimeTile />
              </View>

              {figures && show24kCard ? (
                <View style={styles.mcxTopCard}>
                  {show24kMcx ? (
                  <>
                  <View style={styles.mcxTopRow}>
                    <View style={styles.mcxTopTitleWrap}>
                      <Text style={styles.mcxTopLabel}>MCX Gold Rate</Text>
                      <Text style={styles.mcxTopSub}>24 kt (99.5%)</Text>
                    </View>
                    {/* Gold Rate Settings' Final MCX Rate: the market MCX
                        with the shop's own change on it. A dash until the
                        boards have answered — never a number no bullion
                        card shows. */}
                    <Text style={styles.mcxTopValue}>
                      {figures.mcxFinal === null ? '—' : figures.mcxFinal.toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={styles.mcxDivider} />
                  </>
                  ) : (
                    <Text style={[styles.mcxTopSub, { textAlign: 'center' }]}>Gold 24 kt (99.5%)</Text>
                  )}

                  {/* Gold Rate Settings' Final Retail Rate and the RTGS rate
                      ticked there (Rate 1 or Rate 2), and the house they
                      stand on underneath. */}
                  {view24k.retail || view24k.rtgs1 || view24k.rtgs2 ? (
                  <View style={styles.mcxBhawRow}>
                    {view24k.retail ? <BhawTile rate={figures.retailFinal} label="Retail Rate" /> : null}
                    {/* Rate 1 as ticked in Gold Rate Settings (tax included); a
                        dash when the house has no board RTGS. */}
                    {view24k.rtgs1 ? (
                      <BhawTile
                        rate={rtgs1Figure(view24k.legacyRtgs)}
                        label={view24k.legacyRtgs ? 'RTGS Retail Rate' : 'RTGS Rate 1'}
                      />
                    ) : null}
                    {view24k.rtgs2 ? <BhawTile rate={figures.rtgsRate2} label="RTGS Rate 2" /> : null}
                  </View>
                  ) : null}

                  <Text style={styles.mcxSourceLine}>rate by {houseName}</Text>
                </View>
              ) : null}

              {sortedGoldRates.length > 0 ? (
                sortedGoldRates
                  .filter((rate) => {
                    const carat = rate.carat.toLowerCase();
                    return !(carat.includes('24') || rate.purity >= 99.5);
                  })
                  .map((rate) => {
                  const karatPrefix = rate.carat.replace('Kt', 'k').toLowerCase() as RateViewKarat;
                  const kv = rateViewFor(matrixValues as Record<string, boolean>, karatPrefix);
                  const showCash = kv.retail;
                  const showRtgs = kv.rtgs1;

                  if (!kv.mcx && !kv.retail && !kv.rtgs1 && !kv.rtgs2) return null;

                  const purityLabel = formatPurityLabel(rate.purity);

                  // A row is its purity's share of the very figures on the
                  // MCX card above — Gold Rate Settings' finals — rounded as
                  // the server rounds its rows. MCX 24K counts as 100%, at
                  // the shop's asking. The server's row stands in only until
                  // the figures are in.
                  const rowRetail =
                    figures && figures.retailFinal !== null
                      ? karatFigure(figures.retailFinal, rate.purity)
                      : figures
                        ? null
                        : (rate.cashRate ?? rate.finalRate);
                  const rtgs1 = rtgs1Figure(kv.legacyRtgs);
                  const rowRtgs =
                    figures && rtgs1 !== null
                      ? karatFigure(rtgs1, rate.purity)
                      : figures
                        ? null
                        : (rate.rtgsRate ?? rate.finalRate);

                  const rowMcx =
                    figures && figures.mcxFinal !== null ? karatFigure(figures.mcxFinal, rate.purity) : null;
                  const rowRtgs2 =
                    figures && figures.rtgsRate2 !== null ? karatFigure(figures.rtgsRate2, rate.purity) : null;

                  return (
                    <View key={rate.carat} style={styles.rateCard}>
                      <View style={styles.rateCardHeader}>
                        <Text style={styles.cardKaratLabel}>
                          Gold ({formatKaratLabel(rate.carat)}) {purityLabel}
                        </Text>
                      </View>

                      <View style={styles.rateCardBody}>
                        {kv.mcx ? (
                          <RateBadge
                            value={rowMcx == null ? '—' : rowMcx.toLocaleString('en-IN')}
                            label="MCX Rate"
                          />
                        ) : null}
                        {showCash ? (
                          <RateBadge
                            value={rowRetail == null ? '—' : rowRetail.toLocaleString('en-IN')}
                            label="Retail Rate"
                          />
                        ) : null}
                        {showRtgs ? (
                          <RateBadge
                            value={rowRtgs == null ? '—' : rowRtgs.toLocaleString('en-IN')}
                            label={kv.legacyRtgs ? 'RTGS Rate' : 'RTGS Rate 1'}
                          />
                        ) : null}
                        {kv.rtgs2 ? (
                          <RateBadge
                            value={rowRtgs2 == null ? '—' : rowRtgs2.toLocaleString('en-IN')}
                            label="RTGS Rate 2"
                          />
                        ) : null}
                      </View>
                    </View>
                  );
                })
              ) : (
                <View style={styles.emptyWrap}>
                  <Text style={styles.emptyText}>No gold rates available</Text>
                  {/* Release builds strip console output, so the state behind an
                      empty dashboard is otherwise invisible. Shown only here. */}
                  <Text style={styles.emptyDiag}>
                    {`mcx ${mcxLiveRate == null ? 'null' : mcxLiveRate} · rows ${goldRates.length} · tax ${goldTaxSettings ? 'y' : 'n'} · 24k ${show24kMcx ? 'M' : '-'} · ${authUserRole}${settingsUserRole === 'employee' && employee ? '/emp' : ''}`}
                  </Text>
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>

      <BottomNav />
    </SafeAreaView>
  );
}

function formatPurityLabel(purity: number): string {
  if (!Number.isFinite(purity)) return '';
  return `${purity.toFixed(1)}%`;
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: Spacing.screenBottom,
  },
  cardsWrap: {
    paddingHorizontal: Spacing.screenHorizontal,
    // Header paddingBottom (4) + 14 = mockup .dash-header margin-bottom 18.
    marginTop: 14,
    gap: Spacing.md,
  },
  loadingWrap: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: Spacing.md,
  },
  loadingText: {
    fontSize: 14,
    color: Colors.textMuted,
  },
  emptyWrap: {
    alignItems: 'center',
    marginTop: 32,
  },
  emptyText: {
    fontSize: 16,
    color: Colors.textMuted,
  },
  emptyDiag: {
    marginTop: 6,
    fontSize: 11,
    color: Colors.textMuted,
    opacity: 0.7,
    textAlign: 'center',
  },
  topRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 2,
  },
  topRowSpacer: {
    flex: 1,
  },
  timeTile: {
    minWidth: 84,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    shadowColor: '#786441',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 4,
  },
  timeDay: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.textPrimary,
    opacity: 0.7,
    letterSpacing: 0.4,
  },
  timeDate: {
    fontSize: 12.8,
    fontWeight: '700',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  timeClock: {
    fontSize: 10.4,
    fontWeight: '600',
    color: Colors.textPrimary,
    opacity: 0.75,
  },
  // The shop's latest layout — the MCX title over its karat, a hairline, the
  // two rates on cream tiles — in the page's own khaki, and kept compact so
  // the card stands no taller than the one it replaced.
  mcxTopCard: {
    backgroundColor: '#C2B28C',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
    shadowColor: '#786441',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 4,
  },
  mcxTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  mcxTopTitleWrap: { gap: 0 },
  mcxTopLabel: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: '600',
    color: Colors.textPrimary,
    opacity: 0.7,
  },
  mcxTopSub: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '500',
    color: Colors.textPrimary,
    opacity: 0.6,
  },
  mcxTopValue: {
    fontSize: 21,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  mcxDivider: {
    height: 1,
    backgroundColor: 'rgba(21,18,13,0.12)',
  },
  mcxBhawRow: {
    flexDirection: 'row',
    gap: 10,
  },
  mcxSourceLine: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textPrimary,
    opacity: 0.55,
    textAlign: 'center',
  },
  bhawTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
    backgroundColor: '#FCF8EF',
  },
  bhawTileRate: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: Colors.textPrimary },
  bhawTileLabel: { fontSize: 12, color: Colors.textPrimary, opacity: 0.7 },
  rateCard: {
    backgroundColor: Colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rateCardHeader: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingBottom: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  cardKaratLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
    // Centred over the rate badges it heads, on every karat card.
    textAlign: 'center',
  },
  rateCardBody: {
    flexDirection: 'row',
    gap: 10,
  },
  rateBadge: {
    flex: 1,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateBadgeLight: {
    backgroundColor: '#FCF8EF',
    borderRadius: 12,
    borderColor: 'rgba(0,0,0,0.06)',
    paddingVertical: 17,
    gap: 2,
  },
  rateBadgeValueLight: { fontSize: 21, fontWeight: '800' },
  rateBadgeLabelLight: { fontSize: 12.5 },
  rateBadgeValue: {
    fontSize: 13.8,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  rateBadgeLabel: {
    fontSize: 10.6,
    color: Colors.textPrimary,
    opacity: 0.7,
    marginTop: 1,
  },
});