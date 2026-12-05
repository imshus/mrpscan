import { useMemo, useState } from 'react';
import { Alert, Linking, Platform, Share, StyleSheet, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as MailComposer from 'expo-mail-composer';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { ArrowDownToLine, MessageCircle } from 'lucide-react-native';

import { InvoiceQuickActions, type InvoiceAction } from '@/components/invoice/InvoiceQuickActions';
import { MrpBreakdownCard } from '@/components/scanner/MrpBreakdownCard';
import { PillButton } from '@/components/scanner/ReviewCardKit';
import { Colors, Radius } from '@/constants/theme';
import {
  cartEstimateHtml,
  cartEstimateText,
  estimateBreakdown,
  estimateHtml,
  estimatePieces,
  estimateText,
  rupees,
  withDiscount,
} from '@/utils/estimateBreakdown';
import { apiRecordEstimate } from '@/utils/historyApi';
import type { InvoiceLineItemRow } from '@/utils/moneyMath';

interface EstimatedInvoicePanelProps {
  /** The lines the GST invoice bills: the estimate is exactly these, grouped. */
  rows: readonly InvoiceLineItemRow[];
  /** What it is of: the piece's name and code, or the cart. */
  title: string;
  shopName?: string;
  /**
   * A cart's tags, in its order. Given them, the panel shows a card for each
   * — its name, its code, its own figures and its own Item MRP — and a Grand
   * Total under them, as the design has the cart's estimate. A single scan
   * passes nothing and keeps its one MRP Breakdown card.
   */
  pieces?: readonly { name: string; code: string }[];
  /**
   * The scanned tag, named above its figures on the one card. A cart passes
   * `pieces` instead, each card naming its own.
   */
  item?: { name: string; code: string };
  /**
   * Whole rupees the shop took off for this customer on the scan review.
   * The card shows it as its own line under the charges and the Final MRP
   * is net of it, so the estimate quotes what they actually pay (owner,
   * 3 Dec 2026). A cart passes nothing: its discount is the invoice's.
   */
  discount?: number;
  /**
   * The rupees of tax the shop ticked on the review, in the Grand Total
   * below the Sub Total — the estimate reads the way the GST invoice does,
   * and ends on the same figure (owner, 5 Dec 2026). Unticked, it is zero
   * and the bill works the tax back out of this price instead.
   */
  tax?: number;
  /** The scan the estimate is of, for History -> Estimates; none for a cart. */
  scanId?: string;
}

function safeFileName(text: string): string {
  return text.replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';
}

/**
 * The Estimated Invoice tab, as the design has it: the share row (WhatsApp,
 * Drive, Download, Gmail, Print), the MRP Breakdown, then Share on WhatsApp
 * and Download. Every one of them carries the same figures as the card: the
 * PDF is that card, and the text is its rows.
 */
export function EstimatedInvoicePanel({
  rows,
  title,
  shopName,
  pieces,
  item,
  discount = 0,
  tax = 0,
  scanId,
}: EstimatedInvoicePanelProps) {
  const breakdown = useMemo(
    () => withDiscount(estimateBreakdown(rows), discount, tax),
    [rows, discount, tax],
  );
  // A cart, piece by piece. Empty for a single scan, and for a cart whose
  // lines carry no piece of their own — which then reads as one card, the
  // sums, rather than as nothing at all.
  const cartPieces = useMemo(
    () => (pieces && pieces.length > 0 ? estimatePieces(rows, pieces) : []),
    [rows, pieces],
  );
  const isCart = cartPieces.length > 0;
  const [busy, setBusy] = useState<InvoiceAction | null>(null);
  const text = isCart
    ? cartEstimateText(cartPieces, breakdown.total, title)
    : estimateText(breakdown, title, item);
  const html = () =>
    isCart
      ? cartEstimateHtml(cartPieces, breakdown.total, { title, shopName })
      : estimateHtml(breakdown, { title, shopName, piece: item });
  const fileName = `MRP-Estimate-${safeFileName(title)}.pdf`;
  // Priced, not "priced at something": a discount down to nothing is still
  // an estimate the shop can send.
  const ready = breakdown.subTotal > 0;

  const guard = (): boolean => {
    if (ready) return true;
    Alert.alert('Estimate not ready', 'The price has not loaded yet. Please wait a moment and try again.');
    return false;
  };

  /** The breakdown as a PDF in the app's cache, under a readable name. */
  const makePdf = async (): Promise<string> => {
    const { uri } = await Print.printToFileAsync({ html: html(), width: 595, height: 842 });
    const target = `${FileSystem.cacheDirectory}${fileName}`;
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.copyAsync({ from: uri, to: target });
    return target;
  };

  // Sent out (shared, saved, emailed or printed): History -> Estimates gets
  // a line, once per estimate however many ways it goes (owner, 5 Dec 2026).
  const recordSent = () => {
    const pieceList = isCart
      ? cartPieces.map((piece) => ({ itemName: piece.name, tagCode: piece.code, mrp: piece.breakdown.total }))
      : undefined;
    const keyBase = isCart
      ? pieceList?.map((piece) => piece.tagCode || piece.itemName).join(',')
      : scanId || item?.code || title;
    void apiRecordEstimate({
      estimateKey: `${keyBase}:${breakdown.total}`.slice(0, 200),
      total: breakdown.total,
      scanId: isCart ? undefined : scanId,
      itemName: isCart ? undefined : item?.name || title,
      tagCode: isCart ? undefined : item?.code,
      breakdown,
      pieces: pieceList,
    });
  };

  const run = async (action: InvoiceAction, work: () => Promise<void>) => {
    if (!guard() || busy) return;
    setBusy(action);
    try {
      await work();
      recordSent();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (!/cancel/i.test(message)) Alert.alert('Error', message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  // Download: into a folder the shop picks (Android), or Save to Files (iPhone).
  const download = () => run('download', async () => {
    const uri = await makePdf();
    if (Platform.OS === 'ios') {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Save ${fileName}`, UTI: 'com.adobe.pdf' });
      return;
    }
    const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Not saved', 'No folder was chosen. Tap Download again to pick one.');
      return;
    }
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const target = await FileSystem.StorageAccessFramework.createFileAsync(
      permission.directoryUri, fileName, 'application/pdf',
    );
    await FileSystem.writeAsStringAsync(target, base64, { encoding: FileSystem.EncodingType.Base64 });
    Alert.alert('Downloaded', `${fileName} has been saved to the folder you chose.`);
  });

  // WhatsApp: the estimate as the same PDF everything else sends (owner,
  // 28 Nov 2026), through the share sheet, where WhatsApp is one of the
  // choices. A file cannot ride on whatsapp://send, which carries text only,
  // so the sheet is the only way to hand WhatsApp the document itself.
  // With no sheet on the phone, the breakdown still goes as text.
  const whatsapp = () => run('whatsapp', async () => {
    const uri = await makePdf();
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Send ${fileName}`,
        UTI: 'com.adobe.pdf',
      });
      return;
    }
    try {
      await Linking.openURL(`whatsapp://send?text=${encodeURIComponent(text)}`);
    } catch {
      await Share.share({ message: text });
    }
  });

  const drive = () => run('drive', async () => {
    const uri = await makePdf();
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Save ${fileName} to Google Drive`, UTI: 'com.adobe.pdf' });
  });

  const email = () => run('email', async () => {
    const uri = await makePdf();
    if (await MailComposer.isAvailableAsync()) {
      await MailComposer.composeAsync({ subject: `MRP Estimate — ${title}`, body: text, attachments: [uri] });
    } else {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Email ${fileName}`, UTI: 'com.adobe.pdf' });
    }
  });

  const print = () => run('print', async () => {
    await Print.printAsync({ html: html() });
  });

  const onAction = (action: InvoiceAction) => {
    if (action === 'whatsapp') void whatsapp();
    else if (action === 'drive') void drive();
    else if (action === 'download') void download();
    else if (action === 'email') void email();
    else void print();
  };

  return (
    <View>
      <View style={styles.actions}>
        <InvoiceQuickActions busy={busy} onPress={onAction} />
      </View>

      {isCart ? (
        <>
          {cartPieces.map((piece, index) => (
            <MrpBreakdownCard
              key={`${index}-${piece.code || piece.name}`}
              title={`Item ${index + 1}`}
              itemName={piece.name}
              itemCode={piece.code}
              goldAmount={rupees(piece.breakdown.gold)}
              diamondAmount={piece.breakdown.diamond > 0 ? rupees(piece.breakdown.diamond) : undefined}
              colorstoneAmount={piece.breakdown.colorstone > 0 ? rupees(piece.breakdown.colorstone) : undefined}
              labourAmount={rupees(piece.breakdown.labour)}
              wastageAmount={piece.breakdown.wastage > 0 ? rupees(piece.breakdown.wastage) : undefined}
              otherChargesTotal={
                piece.breakdown.otherCharges > 0 ? rupees(piece.breakdown.otherCharges) : undefined
              }
              finalLabel="Item MRP"
              ultimateMrp={rupees(piece.breakdown.total)}
            />
          ))}
          {/* .mb-grand: the cart's total on its own, under the tags. */}
          <View style={styles.grand}>
            <Text style={styles.grandLabel}>Grand Total</Text>
            <Text style={styles.grandValue}>{rupees(breakdown.total)}</Text>
          </View>
        </>
      ) : (
        <MrpBreakdownCard
          itemName={item?.name}
          itemCode={item?.code}
          goldAmount={rupees(breakdown.gold)}
          diamondAmount={breakdown.diamond > 0 ? rupees(breakdown.diamond) : undefined}
          colorstoneAmount={breakdown.colorstone > 0 ? rupees(breakdown.colorstone) : undefined}
          labourAmount={rupees(breakdown.labour)}
          wastageAmount={breakdown.wastage > 0 ? rupees(breakdown.wastage) : undefined}
          otherChargesTotal={breakdown.otherCharges > 0 ? rupees(breakdown.otherCharges) : undefined}
          subTotal={rupees(breakdown.subTotal)}
          taxAmount={rupees(breakdown.tax)}
          discountAmount={breakdown.discount > 0 ? `− ${rupees(breakdown.discount)}` : undefined}
          finalLabel="Grand Total"
          ultimateMrp={rupees(breakdown.total)}
        />
      )}

      <View style={styles.buttons}>
        <PillButton
          variant="alt"
          title="Share on WhatsApp"
          onPress={() => void whatsapp()}
          disabled={busy !== null}
          icon={<MessageCircle size={16} color={Colors.brandDeep} />}
          style={styles.button}
        />
        <PillButton
          variant="brand"
          title={busy === 'download' ? 'Downloading…' : 'Download'}
          onPress={() => void download()}
          disabled={busy !== null}
          icon={busy === 'download' ? undefined : <ArrowDownToLine size={16} color={Colors.white} />}
          style={styles.button}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { alignItems: 'flex-end', marginBottom: 10 },
  grand: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: Radius.tile,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    padding: 14,
  },
  grandLabel: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  grandValue: { fontSize: 22, fontWeight: '800', color: Colors.textPrimary },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 14 },
  button: { flex: 1 },
});
