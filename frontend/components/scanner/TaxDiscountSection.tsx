import { memo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Colors, Radius } from '@/constants/theme';

interface TaxDiscountSectionProps {
  /** The rate in the small box: the GST rate, until the shop types its own. */
  taxPercent: number;
  onTaxPercentChange: (percent: number) => void;
  /** Whether that tax is being added to the MRP shown at the top. */
  taxOn: boolean;
  onTaxOnChange: (on: boolean) => void;
  /** Whole rupees: the rate worked out on the MRP. Shown, not typed. */
  taxAmount: number;
  /** Whole rupees off the MRP shown at the top. */
  discount: number;
  onDiscountChange: (amount: number) => void;
}

/** Digits only: "₹ 1,2a3" is 123, an empty box is 0. */
function digits(text: string): number {
  const only = text.replace(/[^0-9]/g, '');
  return only ? Number(only) : 0;
}

/** A rate is a rate: 0 to 100, whole numbers. */
function percent(text: string): number {
  return Math.min(100, digits(text));
}

/** "1,234" — Indian grouping, no symbol (the box carries its own ₹). */
function grouped(amount: number): string {
  return amount > 0 ? amount.toLocaleString('en-IN') : '';
}

/**
 * The Tax and Discount rows under Other Charges on the scan review, as the
 * design has them.
 *
 * The shop types the rate, not the rupees: the box holds a percentage and
 * the amount beside it is that percentage of the MRP, which appears once
 * the radio is on (owner, 3 Dec 2026). It starts at the GST rate the
 * invoice screen is set to, so the usual case needs no typing at all.
 *
 * Both rows change only the MRP shown at the top of this screen — what the
 * shop quotes over the counter. Neither reaches the invoice: the GST
 * invoice works the tax out itself, line by line, so adding it here as
 * well would charge it twice (owner, 1 Dec 2026).
 */
export const TaxDiscountSection = memo(function TaxDiscountSection({
  taxPercent,
  onTaxPercentChange,
  taxOn,
  onTaxOnChange,
  taxAmount,
  discount,
  onDiscountChange,
}: TaxDiscountSectionProps) {
  return (
    <>
      <View style={[styles.tile, taxOn && styles.tileOn]}>
        <Text style={styles.label}>Tax</Text>
        <View style={styles.pctBox}>
          <TextInput
            style={styles.pctInput}
            value={taxPercent > 0 ? String(taxPercent) : ''}
            onChangeText={(text) => onTaxPercentChange(percent(text))}
            keyboardType="number-pad"
            maxLength={3}
            placeholder="0"
            placeholderTextColor={Colors.placeholder}
            accessibilityLabel="Tax percentage"
          />
          <Text style={styles.pctSign}>%</Text>
        </View>

        <View style={styles.right}>
          {taxOn ? (
            <Text style={styles.amount} numberOfLines={1}>
              ₹ {taxAmount.toLocaleString('en-IN')}
            </Text>
          ) : null}
          <Pressable
            onPress={() => onTaxOnChange(!taxOn)}
            hitSlop={8}
            accessibilityRole="switch"
            accessibilityState={{ checked: taxOn }}
            accessibilityLabel={`Apply tax of ${taxPercent} percent`}
            style={[styles.radio, taxOn && styles.radioOn]}
          >
            {taxOn ? <View style={styles.radioDot} /> : null}
          </Pressable>
        </View>
      </View>

      <View style={styles.tile}>
        <Text style={styles.label}>Discount</Text>
        <View style={styles.box}>
          <Text style={styles.rupee}>₹</Text>
          <TextInput
            style={styles.input}
            value={grouped(discount)}
            onChangeText={(text) => onDiscountChange(digits(text))}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={Colors.placeholder}
            accessibilityLabel="Discount"
          />
        </View>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  // .charges-tile: label left, control right, the same card as Other Charges.
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.tile,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  tileOn: { borderColor: Colors.brand },
  label: { fontSize: 13, fontWeight: '700', color: Colors.textPrimary },
  right: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  // The rate sits next to the word Tax, not out by the amount.
  pctBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginRight: 'auto',
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pctInput: {
    minWidth: 20,
    padding: 0,
    fontSize: 13.5,
    fontWeight: '800',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  pctSign: { fontSize: 13, fontWeight: '700', color: Colors.textMuted },
  amount: { fontSize: 14.5, fontWeight: '800', color: Colors.textPrimary },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 96,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  rupee: { fontSize: 13, fontWeight: '700', color: Colors.textMuted },
  input: {
    flex: 1,
    padding: 0,
    fontSize: 13.5,
    fontWeight: '800',
    color: Colors.textPrimary,
    textAlign: 'right',
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: Colors.brand },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.brand },
});
