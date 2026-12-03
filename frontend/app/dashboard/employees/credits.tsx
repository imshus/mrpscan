import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/dashboard/BottomNav';
import { EmployeeScreenHeader } from '@/components/employees/EmployeeScreenHeader';
import { lastUsedLabel, rupeesExact } from '@/components/employees/EmployeeCreditsCard';
import { Colors, Spacing } from '@/constants/theme';
import { useEmployeeStore } from '@/store/employeeStore';
import { fetchEmployeeCredits, type EmployeeCreditEntry, type EmployeeCredits } from '@/utils/employeeApi';

type State =
  | { status: 'loading' }
  | { status: 'ready'; credits: EmployeeCredits }
  | { status: 'error'; message: string };

/** "Today", "Yesterday", else "28 Nov" — the heading a day's scans sit under. */
function dayHeading(at: Date): string {
  const label = lastUsedLabel(at.toISOString());
  return label === '—' ? 'Earlier' : label;
}

/** "2:09 pm" */
function timeOfDay(at: Date): string {
  return at
    .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase();
}

interface DayGroup {
  heading: string;
  scans: number;
  charge: number;
  entries: { entry: EmployeeCreditEntry; at: Date | null }[];
}

/** The log by day, newest first, as the server already ordered it. */
function groupByDay(entries: readonly EmployeeCreditEntry[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const entry of entries) {
    const parsed = entry.at ? new Date(entry.at) : null;
    const at = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
    const heading = at ? dayHeading(at) : 'Earlier';
    const last = groups[groups.length - 1];
    const group =
      last && last.heading === heading
        ? last
        : (groups[groups.push({ heading, scans: 0, charge: 0, entries: [] }) - 1] as DayGroup);
    group.scans += 1;
    group.charge += entry.charge;
    group.entries.push({ entry, at });
  }
  return groups;
}

/**
 * Credits Used: every scan this employee ran, newest first, with what it
 * took off the wallet. One scan is one scan — what it cost depends on how
 * much the reader had to read, so the rupees are the truth of it and the
 * count is how often they scanned (owner, 3 Dec 2026).
 */
export default function EmployeeCreditsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const employee = useEmployeeStore((s) => s.employees.find((e) => e.id === id));
  const [state, setState] = useState<State>({ status: 'loading' });

  useFocusEffect(
    useCallback(() => {
      if (!id) return undefined;
      let active = true;
      setState({ status: 'loading' });
      void fetchEmployeeCredits(String(id)).then((result) => {
        if (!active) return;
        setState(
          result.success
            ? { status: 'ready', credits: result.credits }
            : { status: 'error', message: result.error },
        );
      });
      return () => {
        active = false;
      };
    }, [id]),
  );

  const credits = state.status === 'ready' ? state.credits : null;
  const groups = useMemo(() => groupByDay(credits?.entries ?? []), [credits]);
  const notListed = credits ? Math.max(0, credits.totalScans - credits.entries.length) : 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <EmployeeScreenHeader title="Credits Used" multiline={false} />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {employee ? <Text style={styles.who}>{employee.fullName}</Text> : null}

        <View style={styles.summary}>
          <View style={styles.stats}>
            {[
              { value: String(credits?.totalScans ?? 0), label: 'Scans total' },
              { value: String(credits?.monthScans ?? 0), label: 'This month' },
              { value: lastUsedLabel(credits?.lastUsedAt ?? null), label: 'Last used' },
            ].map((stat) => (
              <View key={stat.label} style={styles.stat}>
                <Text style={styles.statValue} numberOfLines={1}>
                  {state.status === 'loading' ? '…' : stat.value}
                </Text>
                <Text style={styles.statLabel}>{stat.label}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.note}>
            {credits
              ? `${rupeesExact(credits.totalCharge)} off the wallet in all · ${rupeesExact(credits.monthCharge)} this month`
              : 'A scan is charged what it cost to read.'}
          </Text>
        </View>

        {state.status === 'loading' ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={Colors.primary} />
          </View>
        ) : null}

        {state.status === 'error' ? (
          <View style={styles.center}>
            <Text style={styles.errorText}>{state.message}</Text>
          </View>
        ) : null}

        {state.status === 'ready' && groups.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>No scans yet</Text>
            <Text style={styles.emptyHint}>
              Scans this employee runs will be listed here, with what each one cost.
            </Text>
          </View>
        ) : null}

        {groups.map((group) => (
          <View key={group.heading} style={styles.group}>
            <View style={styles.groupHead}>
              <Text style={styles.groupTitle}>{group.heading}</Text>
              <Text style={styles.groupMeta}>
                {group.scans === 1 ? '1 scan' : `${group.scans} scans`} · {rupeesExact(group.charge)}
              </Text>
            </View>
            {group.entries.map(({ entry, at }) => (
              <View key={entry.scanId} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    Tag scan{entry.itemName ? ` · ${entry.itemName}` : ''}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {[entry.tagCode, at ? timeOfDay(at) : null].filter(Boolean).join(' · ') || '—'}
                  </Text>
                </View>
                <Text style={styles.rowAmount}>− {rupeesExact(entry.charge)}</Text>
              </View>
            ))}
          </View>
        ))}

        {notListed > 0 ? (
          <Text style={styles.more}>
            {notListed === 1
              ? '1 earlier scan is counted above but not listed.'
              : `${notListed} earlier scans are counted above but not listed.`}
          </Text>
        ) : null}
      </ScrollView>

      <BottomNav />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  scrollContent: { paddingHorizontal: Spacing.screenHorizontal, paddingBottom: 120 },
  who: { fontSize: 13, color: Colors.textSecondary, marginBottom: 10 },
  summary: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    paddingTop: 14,
    overflow: 'hidden',
  },
  stats: { flexDirection: 'row', paddingHorizontal: 16 },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 20, fontWeight: '800', color: Colors.textPrimary },
  statLabel: { fontSize: 11.5, color: Colors.textSecondary },
  note: {
    marginTop: 12,
    paddingVertical: 9,
    paddingHorizontal: 16,
    backgroundColor: Colors.backgroundAlt,
    fontSize: 12,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  center: { paddingVertical: 36, alignItems: 'center', gap: 6 },
  errorText: { fontSize: 13, color: Colors.dangerText, textAlign: 'center' },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: Colors.textPrimary },
  emptyHint: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 24,
  },
  group: { marginTop: 18 },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  groupTitle: { fontSize: 13, fontWeight: '800', color: Colors.textPrimary },
  groupMeta: { fontSize: 12, color: Colors.textSecondary },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 8,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: 13.5, fontWeight: '700', color: Colors.textPrimary },
  rowSub: { fontSize: 11.5, color: Colors.textSecondary },
  rowAmount: { fontSize: 13, fontWeight: '800', color: Colors.primary },
  more: { marginTop: 14, fontSize: 12, color: Colors.textSecondary, textAlign: 'center' },
});
