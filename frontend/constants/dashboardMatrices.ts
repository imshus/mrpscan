export type MatrixKey =
  | '24k_mcx'
  | '24k_rtgs'
  | '24k_cash'
  | '22k_rtgs'
  | '22k_cash'
  | '20k_rtgs'
  | '20k_cash'
  | '18k_rtgs'
  | '18k_cash'
  | '14k_rtgs'
  | '14k_cash'
  | '9k_rtgs'
  | '9k_cash'
  | '22k_mcx'
  | '20k_mcx'
  | '18k_mcx'
  | '14k_mcx'
  | '9k_mcx'
  | '24k_rtgs2'
  | '22k_rtgs2'
  | '20k_rtgs2'
  | '18k_rtgs2'
  | '14k_rtgs2'
  | '9k_rtgs2'
  | 'rate_view_v2'
  | 'bhaw_source_jmd';

export interface MatrixRow {
  key: MatrixKey;
  label: string;
}

export interface MatrixSection {
  sectionLabel: string;
  rows: MatrixRow[];
}

export const GOLD_MATRIX_SECTIONS: MatrixSection[] = [
  {
    sectionLabel: '24K GOLD',
    // RTGS and Cash for 24K live on the MCX card itself; their rows were
    // removed here at the shop's asking. The keys remain for old records.
    // The MCX card carries 24K RTGS and Retail too, so its row names all three.
    rows: [{ key: '24k_mcx', label: ' MCX/RTGS/Retail Rate ' }],
  },
  {
    sectionLabel: '22K GOLD',
    rows: [
      { key: '22k_rtgs', label: ' RTGS Rate ' },
      { key: '22k_cash', label: ' Retail Rate ' },
    ],
  },
  {
    sectionLabel: '20K GOLD',
    rows: [
      { key: '20k_rtgs', label: ' RTGS Rate ' },
      { key: '20k_cash', label: ' Retail Rate ' },
    ],
  },
  {
    sectionLabel: '18K GOLD',
    rows: [
      { key: '18k_rtgs', label: ' RTGS Rate ' },
      { key: '18k_cash', label: ' Retail Rate ' },
    ],
  },
  {
    sectionLabel: '14K GOLD',
    rows: [
      { key: '14k_rtgs', label: ' RTGS Rate ' },
      { key: '14k_cash', label: ' Retail Rate ' },
    ],
  },
  {
    sectionLabel: '9K GOLD',
    rows: [
      { key: '9k_rtgs', label: ' RTGS Rate ' },
      { key: '9k_cash', label: ' Retail Rate ' },
    ],
  },
];

/**
 * What Home shows when nothing at all is selected. A blank dashboard is how
 * an abandoned record reads, not a choice, so the shop's headline price comes
 * back — the MCX card alone, at the shop's asking.
 */
export const OPENING_MATRIX_KEYS: MatrixKey[] = ['24k_mcx'];

/**
 * The rates Home should show for these settings. Everything selected is kept
 * as it is; a set with nothing selected at all gets the 24K rates back, so
 * opening the app never lands on a dashboard with no price on it.
 */
export function withOpeningDefaults(
  values: Record<string, boolean>,
): Record<MatrixKey, boolean> {
  const merged = { ...DEFAULT_MATRIX_VALUES, ...values } as Record<MatrixKey, boolean>;
  const anyRateOn = (Object.keys(merged) as MatrixKey[]).some(
    (key) => key !== 'bhaw_source_jmd' && key !== 'rate_view_v2' && merged[key],
  );
  if (!anyRateOn) {
    for (const key of OPENING_MATRIX_KEYS) merged[key] = true;
  }
  return merged;
}

/**
 * What a shop that has saved nothing sees: the MCX card alone. The 24K
 * RTGS/Cash card and the lighter karats live in the settings, off until
 * they are ticked — a new dashboard opens on one price, not a wall of them.
 */
export const DEFAULT_MATRIX_VALUES: Record<MatrixKey, boolean> = {
  '24k_mcx': true,
  '24k_rtgs': false,
  '24k_cash': false,
  '22k_rtgs': false,
  '22k_cash': false,
  '20k_rtgs': false,
  '20k_cash': false,
  '18k_rtgs': false,
  '18k_cash': false,
  '14k_rtgs': false,
  '14k_cash': false,
  '9k_rtgs': false,
  '9k_cash': false,
  '22k_mcx': false,
  '20k_mcx': false,
  '18k_mcx': false,
  '14k_mcx': false,
  '9k_mcx': false,
  '24k_rtgs2': false,
  '22k_rtgs2': false,
  '20k_rtgs2': false,
  '18k_rtgs2': false,
  '14k_rtgs2': false,
  '9k_rtgs2': false,
  // Set by the Choose Gold Rate View grid's first save (see rateViewFor).
  'rate_view_v2': false,
  // Bhaw rate source: true = JMD Patil live feed, false = Mega Bullion.
  // JMD Patil unless the shop has picked otherwise, at the shop's asking.
  'bhaw_source_jmd': true,
};

// ── Choose Gold Rate View grid (Dec 2026) ─────────────────────────────
export const RATE_VIEW_KARATS = ['24k', '22k', '20k', '18k', '14k', '9k'] as const;
export type RateViewKarat = (typeof RATE_VIEW_KARATS)[number];
export type RateViewColumn = 'mcx' | 'rtgs1' | 'rtgs2' | 'retail';
export const RATE_VIEW_COLUMNS: { key: RateViewColumn; label: string }[] = [
  { key: 'mcx', label: 'MCX' },
  { key: 'rtgs1', label: 'RTGS1' },
  { key: 'rtgs2', label: 'RTGS2' },
  { key: 'retail', label: 'RETAIL' },
];

/** The stored key behind one cell: RTGS1 is the old _rtgs, RETAIL the old _cash. */
export function rateViewKey(karat: RateViewKarat, column: RateViewColumn): MatrixKey {
  const suffix = column === 'mcx' ? 'mcx' : column === 'rtgs1' ? 'rtgs' : column === 'rtgs2' ? 'rtgs2' : 'cash';
  return `${karat}_${suffix}` as MatrixKey;
}

/**
 * What one karat shows on Home. RTGS1 is Gold Rate Settings' RTGS Rate 1,
 * RTGS2 its Rate 2. A record saved before the grid (no rate_view_v2) keeps
 * the old reading: 24K MCX brings the MCX card's Retail and RTGS tiles with
 * it, and a karat's RTGS is the rate ticked in Gold Rate Settings.
 */
export function rateViewFor(
  values: Partial<Record<string, boolean>> | null | undefined,
  karat: RateViewKarat,
): Record<RateViewColumn, boolean> & { legacyRtgs: boolean } {
  const v = values ?? {};
  const on = (column: RateViewColumn) => v[rateViewKey(karat, column)] === true;
  if (v.rate_view_v2 !== true) {
    const mcx = on('mcx');
    if (karat === '24k') return { mcx, rtgs1: mcx, rtgs2: false, retail: mcx, legacyRtgs: true };
    return { mcx: false, rtgs1: on('rtgs1'), rtgs2: false, retail: on('retail'), legacyRtgs: true };
  }
  return { mcx: on('mcx'), rtgs1: on('rtgs1'), rtgs2: on('rtgs2'), retail: on('retail'), legacyRtgs: false };
}
