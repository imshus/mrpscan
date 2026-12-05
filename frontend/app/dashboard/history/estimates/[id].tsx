import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/dashboard/BottomNav';
import { MrpBreakdownCard } from '@/components/scanner/MrpBreakdownCard';
import { BackgroundPattern } from '@/components/ui/BackgroundPattern';
import { PageHeader } from '@/components/ui/PageHeader';
import { screenStyles } from '@/constants/screenLayout';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { rupees } from '@/utils/estimateBreakdown';
import { apiFetchEstimateHistoryItem, type EstimateHistoryDetail } from '@/utils/historyApi';
import { formatHistoryWhen } from '@/utils/historyFormat';

/**
 * Estimates → one estimate: the MRP Breakdown exactly as it was sent out —
 * the piece, its charges, Sub Total, Tax, Discount and Grand Total — or, for
 * a cart, each piece with its MRP and the Grand Total.
 */
export default function EstimateHistoryDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const [item, setItem] = useState<EstimateHistoryDetail | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    if (!id) {
      setState('missing');
      return undefined;
    }
    const controller = new AbortController();
    apiFetchEstimateHistoryItem(id, controller.signal)
      .then((found) => {
        setItem(found);
        setState(found ? 'ready' : 'missing');
      })
      .catch(() => {
        if (!controller.signal.aborted) setState('missing');
      });
    return () => controller.abort();
  }, [id]);

  const b = item?.breakdown;
  const isCart = Boolean(item?.pieces && item.pieces.length > 0);

  return (
    <SafeAreaView style={screenStyles.safeArea} edges={['top']}>
      <BackgroundPattern />
      <PageHeader title="Estimate" subtitle={item ? formatHistoryWhen(item.createdAt) : undefined} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {state === 'loading' ? (
          <ActivityIndicator color={Colors.primary} style={styles.loader} />
        ) : state === 'missing' || !item ? (
          <Text style={screenStyles.emptyText}>This estimate could not be found.</Text>
        ) : isCart ? (
          <View style={styles.card}>
            {item.pieces?.map((piece, index) => (
              <View key={`${piece.tagCode}-${index}`} style={[styles.pieceRow, index > 0 && styles.ruled]}>
                <View style={styles.pieceText}>
                  <Text style={styles.pieceName}>{piece.itemName || `Item ${index + 1}`}</Text>
                  {piece.tagCode ? <Text style={styles.pieceCode}>{piece.tagCode}</Text> : null}
                </View>
                <Text style={styles.pieceMrp}>{rupees(piece.mrp)}</Text>
              </View>
            ))}
            <View style={[styles.pieceRow, styles.ruled]}>
              <Text style={styles.totalLabel}>Grand Total</Text>
              <Text style={styles.totalValue}>{rupees(item.total)}</Text>
            </View>
          </View>
        ) : (
          <MrpBreakdownCard
            itemName={item.itemName || undefined}
            itemCode={item.tagCode || undefined}
            goldAmount={rupees(b?.gold ?? 0)}
            diamondAmount={b && b.diamond > 0 ? rupees(b.diamond) : undefined}
            colorstoneAmount={b && b.colorstone > 0 ? rupees(b.colorstone) : undefined}
            labourAmount={rupees(b?.labour ?? 0)}
            wastageAmount={b && b.wastage > 0 ? rupees(b.wastage) : undefined}
            otherChargesTotal={b && b.otherCharges > 0 ? rupees(b.otherCharges) : undefined}
            subTotal={b ? rupees(b.subTotal) : undefined}
            taxAmount={b ? rupees(b.tax) : undefined}
            discountAmount={b && b.discount > 0 ? `− ${rupees(b.discount)}` : undefined}
            finalLabel="Grand Total"
            ultimateMrp={rupees(item.total)}
          />
        )}
      </ScrollView>
      <BottomNav />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.screenHorizontal, paddingBottom: 120 },
  loader: { marginTop: Spacing.xl },
  card: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.input,
    backgroundColor: Colors.white,
    overflow: 'hidden',
  },
  pieceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 12,
  },
  ruled: { borderTopWidth: 1, borderTopColor: Colors.border },
  pieceText: { flex: 1, paddingRight: Spacing.sm },
  pieceName: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary },
  pieceCode: { marginTop: 2, fontSize: 12, color: Colors.textSecondary },
  pieceMrp: { fontSize: 15, fontWeight: '700', color: Colors.textPrimary },
  totalLabel: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary },
  totalValue: { fontSize: 20, fontWeight: '800', color: Colors.primary },
});
