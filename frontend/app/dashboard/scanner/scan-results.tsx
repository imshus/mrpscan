import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { CheckCircle, Heart } from 'lucide-react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/dashboard/BottomNav';
import {
  CardFooter,
  CardHeader,
  FloatingCard,
  PillButton,
} from '@/components/scanner/ReviewCardKit';
import { PriceCard } from '@/components/scanner/PriceCard';
import { ScannerFinalTab } from '@/components/scanner/ScannerFinalTab';
import { TaxDiscountSection } from '@/components/scanner/TaxDiscountSection';
import { MOCK_SCAN_RESULT } from '@/constants/scannerData';
import { isDemoScanMode } from '@/constants/scanMode';
import { Colors } from '@/constants/theme';
import { useFinalTabPricing } from '@/hooks/useFinalTabPricing';
import { CART_INVOICE_SOURCE } from '@/hooks/useCartInvoice';
import { useCartStore } from '@/store/cartStore';
import { useInvoiceStore } from '@/store/invoiceStore';
import { useScannerStore } from '@/store/scannerStore';
import { useWishlistStore } from '@/store/wishlistStore';
import { cartPieceFromWishlistItem, isBillablePiece } from '@/utils/cartInvoice';
import { resolveScannedKarat } from '@/utils/formulaUtils';
import { buildWishlistItem, buildTagCode } from '@/utils/wishlistUtils';
import { displayItemCode } from '@/utils/itemIdentity';
import { formatIndianCurrency } from '@/utils/scanPriceCalculation';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { parseStoneArraysFromStructuredData } from '@/utils/stoneSequenceUtils';

export default function ScanResultsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ fromWishlist?: string; wishlistId?: string; from?: string }>();
  const scanData = useScannerStore((s) => s.scanData);
  const selectedType = useScannerStore((s) => s.selectedType);
  const structuredData = useScannerStore((s) => s.structuredData);
  const addWishlistItem = useWishlistStore((s) => s.addItem);
  const getWishlistItem = useWishlistStore((s) => s.getItemById);
  const isInWishlist = useWishlistStore((s) => s.isInWishlist);
  const demoResult = isDemoScanMode() ? MOCK_SCAN_RESULT : null;

  // Tax and Discount (components/scanner/TaxDiscountSection): what the shop
  // quotes over the counter. They move the MRP on this screen and nothing
  // else - the wishlist keeps the priced MRP, and the GST invoice works its
  // own tax out line by line (owner, 1 Dec 2026).
  const gstRate = useInvoiceStore((s) => s.gstRate);
  const [taxOn, setTaxOn] = useState(false);
  const [typedPercent, setTypedPercent] = useState<number | null>(null);
  const [discount, setDiscount] = useState(0);
  const taxPercent = typedPercent ?? gstRate;

  const [addingToWishlist, setAddingToWishlist] = useState(false);
  const [hasAdded, setHasAdded] = useState(false);

  const wishlistItem = params.wishlistId ? getWishlistItem(String(params.wishlistId)) : undefined;
  const isFromWishlist = params.fromWishlist === '1' && Boolean(wishlistItem);

  const activeScanData = isFromWishlist ? wishlistItem!.snapshot.scanData : scanData;
  const activeStructuredData = isFromWishlist
    ? wishlistItem!.snapshot.structuredData
    : structuredData;
  const activeSelectedType = isFromWishlist
    ? wishlistItem!.snapshot.selectedType
    : selectedType;

  const { diamonds, colorstones } = useMemo(() => {
    if (isFromWishlist && wishlistItem) {
      return {
        diamonds: wishlistItem.snapshot.diamonds,
        colorstones: wishlistItem.snapshot.colorstones,
      };
    }
    return parseStoneArraysFromStructuredData(structuredData, scanData);
  }, [isFromWishlist, wishlistItem, structuredData, scanData]);

  // Live pricing from the backend (same data the screen displays).
  // Passing it directly to buildWishlistItem ensures the badge = on-screen MRP.
  const selectedKarat = resolveScannedKarat(scanData.karat, scanData.tunch) || '14K';
  const livePricing = useFinalTabPricing({
    scanData: { ...scanData, karat: selectedKarat },
    structuredData,
    selectedType,
    selectedKarat,
    // A wishlist item shows the price it was saved with: pricing the
    // scanner's last scan for it was a request nobody used.
    enabled: !(isFromWishlist && wishlistItem?.snapshot.pricing),
  });
  const activePricing = isFromWishlist
    ? wishlistItem?.snapshot.pricing ?? livePricing
    : livePricing;

  // The priced MRP, and the one the card shows over it: less the discount,
  // plus the tax once it is switched on. The rate box starts at the GST rate
  // the invoice is set to and stays there until the shop types its own; the
  // discount cannot take the price below nothing.
  const baseMrp = Number(activePricing.ultimateMrp) || 0;
  const taxAmount = Math.round((baseMrp * taxPercent) / 100);
  const appliedDiscount = Math.min(discount, baseMrp);
  const shownMrp = baseMrp - appliedDiscount + (taxOn ? taxAmount : 0);
  const mrpDisplay =
    baseMrp > 0 && shownMrp !== baseMrp
      ? formatIndianCurrency(shownMrp)
      : activePricing.ultimateMrpDisplay;

  // Hand these exact figures to the invoice, so the bill prints the price shown
  // here instead of asking the server for a second opinion. A wishlist item's
  // price goes with its own other charges: the invoice used to bill the
  // current scan's beside the item's prices.
  const setPreviewPricing = useScannerStore((state) => state.setPreviewPricing);
  // The discount rides along: the Estimated Invoice lists it under the
  // charges and nets the Final MRP of it.
  const setPreviewDiscount = useScannerStore((state) => state.setPreviewDiscount);
  useEffect(() => {
    setPreviewDiscount(appliedDiscount);
  }, [appliedDiscount, setPreviewDiscount]);
  // So does the tax: ticked, the estimate prints these rupees and the bill
  // adds the same on top; unticked, the GST invoice takes the tax back out
  // of this MRP instead of adding it on (owner, 5 Dec 2026).
  const setPreviewTax = useScannerStore((state) => state.setPreviewTax);
  useEffect(() => {
    setPreviewTax(taxOn, taxAmount, taxPercent);
  }, [taxOn, taxAmount, taxPercent, setPreviewTax]);
  const snapshotChargeItems = isFromWishlist ? activeScanData.otherChargesItems : undefined;
  const snapshotChargeRemarks = isFromWishlist ? activeScanData.otherChargesRemarks : undefined;
  useEffect(() => {
    setPreviewPricing(
      activePricing,
      isFromWishlist
        ? { items: snapshotChargeItems ?? [], remarks: snapshotChargeRemarks ?? '' }
        : null,
    );
  }, [activePricing, isFromWishlist, snapshotChargeItems, snapshotChargeRemarks, setPreviewPricing]);

  const handleAddToWishlist = async () => {
    if (addingToWishlist) return;

    setAddingToWishlist(true);
    try {
      const item = buildWishlistItem({
        scanData,
        structuredData,
        selectedType,
        diamonds,
        colorstones,
        pricing: livePricing,           // ← correct backend MRP
        scanTimestamp: new Date().toISOString(),
        // So its Wishlist history line, and a cart that bills it, name the scan.
        scanId: useScannerStore.getState().scanId,
      });
      await addWishlistItem(item);
      setHasAdded(true);
      Alert.alert('Wishlist', 'Item added to your wishlist.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to add item. Please try again.';
      Alert.alert('Error', message);
    } finally {
      setAddingToWishlist(false);
    }
  };

  // A wishlist item is billed as a one-tag checkout, so its invoice keeps the
  // tag it billed and lands in Checkout history (the owner's ask), with the
  // same lines it would bill alone. A scan straight from the scanner bills as
  // it always has.
  const startCheckout = useCartStore((s) => s.startCheckout);
  const handleGenerateInvoice = () => {
    const piece = isFromWishlist && wishlistItem ? cartPieceFromWishlistItem(wishlistItem) : null;
    // An item saved without its breakdown still bills from this screen's
    // figures, as it did before; it only stays out of Checkout history.
    if (!piece || !isBillablePiece(piece)) {
      router.push('/dashboard/scanner/invoice-preview');
      return;
    }
    startCheckout([piece], { singleItem: true });
    router.push({
      pathname: '/dashboard/scanner/invoice-preview',
      params: { source: CART_INVOICE_SOURCE },
    } as unknown as Href);
  };

  const handleBack = () => {
    // Opened from a cart row: back is that cart, still holding its tags.
    if (isFromWishlist && params.from === 'cart' && router.canGoBack()) {
      router.back();
      return;
    }
    if (isFromWishlist) {
      router.push('/dashboard/wishlist' as Href);
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/dashboard' as Href);
  };

  const wishlistIcon = hasAdded ? (
    <CheckCircle size={18} color={Colors.brandDeep} />
  ) : addingToWishlist ? (
    <ActivityIndicator size={16} color={Colors.brandDeep} />
  ) : (
    <Heart size={18} color={Colors.brandDeep} />
  );

  return (
    <View className="flex-1 bg-surface-muted">
      <SafeAreaView className="flex-1" edges={['top']}>
        {/* Mockup .rev-card-wrap — 52px top (44 status + 8) / 16 sides / 96 bottom (nav + gap). */}
        <View
          className="flex-1"
          style={{
            paddingTop: 8,
            paddingHorizontal: 16,
            paddingBottom: insets.bottom + 76,
          }}
        >
          <FloatingCard>
            <CardHeader title="Scanner Result" onBack={handleBack}>
              <PriceCard
                label="MRP Rate Amount"
                amount={mrpDisplay}
                style={styles.mrpCard}
              />
              {/* No price to bill (refused inputs, no live rate): said here,
                  and nothing is invoiced or saved at a price the card lost. */}
              {/* Item Name and Item Code under the MRP, as the design's result view. */}
              <View style={styles.itemRow}>
                <View style={styles.itemTile}>
                  <Text style={styles.itemTileLabel}>Item Name</Text>
                  <Text style={styles.itemTileValue} numberOfLines={1}>
                    {activeScanData.itemName?.trim() || '—'}
                  </Text>
                </View>
                <View style={styles.itemTile}>
                  <Text style={styles.itemTileLabel}>Item Code</Text>
                  <Text style={styles.itemTileValue} numberOfLines={1}>
                    {displayItemCode(activeScanData) || '—'}
                  </Text>
                </View>
              </View>
              {activePricing.pricingError ? (
                <Text style={styles.pricingError}>{activePricing.pricingError}</Text>
              ) : null}
            </CardHeader>

            <KeyboardAwareScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              <ScannerFinalTab
                scanData={activeScanData}
                structuredData={activeStructuredData}
                diamonds={diamonds}
                colorstones={colorstones}
                jewelleryType={activeSelectedType}
                pricing={activePricing}
                editable={false}
                gstNote={demoResult?.gstNote ?? 'MRP = Gold + Stones + Labour + Wastage + Other Charges'}
                discount={appliedDiscount}
                taxAndDiscount={
                  <TaxDiscountSection
                    taxPercent={taxPercent}
                    onTaxPercentChange={setTypedPercent}
                    taxOn={taxOn}
                    onTaxOnChange={setTaxOn}
                    taxAmount={taxAmount}
                    discount={discount}
                    onDiscountChange={setDiscount}
                  />
                }
              />
            </KeyboardAwareScrollView>

            <CardFooter>
              <View style={styles.footerRow}>
                {!isFromWishlist ? (
                  <PillButton
                    variant="alt"
                    title={hasAdded ? 'Item Added' : addingToWishlist ? 'Adding...' : 'Add to Wishlist'}
                    onPress={handleAddToWishlist}
                    disabled={hasAdded || addingToWishlist || Boolean(activePricing.pricingError)}
                    icon={wishlistIcon}
                    style={styles.footerBtn}
                  />
                ) : null}
                <PillButton
                  variant="brand"
                  title="Generate Invoice"
                  onPress={handleGenerateInvoice}
                  disabled={Boolean(activePricing.pricingError)}
                  style={styles.footerBtn}
                />
              </View>
            </CardFooter>
          </FloatingCard>
        </View>
      </SafeAreaView>

      <BottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  pricingError: {
    marginTop: 6,
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 18,
    color: Colors.dangerText,
  },
  mrpCard: {
    marginBottom: 0,
  },
  // The review card's item tiles, the same look.
  itemRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  itemTile: {
    flex: 1,
    minWidth: 0,
    gap: 3,
    backgroundColor: Colors.backgroundAlt,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  itemTileLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: Colors.textMuted,
  },
  itemTileValue: { fontSize: 13.5, fontWeight: '800', color: Colors.textPrimary },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 18,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  footerBtn: {
    flex: 1,
  },
});
