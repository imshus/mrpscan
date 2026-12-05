import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { ChevronRight, X } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/dashboard/BottomNav';
import { BackgroundPattern } from '@/components/ui/BackgroundPattern';
import { PageHeader } from '@/components/ui/PageHeader';
import { screenStyles } from '@/constants/screenLayout';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useSettingsAccess } from '@/hooks/useSettingsAccess';
import type { EmployeePermissionKey } from '@/types/employee';
import {
  apiFetchCheckoutHistoryPage,
  apiFetchEstimateHistoryPage,
  apiFetchScanHistoryPage,
  apiFetchWishlistHistoryPage,
  type HistoryPageFetcher,
} from '@/utils/historyApi';
import { buildHistorySearchRows, filterHistorySearch, type HistorySearchRow } from '@/utils/historySearch';

type SectionId = 'scans' | 'wishlist' | 'estimates' | 'checkouts';

/** Each row, and the permission an employee needs for it. */
const SECTIONS: { id: SectionId; title: string; route: string; permission: EmployeePermissionKey }[] = [
  { id: 'scans', title: 'Tag scan history', route: '/dashboard/history/scans', permission: 'history_tag' },
  { id: 'wishlist', title: 'Wishlist history', route: '/dashboard/history/wishlist', permission: 'history_wishlist' },
  { id: 'estimates', title: 'Estimates', route: '/dashboard/history/estimates', permission: 'history_estimate' },
  { id: 'checkouts', title: 'Cart History', route: '/dashboard/history/checkouts', permission: 'history_cart' },
];

const FETCHERS: Record<SectionId, HistoryPageFetcher<unknown>> = {
  scans: apiFetchScanHistoryPage,
  wishlist: apiFetchWishlistHistoryPage,
  estimates: apiFetchEstimateHistoryPage,
  checkouts: apiFetchCheckoutHistoryPage,
};

/** Pages of each list the search reads (30 entries a page): the last 90 of each list. */
const SEARCH_PAGES = 3;

async function readList(fetchPage: HistoryPageFetcher<unknown>, signal: AbortSignal): Promise<unknown[]> {
  const items: unknown[] = [];
  let before: string | null = null;
  for (let page = 0; page < SEARCH_PAGES; page += 1) {
    const result = await fetchPage(before, signal);
    items.push(...result.items);
    if (!result.nextCursor) break;
    before = result.nextCursor;
  }
  return items;
}

/**
 * History, from Settings: a search bar over numbered rows — the tags scanned
 * at the counter, what went on the wishlist, the estimates sent out, and the
 * carts billed. Each row
 * opens its list on a page of its own (app/dashboard/history/). Tapping the
 * search bar turns the page into one list of all three, newest first, each
 * row saying which list it is from; typing filters it (owner, 5 Dec 2026).
 * The owner sees the shop's; an employee their own (the server scopes all
 * three), and only the lists their owner ticked under Permissions -> History.
 */
export default function HistoryScreen() {
  const router = useRouter();
  const { isEmployee, employee } = useSettingsAccess();
  const sections = useMemo(
    () =>
      isEmployee && employee
        ? SECTIONS.filter((section) => employee.permissions[section.permission] !== false)
        : SECTIONS,
    [isEmployee, employee],
  );

  const inputRef = useRef<TextInput>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [rows, setRows] = useState<HistorySearchRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const loading = useRef<AbortController | null>(null);

  // The lists are read once, the first time the search bar is tapped.
  const loadAll = useCallback(async () => {
    if (rows || loading.current) return;
    const controller = new AbortController();
    loading.current = controller;
    setLoadFailed(false);
    try {
      const allowed = new Set(sections.map((section) => section.id));
      const read = (id: SectionId) =>
        allowed.has(id) ? readList(FETCHERS[id], controller.signal) : Promise.resolve([]);
      const [scans, wishlist, estimates, checkouts] = await Promise.all([
        read('scans'),
        read('wishlist'),
        read('estimates'),
        read('checkouts'),
      ]);
      setRows(buildHistorySearchRows({ scans, wishlist, estimates, checkouts }));
    } catch {
      if (!controller.signal.aborted) setLoadFailed(true);
    } finally {
      loading.current = null;
    }
  }, [rows, sections]);

  const startSearch = () => {
    setSearching(true);
    void loadAll();
  };

  const clearSearch = () => {
    setQuery('');
    setSearching(false);
    inputRef.current?.blur();
    Keyboard.dismiss();
  };

  const results = useMemo(() => (rows ? filterHistorySearch(rows, query) : []), [rows, query]);

  const openRow = (entry: HistorySearchRow) => {
    if (entry.kind === 'scan') {
      router.push({ pathname: '/dashboard/history/scans/[scanId]', params: { scanId: entry.id } } as unknown as Href);
    } else if (entry.kind === 'wishlist') {
      router.push({ pathname: '/dashboard/history/wishlist/[id]', params: { id: entry.id } } as unknown as Href);
    } else if (entry.kind === 'estimate') {
      router.push({ pathname: '/dashboard/history/estimates/[id]', params: { id: entry.id } } as unknown as Href);
    } else {
      router.push({ pathname: '/dashboard/cart', params: { invoiceId: entry.id } } as unknown as Href);
    }
  };

  const showResults = searching || query.length > 0;

  return (
    <SafeAreaView style={screenStyles.safeArea} edges={['top']}>
      <BackgroundPattern />
      <PageHeader title="History" />
      <View style={[screenStyles.screenBody, styles.body]}>
        {sections.length > 0 ? (
          <View style={[styles.searchBox, showResults && styles.searchBoxActive]}>
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              onFocus={startSearch}
              placeholder="Search history..."
              placeholderTextColor={Colors.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel="Search history"
            />
            {showResults ? (
              <Pressable onPress={clearSearch} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close search">
                <X size={18} color={Colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {sections.length === 0 ? (
          <Text style={screenStyles.emptyText}>No history has been shared with your account.</Text>
        ) : showResults ? (
          <ScrollView
            style={styles.results}
            contentContainerStyle={styles.resultsContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {!rows && !loadFailed ? (
              <ActivityIndicator color={Colors.primary} style={styles.loader} />
            ) : loadFailed ? (
              <Pressable onPress={() => void loadAll()} style={styles.messageRow}>
                <Text style={screenStyles.emptyText}>Could not load history. Tap to try again.</Text>
              </Pressable>
            ) : results.length === 0 ? (
              <View style={styles.messageRow}>
                <Text style={screenStyles.emptyText}>
                  {query.trim() ? `Nothing in history matches "${query.trim()}".` : 'Nothing here yet.'}
                </Text>
              </View>
            ) : (
              <View style={styles.resultCard}>
                {results.map((entry, index) => (
                  <Pressable
                    key={entry.key}
                    onPress={() => openRow(entry)}
                    style={[styles.resultRow, index > 0 && styles.resultRowRuled]}
                    accessibilityRole="button"
                  >
                    <Text style={styles.resultTitle} numberOfLines={1}>
                      {entry.title} <Text style={styles.resultLabel}>({entry.label})</Text>
                    </Text>
                    {entry.when ? <Text style={styles.resultWhen}>{entry.when}</Text> : null}
                  </Pressable>
                ))}
              </View>
            )}
          </ScrollView>
        ) : (
          <View style={styles.sectionCard}>
            {sections.map((section, index) => (
              <Pressable
                key={section.id}
                onPress={() => router.push(section.route as Href)}
                style={[styles.sectionRow, index > 0 && styles.resultRowRuled]}
                accessibilityRole="button"
              >
                <Text style={styles.sectionTitle}>
                  <Text style={styles.sectionNumber}>{index + 1}. </Text>
                  {section.title}
                </Text>
                <ChevronRight size={18} color={Colors.textMuted} />
              </Pressable>
            ))}
          </View>
        )}
      </View>
      <BottomNav />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, gap: Spacing.md },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.input,
    backgroundColor: Colors.white,
    paddingHorizontal: Spacing.lg,
  },
  searchBoxActive: { borderColor: Colors.primary },
  searchInput: { flex: 1, paddingVertical: 12, fontSize: 15, color: Colors.textPrimary },
  sectionCard: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.input,
    backgroundColor: Colors.white,
    overflow: 'hidden',
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
  },
  sectionTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: Colors.textPrimary },
  sectionNumber: { color: Colors.primary, fontWeight: '800' },
  results: { flex: 1 },
  resultsContent: { paddingBottom: 110 },
  loader: { marginTop: Spacing.xl },
  messageRow: { paddingVertical: Spacing.lg },
  resultCard: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.input,
    backgroundColor: Colors.white,
    overflow: 'hidden',
  },
  resultRow: { paddingHorizontal: Spacing.lg, paddingVertical: 12 },
  resultRowRuled: { borderTopWidth: 1, borderTopColor: Colors.border },
  resultTitle: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary },
  resultLabel: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary },
  resultWhen: { marginTop: 2, fontSize: 12, color: Colors.textSecondary },
});
