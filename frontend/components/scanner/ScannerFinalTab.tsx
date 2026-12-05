import { memo, useCallback, useMemo, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';

import {
  getLaborValuesFromScanData,
  LaborSection,
  type LaborSectionValues,
} from '@/components/scanner/LaborSection';
import { LabourChargeResultSection } from '@/components/scanner/LabourChargeResultSection';
import { WastageSection } from '@/components/scanner/WastageSection';
import { MrpBreakdownCard } from '@/components/scanner/MrpBreakdownCard';
import { FinNote, FinRow, MetalTile } from '@/components/scanner/ReviewCardKit';
import { RawMaterialGoldSectionInteractive } from '@/components/scanner/RawMaterialGoldSection';
import { RawMaterialSection } from '@/components/scanner/RawMaterialSection';
import { StoneTypeRowCard } from '@/components/scanner/StoneTypeRowCard';
import { StoneTypeSequence } from '@/components/scanner/StoneTypeResultSection';
import type { FinalTabPricingResult } from '@/utils/scanPriceCalculation';
import type { GoldRate, TaxSettings } from '@/types/rates';
import type {
  JewelleryType,
  OtherChargeItem,
  ScanItemData,
  StoneEntry,
  StructuredScanData,
} from '@/types/scanner';
import { DEFAULT_WASTAGE_WEIGHT_BASIS } from '@/constants/wastage';
import { resolveScannedKarat } from '@/utils/formulaUtils';
import { formatIndianCurrency } from '@/utils/scanPriceCalculation';
import { OtherChargesSection } from '@/components/scanner/OtherChargesSection';
import { AddDataMenu, type AddDataKey } from '@/components/scanner/AddDataMenu';

interface ScannerFinalTabProps {
  scanData: ScanItemData;
  structuredData?: StructuredScanData;
  diamonds: StoneEntry[];
  colorstones: StoneEntry[];
  jewelleryType: JewelleryType;
  pricing: FinalTabPricingResult;
  goldRates?: GoldRate[];
  goldTaxSettings?: TaxSettings;
  mcxLiveRate?: number;
  diamondShapeOptions?: { value: string; label?: string }[];
  /** Reader confidence per scanned field ("grossWeight", "diamonds.0.weight"). */
  fieldConfidence?: Record<string, number>;
  editable?: boolean;
  /** The Tax and Discount rows, which the review screen puts under Other Charges. */
  taxAndDiscount?: ReactNode;
  /**
   * Whole rupees typed into that Discount row. The breakdown below lists it
   * under the charges and the Final MRP is net of it, so the card quotes
   * what the customer pays (owner, 3 Dec 2026).
   */
  discount?: number;
  canEditPurityPercent?: boolean;
  onFieldChange?: (field: keyof ScanItemData, value: ScanItemData[keyof ScanItemData]) => void;
  onStoneEntryChange?: (
    stoneType: 'diamond' | 'colorstone',
    sourceIndex: number,
    values: Partial<StoneEntry>,
    fromUser?: boolean,
  ) => void;
  onRateErrorChange?: (sequenceIndex: number, hasError: boolean) => void;
  showLabourValidation?: boolean;
  gstNote?: string;
  calculationRateAccess?: 'rtgs' | 'cash' | 'both';
  clubDiamonds?: boolean;
  /** Turns the empty, needed stone boxes red once Generate Invoice is tried. */
  highlightMissingStones?: boolean;
  /**
   * Where a section starts, measured from the top of this tab. A refused
   * Generate uses it to scroll to the boxes it marked: scrolling to the tab
   * itself landed on the gold section every time, which is not what turned red.
   */
  onSectionLayout?: (section: 'stones' | 'labour', y: number) => void;
  clubColorstones?: boolean;
  onToggleClubDiamonds?: (enabled: boolean) => void;
  onToggleClubColorstones?: (enabled: boolean) => void;
  /** Add Data: an empty diamond or colour stone tile for the shop to fill in. */
  onAddStone?: (stoneType: 'diamond' | 'colorstone') => void;
  /** The × on a stone tile: takes that stone off the card. */
  onRemoveStone?: (stoneType: 'diamond' | 'colorstone', sourceIndex: number) => void;
}

/** Below this reader confidence a scanned field is marked for the user to check. */
const ATTENTION_BELOW = 80;

export const ScannerFinalTab = memo(function ScannerFinalTab({
  scanData,
  structuredData,
  diamonds,
  colorstones,
  jewelleryType,
  pricing,
  goldRates,
  goldTaxSettings,
  mcxLiveRate,
  diamondShapeOptions,
  fieldConfidence,
  editable = false,
  taxAndDiscount,
  discount = 0,
  canEditPurityPercent = true,
  onFieldChange,
  onStoneEntryChange,
  onRateErrorChange,
  showLabourValidation = false,
  gstNote = 'MRP = Gold + Stones + Labour + Wastage + Other Charges (server verified)',
  calculationRateAccess = 'both',
  clubDiamonds = false,
  highlightMissingStones = false,
  onSectionLayout,
  clubColorstones = false,
  onToggleClubDiamonds,
  onToggleClubColorstones,
  onAddStone,
  onRemoveStone,
}: ScannerFinalTabProps) {
  // Add Data (owner, 5 Dec 2026): on the review, Labour and Wastage show
  // when the tag or the shop's codes gave them something, or once added from
  // the list; a needed labour rate still shows them when Generate is refused.
  const [addedLabour, setAddedLabour] = useState(false);
  const [addedWastage, setAddedWastage] = useState(false);
  const hasLabour =
    !editable ||
    addedLabour ||
    highlightMissingStones ||
    Boolean(String(scanData.labourChargeAmount ?? '').trim()) ||
    Boolean(scanData.labourCode) ||
    pricing.labourAmount > 0;
  const hasWastage =
    !editable ||
    addedWastage ||
    (pricing.wastagePercent ?? 0) > 0 ||
    Boolean(String(scanData.wastagePercent ?? '').trim()) ||
    Boolean(scanData.wastageCode);
  const handleAddData = (key: AddDataKey) => {
    if (key === 'diamond') onAddStone?.('diamond');
    else if (key === 'colorstone') onAddStone?.('colorstone');
    else if (key === 'labour') setAddedLabour(true);
    else if (key === 'wastage') setAddedWastage(true);
  };

  // Derived, not state. The card mounts before the analysis lands and no
  // longer remounts on the result, so a mount-time copy of the karat kept
  // showing 14K after the tag's karat had arrived, while the price (which
  // reads the store) was already using the scanned one.
  const selectedKarat = resolveScannedKarat(scanData.karat, scanData.tunch) || '14K';

  // A discount cannot take the price below nothing, and the breakdown only
  // carries one when there is one to carry.
  const grossMrp = Number(pricing.ultimateMrp) || 0;
  const appliedDiscount = Math.min(Math.max(0, Math.round(discount)), grossMrp);

  // Intentionally left without combined blocks; render by type for clubbing.

  const diamondBlocks = useMemo(
    () => diamonds.map((entry, index) => ({ entry, index })),
    [diamonds],
  );
  const colorstoneBlocks = useMemo(
    () => colorstones.map((entry, index) => ({ entry, index })),
    [colorstones],
  );

  // Fields the reader was not sure of carry a "check" mark until the user
  // has been through them (an edit clears the mark). Clubbed rows are
  // computed totals and carry none.
  const needsCheck = useCallback(
    (key: string) => {
      const confidence = fieldConfidence?.[key];
      return typeof confidence === 'number' && confidence < ATTENTION_BELOW;
    },
    [fieldConfidence],
  );
  const rawMaterialAttention = useMemo(
    () => ({
      grossWt: needsCheck('grossWeight'),
      netWt: needsCheck('netWeight'),
      karat: needsCheck('karat'),
    }),
    [needsCheck],
  );
  const stoneAttention = useCallback(
    (group: 'diamonds' | 'colorstones', index: number) => ({
      shape: needsCheck(`${group}.${index}.shape`),
      packetCode: needsCheck(`${group}.${index}.packetCode`),
      color: needsCheck(`${group}.${index}.color`),
      clarity: needsCheck(`${group}.${index}.clarity`),
      weight: needsCheck(`${group}.${index}.weight`),
      rate: needsCheck(`${group}.${index}.rate`),
      pieces: needsCheck(`${group}.${index}.pieces`),
    }),
    [needsCheck],
  );
  // Keyed on how many rows there are, never on the rows themselves: rebuilding
  // these on every keystroke handed every row a new prop and re-rendered the
  // whole list, which is the pattern that used to eat typed characters.
  const diamondAttention = useMemo(
    () =>
      Array.from({ length: diamonds.length }, (_, index) =>
        clubDiamonds ? undefined : stoneAttention('diamonds', index),
      ),
    [diamonds.length, clubDiamonds, stoneAttention],
  );
  const colorstoneAttention = useMemo(
    () =>
      Array.from({ length: colorstones.length }, (_, index) =>
        clubColorstones ? undefined : stoneAttention('colorstones', index),
      ),
    [colorstones.length, clubColorstones, stoneAttention],
  );

  const handleKaratChange = useCallback(
    (karat: string) => {
      // The store write re-renders this tab with the new karat.
      onFieldChange?.('karat', karat);
      onFieldChange?.('customPurityPercent', '');
    },
    [onFieldChange],
  );

  // Every prop below that used to be built inline is memoized on exactly the
  // scanData fields the child reads, so the memoized sections only re-render
  // when one of their own values moves — not on every keystroke elsewhere.
  const rawMaterialScanData = useMemo(
    () => ({
      grossWt: scanData.grossWt,
      netWt: scanData.netWt,
      karat: selectedKarat,
      tunch: scanData.tunch,
      customPurityPercent: scanData.customPurityPercent,
      labourPurityPercent: scanData.labourPurityPercent,
    }),
    [
      scanData.grossWt,
      scanData.netWt,
      selectedKarat,
      scanData.tunch,
      scanData.customPurityPercent,
      scanData.labourPurityPercent,
    ],
  );

  const handleRawMaterialFieldChange = useCallback(
    (field: keyof ScanItemData, value: ScanItemData[keyof ScanItemData]) => {
      if (field === 'karat') {
        handleKaratChange(String(value));
        return;
      }
      onFieldChange?.(field, value);
    },
    [handleKaratChange, onFieldChange],
  );

  const laborValues = useMemo(
    () =>
      getLaborValuesFromScanData({
        labourPurityPercent: scanData.labourPurityPercent,
        labourChargeAmount: scanData.labourChargeAmount,
        labourChargeUnit: scanData.labourChargeUnit,
        labourWeightBasis: scanData.labourWeightBasis,
        labourCode: scanData.labourCode,
      }),
    [
      scanData.labourPurityPercent,
      scanData.labourChargeAmount,
      scanData.labourChargeUnit,
      scanData.labourWeightBasis,
      scanData.labourCode,
    ],
  );

  const handleLaborChange = useCallback(
    (values: Partial<LaborSectionValues>) => {
      if (values.labourPurityPercent !== undefined) {
        onFieldChange?.('labourPurityPercent', values.labourPurityPercent);
      }
      if (values.labourChargeAmount !== undefined) {
        onFieldChange?.('labourChargeAmount', values.labourChargeAmount);
      }
      if (values.labourChargeUnit !== undefined) {
        onFieldChange?.('labourChargeUnit', values.labourChargeUnit);
      }
      if (values.labourWeightBasis !== undefined) {
        onFieldChange?.('labourWeightBasis', values.labourWeightBasis);
      }
      // A Masters -> Labour Code picked on the tile: its rate and unit came
      // in the same change, above.
      if (values.labourCode !== undefined) {
        onFieldChange?.('labourCode', values.labourCode);
      }
    },
    [onFieldChange],
  );

  const handleOtherChargesChange = useCallback(
    (items: OtherChargeItem[]) => {
      const total = items.reduce((sum, item) => sum + (item.amount || 0), 0);
      onFieldChange?.('otherChargesItems', items);
      onFieldChange?.('otherChargesAmount', total ? String(total) : '');
    },
    [onFieldChange],
  );

  return (
    <View>
      {editable ? (
        <RawMaterialSection
          scanData={rawMaterialScanData}
          goldRates={goldRates}
          goldTaxSettings={goldTaxSettings}
          mcxLiveRate={mcxLiveRate}
          backendGoldAmount={pricing.goldBasePrice}
          // The rate and pure weight from the same answer as the amount.
          backendGoldRatePerGram={pricing.goldRatePerGram}
          backendPureWeight={pricing.pureWtGrams}
          backendPurityPercent={pricing.effectivePurityPercent}
          calculationMode={scanData.calculationRate}
          calculationRateAccess={calculationRateAccess}
          editable
          canEditPurityPercent={canEditPurityPercent}
          attention={rawMaterialAttention}
          onFieldChange={handleRawMaterialFieldChange}
        />
      ) : (
        <RawMaterialGoldSectionInteractive
          badge="Gold"
          pricing={pricing}
        />
      )}

      {editable ? (
        <>
          {/* The entry object itself is the values prop: updateStoneEntryAtIndex
              keeps untouched entries by reference, so sibling rows stay memoized
              while one row is being typed into. */}
          <View
            onLayout={(event) => onSectionLayout?.('stones', event.nativeEvent.layout.y)}
          >
          {diamondBlocks.map((block, idx) => (
            <StoneTypeRowCard
              key={`diamond-${block.index}`}
              title={clubDiamonds ? 'Diamond' : `Diamond ${idx + 1}`}
              stoneType="diamond"
              missing={highlightMissingStones}
              entryIndex={block.index}
              sequenceIndex={idx}
              values={block.entry}
              shapeOptions={diamondShapeOptions}
              attention={diamondAttention[idx]}
              editable
              onRemove={onRemoveStone ? () => onRemoveStone('diamond', block.index) : undefined}
              onChange={onStoneEntryChange}
              onRateErrorChange={onRateErrorChange}
            />
          ))}
          </View>

          {colorstones.length > 1 || clubColorstones ? (
            <View className="mb-3 rounded-[14px] border border-border bg-white px-3.5 py-3">
              <Pressable
                onPress={() => onToggleClubColorstones?.(!clubColorstones)}
                className="flex-row items-center gap-2"
              >
                <View
                  className={`h-4 w-4 items-center justify-center rounded border ${
                    clubColorstones ? 'border-primary bg-primary' : 'border-border bg-white'
                  }`}
                >
                  {clubColorstones ? <Check size={12} color="#FFFFFF" /> : null}
                </View>
                <Text className="text-[12.8px] font-semibold text-text-primary">Club Colorstones</Text>
              </Pressable>
            </View>
          ) : null}

          {colorstoneBlocks.map((block, idx) => (
            <StoneTypeRowCard
              key={`colorstone-${block.index}`}
              title={clubColorstones ? 'Colorstone' : `Colorstone ${idx + 1}`}
              stoneType="colorstone"
              // Colorstones are not marked red at the shop's asking: only the
              // diamond rows and the labour rate hold Generate back.
              entryIndex={block.index}
              sequenceIndex={diamondBlocks.length + idx}
              values={block.entry}
              attention={colorstoneAttention[idx]}
              editable
              onRemove={onRemoveStone ? () => onRemoveStone('colorstone', block.index) : undefined}
              onChange={onStoneEntryChange}
              onRateErrorChange={onRateErrorChange}
            />
          ))}
        </>
      ) : (
        <StoneTypeSequence rows={pricing.stoneRows} />
      )}

      {editable && !hasLabour ? null : editable ? (
        <View
          onLayout={(event) => onSectionLayout?.('labour', event.nativeEvent.layout.y)}
        >
        <LaborSection
          values={laborValues}
          onChange={handleLaborChange}
          // Only a Masters -> Labour Code the server priced with (picked, or
          // matched on the tag); none reads as '—'.
          code={pricing.labourCode || undefined}
          grossWeightGrams={scanData.grossWt}
          netWeightGrams={scanData.netWt}
          labourAmount={pricing.labourAmount}
          pureWeightDisplay={pricing.pureWtDisplay}
          goldAmountDisplay={pricing.goldBasePriceDisplay}
          goldAmount={pricing.goldBasePrice}
          missing={highlightMissingStones}
        />
        </View>
      ) : (
        <LabourChargeResultSection
          pricing={pricing}
          labourCode={scanData.labourCode}
          labourChargeAmount={scanData.labourChargeAmount}
          labourChargeUnit={scanData.labourChargeUnit}
          labourWeightBasis={scanData.labourWeightBasis}
        />
      )}

      {/* Under labour, as the design orders them: the two charges on top of
          the metal, then anything the shop adds by hand. */}
      {hasWastage ? (
      <WastageSection
        // Only a Masters -> Wastage code the tag matched: the item code
        // belongs on Item Code and is never shown here.
        code={pricing.wastageCode || undefined}
        percent={pricing.wastagePercent}
        amountDisplay={pricing.wastageDisplay}
        editable={editable}
        percentOverride={scanData.wastagePercent}
        onPercentChange={(text) => onFieldChange?.('wastagePercent', text)}
        // Left empty: nothing typed, so the item's or the code's figure shows
        // in the box again (and is what the server prices).
        onPercentReset={() => onFieldChange?.('wastagePercent', undefined)}
        selectedCode={scanData.wastageCode}
        onCodeChange={(code, percent) => {
          onFieldChange?.('wastageCode', code);
          // A code without a percent leaves the box to the priced figure.
          onFieldChange?.('wastagePercent', percent === null ? undefined : String(percent));
        }}
        // The review screen shows the scan's choice; the results view the
        // weight the server priced with (a price before pricing rules 3
        // carries none, and was on the net weight).
        weightBasis={
          editable
            ? scanData.wastageWeightBasis || DEFAULT_WASTAGE_WEIGHT_BASIS
            : pricing.wastageWeightBasis || DEFAULT_WASTAGE_WEIGHT_BASIS
        }
        onWeightBasisChange={(basis) => onFieldChange?.('wastageWeightBasis', basis)}
      />
      ) : null}

      {editable ? (
        <OtherChargesSection
          charges={scanData.otherChargesItems}
          onChargesChange={handleOtherChargesChange}
        />
      ) : null}

      {!editable && scanData.otherChargesItems?.length ? (
        <MetalTile title="Other Charges" tone="plain">
          {scanData.otherChargesItems.map((charge) => (
            <FinRow
              key={charge.id}
              label={charge.name}
              value={formatIndianCurrency(charge.amount || 0)}
            />
          ))}
          <FinRow label="Other Charges Total" value={pricing.otherChargesDisplay} amount />
        </MetalTile>
      ) : null}

      {editable ? (
        <AddDataMenu
          options={[
            { key: 'gold', label: 'Add Gold', present: true },
            { key: 'diamond', label: 'Add Diamond', present: diamonds.length > 0, repeatable: true },
            { key: 'colorstone', label: 'Add Color Stone', present: colorstones.length > 0, repeatable: true },
            { key: 'labour', label: 'Add Labour', present: hasLabour },
            { key: 'wastage', label: 'Add Wastage', present: hasWastage },
          ]}
          onAdd={handleAddData}
        />
      ) : null}

      {taxAndDiscount}

      {!editable ? (
        <MrpBreakdownCard
          goldAmount={pricing.goldBasePriceDisplay}
          diamondAmount={
            pricing.diamondAmount > 0 ? formatIndianCurrency(pricing.diamondAmount) : undefined
          }
          colorstoneAmount={
            pricing.colorstoneAmount > 0
              ? formatIndianCurrency(pricing.colorstoneAmount)
              : undefined
          }
          labourAmount={pricing.labourDisplay}
          wastageAmount={
            (pricing.wastageAmount ?? 0) > 0 ? pricing.wastageDisplay : undefined
          }
          otherChargesTotal={
            pricing.otherChargesAmount > 0 ? pricing.otherChargesDisplay : undefined
          }
          discountAmount={
            appliedDiscount > 0 ? `− ${formatIndianCurrency(appliedDiscount)}` : undefined
          }
          ultimateMrp={
            appliedDiscount > 0
              ? formatIndianCurrency(grossMrp - appliedDiscount)
              : pricing.ultimateMrpDisplay
          }
        />
      ) : null}

      {!editable ? <FinNote>{gstNote}</FinNote> : null}
    </View>
  );
});
