import { StyleSheet, View } from 'react-native';

import { FinRow, MetalTile } from '@/components/scanner/ReviewCardKit';
import { Colors } from '@/constants/theme';

interface MrpBreakdownCardProps {
  /** The heading; 'MRP Breakdown' unless a cart's card names itself ('Item 2'). */
  title?: string;
  /** Above the figures, over a rule: which tag these are. A cart's cards name theirs. */
  itemName?: string;
  itemCode?: string;
  goldAmount: string;
  diamondAmount?: string;
  colorstoneAmount?: string;
  labourAmount: string;
  /** Present when the piece carries wastage; it is part of the Final MRP. */
  wastageAmount?: string;
  otherChargesTotal?: string;
  /**
   * The charges above added up, before tax and discount. The Estimated
   * Invoice shows it so the sheet reads the way the GST invoice does —
   * Sub Total, Tax, Grand Total (owner, 5 Dec 2026). The scan review card
   * passes nothing and keeps its short list.
   */
  subTotal?: string;
  /** The tax the shop ticked on the review, added into the total below. */
  taxAmount?: string;
  /** What the shop took off, already out of the Final MRP below it. */
  discountAmount?: string;
  /** 'Final MRP' on its own; 'Item MRP' on one piece of a cart. */
  finalLabel?: string;
  ultimateMrp: string;
}

export function MrpBreakdownCard({
  title = 'MRP Breakdown',
  itemName,
  itemCode,
  goldAmount,
  diamondAmount,
  colorstoneAmount,
  labourAmount,
  wastageAmount,
  otherChargesTotal,
  subTotal,
  taxAmount,
  discountAmount,
  finalLabel = 'Final MRP',
  ultimateMrp,
}: MrpBreakdownCardProps) {
  return (
    <MetalTile title={title} tone="plain">
      {itemName || itemCode ? (
        // .mb-item: the tag's name and code, ruled off from its figures.
        // Known by one and not the other, the other reads "—" rather than
        // the block vanishing.
        <View style={styles.identity}>
          <FinRow label="Item Name" value={itemName || '—'} />
          <FinRow label="Item Code" value={itemCode || '—'} />
        </View>
      ) : null}
      <FinRow label="Gold Amount" value={goldAmount} />
      {diamondAmount ? <FinRow label="Diamond Amount" value={diamondAmount} /> : null}
      {colorstoneAmount ? <FinRow label="Colorstone Amount" value={colorstoneAmount} /> : null}
      <FinRow label="Labour Amount" value={labourAmount} />
      {wastageAmount ? <FinRow label="Wastage Amount" value={wastageAmount} /> : null}
      {otherChargesTotal ? <FinRow label="Other Charges Total" value={otherChargesTotal} /> : null}
      {subTotal ? <FinRow label="Sub Total" value={subTotal} /> : null}
      {taxAmount ? <FinRow label="Tax" value={taxAmount} /> : null}
      {discountAmount ? <FinRow label="Discount" value={discountAmount} /> : null}
      <FinRow label={finalLabel} value={ultimateMrp} amount />
    </MetalTile>
  );
}

const styles = StyleSheet.create({
  identity: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingBottom: 8,
    marginBottom: 8,
  },
});
