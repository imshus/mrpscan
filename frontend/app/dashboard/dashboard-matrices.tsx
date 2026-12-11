import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Check, ChevronLeft } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/dashboard/BottomNav';
import { AddBullionRow } from '@/components/settings/AddBullionRow';
import { BullionHouseCard } from '@/components/settings/BullionHouseCard';
import { MessagePopup } from '@/components/settings/MessagePopup';
import { MasterNavList } from '@/components/dashboard/masters/MasterNavList';
import type { MasterNavItem } from '@/constants/settingsMasters';
import {
  DEFAULT_MATRIX_VALUES,
  GOLD_MATRIX_SECTIONS,
  OPENING_MATRIX_KEYS,
  RATE_VIEW_COLUMNS,
  RATE_VIEW_KARATS,
  rateViewFor,
  rateViewKey,
  type MatrixKey,
  type RateViewColumn,
  type RateViewKarat,
} from '@/constants/dashboardMatrices';
import { Colors, Spacing } from '@/constants/theme';
import { useRequireSettingsAccess } from '@/hooks/useSettingsAccess';
import { useBhawStore } from '@/store/bhawStore';
import { goldRatesApi } from '@/store/goldRatesApi';
import { useMatricesStore } from '@/store/matricesStore';
import { store } from '@/store/store';
import {
  fetchBullionSources,
  updateBullionSources,
  type BullionSources,
} from '@/utils/bullionApi';
import {
  bullionSaveBody,
  choiceOnFailed,
  choiceOnLoaded,
  choiceOnSaved,
  choiceOnTap,
  initialBullionChoice,
  initialBullionSaveQueue,
  queueOnSettled,
  queueOnTap,
  type BullionChoice,
  type BullionSaveJob,
} from '@/utils/bullionChoice';
import { isHouseOnList } from '@/utils/bullionNames';
import { updateDashboardMatrices } from '@/utils/matricesApi';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';

type DashboardMatrixValues = Record<MatrixKey, boolean>;

interface RateOption {
  key: MatrixKey;
  /** The whole name, in the menu and in the closed box: "24K MCX". */
  label: string;
}

/**
 * Every rate the Home dashboard can show, in the order it appears there:
 * 24K MCX / RTGS / Cash first, then 22K and the lighter karats.
 */
const RATE_OPTIONS: RateOption[] = GOLD_MATRIX_SECTIONS.flatMap((section) =>
  section.rows.map((row) => ({
    key: row.key,
    label: `${section.sectionLabel.replace(' GOLD', '')} ${row.label.trim().replace(' Rate', '')}`,
  })),
);

function normalizeMatrixValues(values: Record<string, boolean> | null | undefined): DashboardMatrixValues {
  // The app's defaults (constants/dashboardMatrices): this screen kept its own
  // copy, whose bhaw_source_jmd was still false — Mega Bullion — after the
  // shop asked for JMD Patil by default.
  const merged: DashboardMatrixValues = {
    ...DEFAULT_MATRIX_VALUES,
    ...(values ?? {}),
  };
  // Nothing selected at all is a blank dashboard, which nobody chooses: the
  // 24K rates come back. Unticking one of them while others stay on is kept.
  const anyRateOn = RATE_OPTIONS.some((option) => merged[option.key]);
  if (!anyRateOn) {
    for (const key of OPENING_MATRIX_KEYS) merged[key] = true;
  }
  return merged;
}

/**
 * Dashboard Settings is a hub of two pages, at the shop's asking: one to
 * choose the bullion house, one to choose which gold rates Home shows. Both
 * are this screen with a `section`; with none it lists the two.
 */
const DASHBOARD_SETTINGS_PAGES: MasterNavItem[] = [
  {
    id: 'bullion',
    title: 'Choose a Bullion',
    subtitle: '',
    route: '/dashboard/dashboard-matrices?section=bullion',
  },
  {
    id: 'rate-view',
    title: 'Choose Gold Rate View',
    subtitle: '',
    route: '/dashboard/dashboard-matrices?section=rate-view',
  },
];

export default function DashboardMatricesScreen() {
  const allowed = useRequireSettingsAccess('matrices');
  const router = useRouter();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const view: 'hub' | 'bullion' | 'rate-view' =
    section === 'bullion' ? 'bullion' : section === 'rate-view' ? 'rate-view' : 'hub';
  const screenTitle =
    view === 'bullion' ? 'Choose a Bullion' : view === 'rate-view' ? 'Choose Gold Rate View' : 'Dashboard Settings';
  const storedValues = useMatricesStore((s) => s.values);
  const [draft, setDraft] = useState<DashboardMatrixValues>(() => normalizeMatrixValues(storedValues));
  // One menu at a time, so a long karat list never hides the field above it.
  const [openMenu, setOpenMenu] = useState<'bullion' | 'karat' | null>(null);
  // The houses to choose from: every house on the live feed (the server's
  // list, by key and feed name), plus the names the shop has asked for.
  const [bullion, setBullion] = useState<BullionSources | null>(null);
  // The live boards behind the cards. The stream connection is shared with
  // Home, so opening this screen opens no second connection; it is held
  // only while this screen is in focus.
  const vendors = useBhawStore((state) => state.vendors);
  const bhawProvider = useBhawStore((state) => state.provider);
  const startBhawPolling = useBhawStore((state) => state.startPolling);
  useFocusEffect(useCallback(() => startBhawPolling(), [startBhawPolling]));
  useEffect(() => {
    void useBhawStore.getState().hydrateProvider();
  }, []);
  // What the tick sits on: the locally followed house first (it answers
  // instantly and survives cold starts), the server's record behind it.
  const selectedSource = bhawProvider || bullion?.selected || '';
  // What the popup is saying. It stays until its cross (or a tap) closes it.
  const [popup, setPopup] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  // Where the tick stands with the server: the last house it confirmed and
  // the tap whose answer still counts (utils/bullionChoice). An earlier
  // tap's late answer, or the GET's, must not undo a later tap.
  const bullionChoice = useRef<BullionChoice>(initialBullionChoice());
  // One save out at a time, in tap order (utils/bullionChoice queueOnTap).
  const bullionSaves = useRef(initialBullionSaveQueue());

  // Saves of this screen still on their way to the server. While any is,
  // the store does not feed the draft: an earlier tap's answer landing
  // after a later tap used to reset the list for a moment, and that tick
  // blinked off and on.
  const savesInFlight = useRef(0);

  // The store's values feed the draft, but only when they differ: a save
  // writes the toggled key back to the store, and re-setting an equal draft
  // for that re-rendered every row a beat after the tap.
  useEffect(() => {
    if (savesInFlight.current > 0) return;
    const next = normalizeMatrixValues(storedValues);
    setDraft((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, [storedValues]);

  useEffect(() => {
    let cancelled = false;
    void fetchBullionSources().then((loaded) => {
      if (cancelled || !loaded) return;
      // The server's record is the house scans are priced on, so the tick
      // (and every rate on the phone) follows it, not a stamp this phone
      // made before the server had answered — unless a house was tapped
      // while this was on its way: the tap is newer, and its own save
      // settles the tick.
      const { choice, follow } = choiceOnLoaded(bullionChoice.current, loaded.selected);
      bullionChoice.current = choice;
      if (follow) {
        setBullion(loaded);
        useBhawStore.getState().setProvider(follow);
      } else {
        setBullion({ ...loaded, selected: useBhawStore.getState().provider || loaded.selected });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The draft as of the latest tap, for the save that follows it: two quick
  // taps used to send the second with the first not yet in it, and the
  // server's answer to that undid the first tick.
  const draftRef = useRef(draft);
  draftRef.current = draft;

  /**
   * One cell of the Choose Gold Rate View grid. The first save writes every
   * cell out as shown (an old record's 24K Retail and RTGS tiles included)
   * with rate_view_v2, so from then on Home shows exactly the ticked cells.
   */
  const toggleCell = (karat: RateViewKarat, column: RateViewColumn) => {
    const previous = draftRef.current;
    const explicit = { ...previous } as DashboardMatrixValues;
    for (const k of RATE_VIEW_KARATS) {
      const view = rateViewFor(previous, k);
      for (const c of RATE_VIEW_COLUMNS) explicit[rateViewKey(k, c.key)] = view[c.key];
    }
    const key = rateViewKey(karat, column);
    const nextValue = !explicit[key];
    if (!nextValue) {
      const othersOn = RATE_VIEW_KARATS.some((k) =>
        RATE_VIEW_COLUMNS.some((c) => rateViewKey(k, c.key) !== key && explicit[rateViewKey(k, c.key)]),
      );
      // Home always shows at least one rate; the last tick stays.
      if (!othersOn) return;
    }
    explicit[key] = nextValue;
    explicit.rate_view_v2 = true;
    setDraft(explicit);
    draftRef.current = explicit;
    savesInFlight.current += 1;
    void updateDashboardMatrices(explicit as Record<string, boolean>)
      .then(() => {
        useMatricesStore.setState((state) => ({ values: { ...state.values, ...explicit } }));
      })
      .catch((error) => {
        setDraft(previous);
        setPopup({ text: 'That change could not be saved. Please try again.', tone: 'error' });
        console.error('Failed to update the gold rate view', error);
      })
      .finally(() => {
        savesInFlight.current -= 1;
      });
  };

  if (!allowed) return null;

  /** The phone follows `key`: the tick, every rate on the phone, and the older toggle kept in step. */
  const followHouse = (key: string) => {
    useBhawStore.getState().setProvider(key);
    if (!key) return;
    useMatricesStore.setState((state) => ({
      values: { ...state.values, bhaw_source_jmd: key === 'jmd_patil' },
    }));
  };

  const selectBullion = (key: string) => {
    setOpenMenu(null);
    if (selectedSource === key) return;

    // The phone follows the house at once — the tick and every rate on the
    // phone are driven from here — and the server records it behind. If the
    // server refuses, or cannot be reached, the phone goes back to the last
    // house the server confirmed (not the one before this tap, which may
    // itself have been an unsaved tap), and says so.
    const tapped = choiceOnTap(bullionChoice.current, useBhawStore.getState().provider);
    bullionChoice.current = tapped.choice;
    const { attempt } = tapped;
    followHouse(key);
    setBullion((current) => (current ? { ...current, selected: key } : current));

    const queued = queueOnTap(bullionSaves.current, { key, attempt });
    bullionSaves.current = queued.queue;
    if (queued.send) sendBullionSave(queued.send);
  };

  /** One tap's save; when it answers, the tap held behind it (if any) goes. */
  const sendBullionSave = ({ key, attempt }: BullionSaveJob) => {
    // Before the list has loaded the shop's requested names are unknown: they
    // are left out, and the server keeps them.
    void updateBullionSources(bullionSaveBody(key, bullion?.requestedNames))
      .then((saved) => {
        const { choice, follow } = choiceOnSaved(bullionChoice.current, attempt, saved.selected);
        bullionChoice.current = choice;
        // Home and Gold Rate Settings read the server's rates for the house
        // it now prices on.
        store.dispatch(goldRatesApi.util.invalidateTags(['GoldRates']));
        // A later tap still on its way settles the tick itself.
        if (!follow) return;
        setBullion(saved);
        followHouse(follow);
      })
      .catch(() => {
        const { choice, revertTo } = choiceOnFailed(bullionChoice.current, attempt);
        bullionChoice.current = choice;
        // A later tap has already moved on; its own answer settles things.
        if (revertTo === null) return;
        followHouse(revertTo);
        setBullion((current) => (current ? { ...current, selected: revertTo } : current));
        setPopup({ text: 'That change could not be saved. Please try again.', tone: 'error' });
      })
      .finally(() => {
        const next = queueOnSettled(bullionSaves.current);
        bullionSaves.current = next.queue;
        if (next.send) sendBullionSave(next.send);
      });
  };

  /**
   * Records a house the shop wants. It is not added to the list and the
   * followed house does not change: a house with no rates cannot price gold.
   * Returns an error to show, or null.
   */
  const addBullion = async (name: string): Promise<string | null> => {
    if (!bullion) return 'The bullion houses are still loading.';
    // Every house on the feed is on the list already, whatever the case or
    // spacing it is typed in ("smd bullion" is SMD Bullion): it is picked
    // above, not asked for. The server reads names the same way.
    const cards = vendors.map((vendor) => ({ key: String(vendor.source), label: vendor.name }));
    if (isHouseOnList(name, [...bullion.houses, ...cards], bullion.requestedNames)) {
      return 'That bullion house is already on your list.';
    }

    try {
      // No house sent: the server keeps the one followed. Sending the house
      // shown recorded it as chosen — a shop that had never chosen was
      // saved on whatever house it happened to be shown.
      const saved = await updateBullionSources({
        requestedNames: [...bullion.requestedNames, name],
      });
      setBullion(saved);
      setOpenMenu(null);
      const following =
        saved.houses.find((house) => house.key === saved.selected)?.label ?? 'your current house';
      setPopup({
        text: `${name} has been saved. We'll let you know as soon as its live rates are available in the app.

Home keeps following ${following} until then.`,
        tone: 'success',
      });
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : 'The bullion house could not be saved.';
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* The header stays put; only the settings scroll beneath it. */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.backBtn}>
          <ChevronLeft size={20} color={Colors.textPrimary} strokeWidth={2.2} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle}>{screenTitle}</Text>
          <Text style={styles.breadcrumb}>
            {view === 'hub' ? 'Settings → Dashboard Settings' : `Settings → Dashboard Settings → ${screenTitle}`}
          </Text>
        </View>
      </View>
      {/* The keyboard-aware list alone lifts the name being typed above the
          keyboard. It used to sit inside a KeyboardAvoidingView as well,
          which shrank the list for the keyboard a second time: scrolled to
          its end, the list then showed the Add Bullion field up under the
          header with an empty page below it. */}
      <KeyboardAwareScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {view === 'hub' ? <MasterNavList items={DASHBOARD_SETTINGS_PAGES} /> : null}

        {/* Each house as its own board, so the choice is made on the rates
            themselves rather than on a name in a list. */}
        {view !== 'bullion' ? null : vendors.length > 0 ? (
          <>
            {vendors.map((vendor) => (
              <BullionHouseCard
                key={String(vendor.source)}
                name={vendor.name}
                vendor={vendor}
                selected={selectedSource === vendor.source}
                onSelect={() => selectBullion(String(vendor.source))}
              />
            ))}
            <AddBullionRow
              onAdd={addBullion}
              // No scroll of its own here: the keyboard-aware list lifts the
              // name field above the keyboard. Scrolling to the end as well
              // landed on the keyboard's empty bottom room and blanked the page.
            />
          </>
        ) : (
          <Text style={styles.loadingText}>Loading the bullion houses…</Text>
        )}

        {view === 'rate-view' ? (
          <>
            <Text style={styles.hint}>
              Choose which gold rates appear on your Home dashboard.
            </Text>
            <View style={styles.grid}>
              <View style={[styles.gridRow, styles.gridHeadRow]}>
                <View style={styles.gridKaratCell} />
                {RATE_VIEW_COLUMNS.map((column) => (
                  <View key={column.key} style={styles.gridCell}>
                    <Text style={styles.gridHeadText}>{column.label}</Text>
                  </View>
                ))}
              </View>
              {RATE_VIEW_KARATS.map((karat, rowIndex) => {
                const view = rateViewFor(draft, karat);
                return (
                  <View
                    key={karat}
                    style={[styles.gridRow, rowIndex === RATE_VIEW_KARATS.length - 1 && styles.gridRowLast]}
                  >
                    <View style={styles.gridKaratCell}>
                      <Text style={styles.gridKaratText}>{karat.toUpperCase()}</Text>
                    </View>
                    {RATE_VIEW_COLUMNS.map((column) => {
                      const checked = view[column.key];
                      return (
                        <Pressable
                          key={column.key}
                          onPress={() => toggleCell(karat, column.key)}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked }}
                          accessibilityLabel={`${karat.toUpperCase()} ${column.label}`}
                          style={[styles.gridCell, checked && styles.gridCellOn]}
                        >
                          <View style={[styles.checkbox, checked && styles.checkboxOn]}>
                            {checked ? <Check size={14} color={Colors.white} strokeWidth={3} /> : null}
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                );
              })}
            </View>
          </>
        ) : null}
      </KeyboardAwareScrollView>

      <BottomNav />

      {/* Says what happened and closes itself — there is nothing to acknowledge. */}
      <MessagePopup
        message={popup?.text ?? null}
        tone={popup?.tone}
        onDismiss={() => setPopup(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.screenHorizontal,
    paddingBottom: 120,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    // Outside the scroll view now, so it carries the screen padding itself.
    paddingHorizontal: Spacing.screenHorizontal,
    paddingTop: 8,
    paddingBottom: 16,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  headerText: { flex: 1 },
  breadcrumb: { fontSize: 11, fontWeight: '600', color: Colors.textMuted, marginTop: 2 },
  grid: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    backgroundColor: Colors.white,
    overflow: 'hidden',
  },
  gridRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border },
  gridRowLast: { borderBottomWidth: 0 },
  gridHeadRow: { backgroundColor: Colors.backgroundAlt },
  gridKaratCell: {
    width: 52,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: Colors.border,
  },
  gridKaratText: { fontSize: 13, fontWeight: '800', color: Colors.textPrimary },
  gridCell: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: Colors.border,
  },
  gridCellOn: { backgroundColor: '#FCE9E7' },
  gridHeadText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4, color: Colors.textMuted },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: Colors.textPrimary,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: Colors.brand, borderColor: '#7A1510' },
  optionsCard: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    backgroundColor: Colors.white,
    overflow: 'hidden',
  },
  hint: {
    fontSize: 12,
    color: Colors.textMuted,
    lineHeight: 17,
    marginBottom: 16,
  },
  loadingText: {
    fontSize: 13,
    color: Colors.textMuted,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
});
