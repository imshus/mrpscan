import { memo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Colors, Radius } from '@/constants/theme';

interface TaxDiscountSectionProps {
  /** The rate the GST invoice is set to, so the row reads "Tax (3%)". */
  taxPercent: number;
  /** Whether the tax is being added to the MRP shown at the top. */
  taxOn: boolean;
  onTaxOnChange: (on: boolean) => void;
  /** Whole rupees: the rate applied to the MRP, or what the shop typed over it. */
  taxAmount: number;
  onTaxAmountChange: (amount: number) => void;
  /** Whole rupees off the MRP shown at the top. */
  discount: number;
  onDiscountChange: (amount: number) => void;
}

/** Digits only: "₹ 1,2a3" is 123, an empty box is 0. */
function digits(text: string): number {
  const only = text.replace(/[^0-9]/g, '');
  return only ? Number(only) : 0;
}

/** "1,234" — Indian grouping, no symbol (the box carries its own ₹). */
function grouped(amount: number): string {
  return amount > 0 ? amount.toLocaleString('en-IN') : '';
}

/**
 * The Tax and Discount rows under Other Charges on the scan review, as the
 * design has them.
 *
 * Both change only the MRP shown at the top of this screen — what the shop
 * quotes over the counter. Neither reaches the invoice: the GST invoice
 * works the tax out itself, line by line, so adding it here as well would
 * charge it twice (owner, 1 Dec 2026).
 *
 * The percentage is the GST rate the invoice screen is set to, and the
 * amount is that rate applied to the MRP until the shop types its own.
 */
export const TaxDiscountSection = memo(function TaxDiscountSection({
  taxPercent,
  taxOn,
  onTaxOnChange,
  taxAmount,
  onTaxAmountChange,
  discount,
  onDiscountChange,
}: TaxDiscountSectionProps) {
  return (
    <>
      <View style={[styles.tile, taxOn && styles.tileOn]}>
        <Text style={styles.label}>Tax ({taxPercent}%)</Text>
        <View style={styles.right}>
          <View style={styles.box}>
            <Text style={styles.rupee}>₹</Text>
            <TextInput
              style={styles.input}
              value={grouped(taxAmount)}
              onChangeText={(text) => onTaxAmountChange(digits(text))}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor={Colors.placeholder}
              accessibilityLabel="Tax amount"
            />
          </View>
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
  right: { flexDirection: 'row', alignItems: 'center', gap: 10 },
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
