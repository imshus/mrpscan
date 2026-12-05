import { create } from 'zustand';

import { registerScopeResetCallback } from '@/utils/userScopedStorage';

import { DEFAULT_SCAN_ITEM } from '@/constants/scannerData';
import { ScanStage } from '@/types/scanner';
import type {
  AbbreviationOption,
  ClarificationField,
  JewelleryType,
  OtherChargeItem,
  ScanLoadingState,
  ScanItemData,
  ScanMode,
  ScanSide,
  StructuredScanData,
  UnknownField,
} from '@/types/scanner';
import type { FinalTabPricingResult } from '@/utils/scanPriceCalculation';

export interface PreviewOtherCharges {
  items: OtherChargeItem[];
  remarks: string;
}

interface ScannerState {
  selectedType: JewelleryType;
  scanMode: ScanMode;
  scanSide: ScanSide;
  scanId: string | null;
  frontImageUri: string | null;
  backImageUri: string | null;
  structuredData: StructuredScanData;
  unknownFields: UnknownField[];
  clarificationFields: ClarificationField[];
  undetectedAbbreviation: string;
  resolvedAbbreviation: AbbreviationOption;
  scanData: ScanItemData;
  scanSessionBootstrapping: boolean;
  isLoading: boolean;
  error: string | null;
  scanLoading: ScanLoadingState;
  mrpRefreshToken: number;
  /**
   * The pricing the scanner preview screen last displayed.
   *
   * The invoice bills from this rather than asking the server again, so the
   * figures on the bill are the very ones the customer was quoted — not a
   * second answer to the same question.
   */
  previewPricing: FinalTabPricingResult | null;
  /**
   * The other charges that pricing was made from, when they are not the
   * current scan's — a wishlist item's own. Null means the current scan's.
   */
  previewOtherCharges: PreviewOtherCharges | null;
  setPreviewPricing: (
    pricing: FinalTabPricingResult | null,
    otherCharges?: PreviewOtherCharges | null,
  ) => void;
  /**
   * Whole rupees the shop took off on the scan review, so the Estimated
   * Invoice shows the discount as its own line and quotes the price the
   * customer actually pays (owner, 3 Dec 2026).
   */
  previewDiscount: number;
  setPreviewDiscount: (discount: number) => void;
  /**
   * Whether the shop ticked Tax on the scan review, so the MRP it quoted
   * already carries the tax. With it off and no discount, the GST invoice
   * takes the tax out of that MRP instead of adding it on top, and the
   * customer pays the figure they were shown (owner, 5 Dec 2026).
   */
  previewTaxOn: boolean;
  /**
   * The rupees of tax that tick put on the card, and the rate it was worked
   * at. The Estimated Invoice prints them as its Tax line, so the card, the
   * estimate and the bill all quote the one figure (owner, 5 Dec 2026).
   */
  previewTaxAmount: number;
  previewTaxPercent: number;
  setPreviewTax: (taxOn: boolean, amount: number, percent: number) => void;
  bumpMrpRefresh: () => void;
  setSelectedType: (type: JewelleryType) => void;
  setScanMode: (mode: ScanMode) => void;
  setScanSide: (side: ScanSide) => void;
  setScanId: (scanId: string | null) => void;
  setFrontImageUri: (uri: string | null) => void;
  setBackImageUri: (uri: string | null) => void;
  setStructuredData: (data: StructuredScanData) => void;
  setUnknownFields: (fields: UnknownField[]) => void;
  /** Every identifier on the tag (see AnalyzeScanResponse.tagIdentifiers). */
  tagIdentifiers: string[];
  setTagIdentifiers: (identifiers: string[]) => void;
  setClarificationFields: (fields: ClarificationField[]) => void;
  setResolvedAbbreviation: (abbreviation: AbbreviationOption) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setScanLoading: (payload: Partial<ScanLoadingState>) => void;
  /** True from the moment a scan is submitted until its result is in the store. */
  analysisPending: boolean;
  setAnalysisPending: (value: boolean) => void;
  /**
   * Confidence the reader gave each scanned field (0-100), keyed like the
   * analysis ("grossWeight", "diamonds.0.weight"). A field the user has
   * edited is removed: it is theirs now, not the reader's.
   */
  fieldConfidence: Record<string, number>;
  setFieldConfidence: (map: Record<string, number>) => void;
  clearFieldConfidence: (key: string) => void;
  setScanSessionBootstrapping: (value: boolean) => void;
  resetScanLoading: () => void;
  updateScanData: (data: Partial<ScanItemData>) => void;
  resetScanSession: () => void;
  resetScanData: () => void;
}

const initialSessionState = {
  scanId: null as string | null,
  frontImageUri: null as string | null,
  backImageUri: null as string | null,
  structuredData: {} as StructuredScanData,
  unknownFields: [] as UnknownField[],
  tagIdentifiers: [] as string[],
  clarificationFields: [] as ClarificationField[],
  isLoading: false,
  error: null as string | null,
  scanLoading: {
    stage: ScanStage.Uploading,
    progress: 0,
    message: 'Uploading Tags...',
  } as ScanLoadingState,
  previewPricing: null as FinalTabPricingResult | null,
  previewOtherCharges: null as PreviewOtherCharges | null,
  previewDiscount: 0,
  previewTaxOn: false,
  previewTaxAmount: 0,
  previewTaxPercent: 0,
  analysisPending: false,
  fieldConfidence: {} as Record<string, number>,
};

export const useScannerStore = create<ScannerState>((set) => ({
  selectedType: 'Diamond',
  scanMode: 'both',
  scanSide: 'front',
  undetectedAbbreviation: 'GRT',
  resolvedAbbreviation: 'Gross Wt',
  scanData: { ...DEFAULT_SCAN_ITEM },
  scanSessionBootstrapping: false,
  ...initialSessionState,
  setSelectedType: (type) =>
    set((state) => ({
      selectedType: type,
      scanData: { ...state.scanData, category: type },
    })),
  setScanMode: (mode) => set({ scanMode: mode }),
  setScanSide: (side) => set({ scanSide: side }),
  setScanId: (scanId) => set({ scanId }),
  setFrontImageUri: (uri) => set({ frontImageUri: uri }),
  setBackImageUri: (uri) => set({ backImageUri: uri }),
  setStructuredData: (data) => set({ structuredData: data }),
  setTagIdentifiers: (identifiers) => set({ tagIdentifiers: identifiers }),
  setUnknownFields: (fields) =>
    set({
      unknownFields: fields,
      undetectedAbbreviation: fields[0]?.abbreviation ?? 'GRT',
    }),
  setClarificationFields: (fields) =>
    set({
      clarificationFields: fields,
      unknownFields: fields.map((f) => ({
        abbreviation: f.abbreviation,
        detectedValue: f.detectedValue,
      })),
      undetectedAbbreviation: fields[0]?.abbreviation ?? 'GRT',
    }),
  setResolvedAbbreviation: (abbreviation) => set({ resolvedAbbreviation: abbreviation }),
  setLoading: (loading) => set({ isLoading: loading }),
  setError: (error) => set({ error }),
  setScanSessionBootstrapping: (value) => set({ scanSessionBootstrapping: value }),
  setScanLoading: (payload) =>
    set((state) => ({
      scanLoading: {
        ...state.scanLoading,
        ...payload,
      },
    })),
  setAnalysisPending: (value) => set({ analysisPending: value }),
  setFieldConfidence: (map) => set({ fieldConfidence: map }),
  clearFieldConfidence: (key) =>
    set((state) => {
      if (!(key in state.fieldConfidence)) return state;
      const next = { ...state.fieldConfidence };
      delete next[key];
      return { fieldConfidence: next };
    }),
  resetScanLoading: () =>
    set({
      scanLoading: {
        stage: ScanStage.Uploading,
        progress: 0,
        message: 'Uploading Tags...',
      },
    }),
  updateScanData: (data) =>
    set((state) => ({
      scanData: { ...state.scanData, ...data },
    })),
  resetScanSession: () =>
    set({
      ...initialSessionState,
      scanSide: 'front',
      undetectedAbbreviation: 'GRT',
      resolvedAbbreviation: 'Gross Wt',
      scanData: { ...DEFAULT_SCAN_ITEM },
    }),
  resetScanData: () =>
    set({
      selectedType: 'Diamond',
      scanMode: 'both',
      scanSide: 'front',
      undetectedAbbreviation: 'GRT',
      resolvedAbbreviation: 'Gross Wt',
      scanData: { ...DEFAULT_SCAN_ITEM },
      ...initialSessionState,
    }),
  mrpRefreshToken: 0,
  setPreviewPricing: (pricing, otherCharges = null) =>
    set({ previewPricing: pricing, previewOtherCharges: otherCharges }),
  setPreviewDiscount: (discount) =>
    set({ previewDiscount: Math.max(0, Math.round(Number(discount) || 0)) }),
  setPreviewTax: (taxOn, amount, percent) =>
    set({
      previewTaxOn: Boolean(taxOn),
      previewTaxAmount: taxOn ? Math.max(0, Math.round(Number(amount) || 0)) : 0,
      previewTaxPercent: taxOn ? Math.max(0, Number(percent) || 0) : 0,
    }),
  bumpMrpRefresh: () => set((state) => ({ mrpRefreshToken: Date.now() })),
}));

/**
 * A scan session is the account's own work: the tag photographs, the reading
 * taken from them, and the price an invoice would bill.
 *
 * It lives in memory, so nothing on disk carries it over, but the app is not
 * restarted between accounts on a shared phone: what one person left behind
 * must not be waiting for the next.
 */
registerScopeResetCallback(() => {
  useScannerStore.setState(useScannerStore.getInitialState(), true);
});
