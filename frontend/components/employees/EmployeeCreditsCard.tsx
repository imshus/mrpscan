import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import { Colors } from '@/constants/theme';
import type { EmployeeCredits } from '@/utils/employeeApi';

interface EmployeeCreditsCardProps {
  /** Undefined while it loads, null when it could not be read. */
  credits: EmployeeCredits | null | undefined;
  onPress: () => void;
}

/** "Today", "Yesterday", "12 Nov" — when the employee last scanned. */
export function lastUsedLabel(iso: string | null): string {
  if (!iso) return '—';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '—';
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const now = new Date();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** "₹66.40": paise shown, because a scan costs well under a rupee. */
export function rupeesExact(amount: number): string {
  return `₹${(Number(amount) || 0).toFixed(2)}`;
}

/**
 * Credits Used on the employee's record: the scans they have run, this
 * month's, and when they last scanned, over a row that opens the log.
 *
 * Scans are counted and rupees are what those scans took off the wallet —
 * a scan is not a flat credit any more, it is charged what it cost
 * (owner, 3 Dec 2026).
 */
export function EmployeeCreditsCard({ credits, onPress }: EmployeeCreditsCardProps) {
  const loading = credits === undefined;
  const stats: { value: string; label: string }[] = [
    { value: loading ? '…' : String(credits?.totalScans ?? 0), label: 'Scans total' },
    { value: loading ? '…' : String(credits?.monthScans ?? 0), label: 'This month' },
    { value: loading ? '…' : lastUsedLabel(credits?.lastUsedAt ?? null), label: 'Last used' },
  ];

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Credits used"
      style={styles.card}
    >
      <Text style={styles.head}>CREDITS USED</Text>

      <View style={styles.stats}>
        {stats.map((stat) => (
          <View key={stat.label} style={styles.stat}>
            <Text style={styles.statValue} numberOfLines={1}>
              {stat.value}
            </Text>
            <Text style={styles.statLabel}>{stat.label}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.spend}>
        {loading ? (
          <ActivityIndicator size="small" color={Colors.primary} />
        ) : credits === null ? (
          'Usage could not be loaded.'
        ) : (
          `${rupeesExact(credits.totalCharge)} off the wallet · ${rupeesExact(credits.monthCharge)} this month`
        )}
      </Text>

      <View style={styles.foot}>
        <Text style={styles.footText}>See how credits were used</Text>
        <ChevronRight size={16} color={Colors.primary} strokeWidth={2.2} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 16,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    overflow: 'hidden',
  },
  head: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.textMuted,
    backgroundColor: Colors.backgroundAlt,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  stats: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 14 },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 20, fontWeight: '800', color: Colors.textPrimary },
  statLabel: { fontSize: 11.5, color: Colors.textSecondary },
  spend: {
    fontSize: 12,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingVertical: 11,
  },
  footText: { fontSize: 13, fontWeight: '700', color: Colors.primary },
});
