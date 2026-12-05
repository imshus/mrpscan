import type { InvoiceLineItemRow } from '@/utils/moneyMath';

/**
 * The Estimated Invoice: the MRP Breakdown, built from the very lines the GST
 * invoice bills, grouped by what they are. So the figures on screen, in the
 * downloaded PDF and in the WhatsApp text are the same, and add up to the
 * invoice's subtotal, for one scan or a whole cart (a cart's lines carry a
 * "piece-<n>-" prefix, which the grouping ignores).
 */
export interface EstimateBreakdown {
  gold: number;
  diamond: number;
  colorstone: number;
  labour: number;
  wastage: number;
  otherCharges: number;
  /** The charges above added up, before tax and discount. */
  subTotal: number;
  /**
   * The tax the shop ticked on the scan review, in whole rupees; already in
   * the total. Zero when Tax was left unticked, and the GST invoice then
   * works the tax back out of this price instead (owner, 5 Dec 2026).
   */
  tax: number;
  /** What the shop took off for this customer; already out of the total. */
  discount: number;
  /** Grand Total: the sub total, less the discount, plus the tax. */
  total: number;
}

export function estimateBreakdown(rows: readonly InvoiceLineItemRow[]): EstimateBreakdown {
  const out: EstimateBreakdown = {
    gold: 0, diamond: 0, colorstone: 0, labour: 0, wastage: 0, otherCharges: 0,
    subTotal: 0, tax: 0, discount: 0, total: 0,
  };
  for (const row of rows) {
    const amount = Number(row.amount) || 0;
    const key = row.key.replace(/^piece-\d+-/, '');
    if (key === 'gold-base-metal') out.gold += amount;
    else if (key.startsWith('stone-diamond')) out.diamond += amount;
    else if (key.startsWith('stone-')) out.colorstone += amount;
    else if (key === 'labour-charge') out.labour += amount;
    else if (key === 'wastage') out.wastage += amount;
    else out.otherCharges += amount;
    out.subTotal += amount;
    out.total += amount;
  }
  return out;
}

/**
 * The same breakdown with what the shop set on the scan review applied: the
 * discount as its own line, and the tax it ticked on its own line above it,
 * so the estimate reads Sub Total, Tax, Discount, Grand Total — the order
 * the GST invoice prints, ending on the same figure (owner, 5 Dec 2026).
 *
 * The tax is the review's own rupees, not a rate applied again here, so the
 * card, the estimate and the bill cannot disagree about it.
 *
 * A discount larger than the piece is worth takes it to nothing rather than
 * below it, and neither the tax nor the discount stacks: both replace
 * whatever was there.
 */
export function withDiscount(
  b: EstimateBreakdown,
  discount: number,
  tax = 0,
): EstimateBreakdown {
  const applied = Math.min(Math.max(0, Math.round(Number(discount) || 0)), b.subTotal);
  const charged = Math.max(0, Math.round(Number(tax) || 0));
  return { ...b, discount: applied, tax: charged, total: b.subTotal - applied + charged };
}

/** One piece of a cart on the Estimated Invoice: what it is, and its own figures. */
export interface EstimatePiece {
  name: string;
  code: string;
  breakdown: EstimateBreakdown;
}

/**
 * A cart's rows split back into the pieces they were built from, in the
 * cart's order (utils/cartInvoice prefixes every line with "piece-<n>-").
 * `pieces` names them, in that same order; a row whose piece is not named
 * still gets a card, numbered.
 *
 * This is how the cart's estimate shows a card per tag — its name, its code,
 * its own rows and its own Item MRP — rather than one card of sums, which
 * told the shop nothing about which tag cost what.
 */
export function estimatePieces(
  rows: readonly InvoiceLineItemRow[],
  pieces: readonly { name: string; code: string }[],
): EstimatePiece[] {
  const byPiece = new Map<number, InvoiceLineItemRow[]>();
  for (const row of rows) {
    const match = /^piece-(\d+)-/.exec(row.key);
    if (!match) continue;
    const index = Number(match[1]);
    const held = byPiece.get(index);
    if (held) held.push(row);
    else byPiece.set(index, [row]);
  }
  return [...byPiece.keys()]
    .sort((a, b) => a - b)
    .map((index) => ({
      name: pieces[index]?.name?.trim() || `Item ${index + 1}`,
      code: pieces[index]?.code?.trim() || '',
      breakdown: estimateBreakdown(byPiece.get(index) ?? []),
    }));
}

/** "₹44,438", Indian grouping, whole rupees. */
export function rupees(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

/** The rows shown, in the card's order; a zero line is left out except Gold and Labour. */
export function estimateRows(b: EstimateBreakdown): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [{ label: 'Gold Amount', value: rupees(b.gold) }];
  if (b.diamond > 0) rows.push({ label: 'Diamond Amount', value: rupees(b.diamond) });
  if (b.colorstone > 0) rows.push({ label: 'Colorstone Amount', value: rupees(b.colorstone) });
  rows.push({ label: 'Labour Amount', value: rupees(b.labour) });
  if (b.wastage > 0) rows.push({ label: 'Wastage Amount', value: rupees(b.wastage) });
  if (b.otherCharges > 0) rows.push({ label: 'Other Charges Total', value: rupees(b.otherCharges) });
  // Sub Total and Tax always print, the way the GST invoice prints them, so
  // the two sheets read alike even where the tax is nothing.
  rows.push({ label: 'Sub Total', value: rupees(b.subTotal) });
  rows.push({ label: 'Tax', value: rupees(b.tax) });
  if (b.discount > 0) rows.push({ label: 'Discount', value: `− ${rupees(b.discount)}` });
  return rows;
}

/** The breakdown as plain text, for WhatsApp and email. */
export function estimateText(
  b: EstimateBreakdown,
  title: string,
  piece?: { name: string; code: string },
): string {
  return [
    `MRP Breakdown — ${title}`,
    ...(piece ? [`Item Name: ${piece.name || '—'}`, `Item Code: ${piece.code || '—'}`] : []),
    ...estimateRows(b).map((row) => `${row.label}: ${row.value}`),
    `Grand Total: ${rupees(b.total)}`,
  ].join('\n');
}

/** A cart's estimate as plain text: every tag with its MRP, then the total. */
export function cartEstimateText(
  pieces: readonly EstimatePiece[],
  total: number,
  title: string,
): string {
  return [
    `Estimated Invoice — ${title}`,
    ...pieces.map(
      (piece, index) =>
        `${index + 1}. ${piece.name}${piece.code ? ` (${piece.code})` : ''}: ${rupees(piece.breakdown.total)}`,
    ),
    `Grand Total: ${rupees(total)}`,
  ].join('\n');
}

function esc(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}

interface EstimateHtmlOptions {
  title: string;
  shopName?: string;
  date?: Date;
  /** The piece named above the figures, as the card names it. */
  piece?: { name: string; code: string };
}

/** One card: its heading, the piece it names (if any), its rows, its total. */
function cardHtml(
  heading: string,
  b: EstimateBreakdown,
  finalLabel: string,
  piece?: { name: string; code: string },
): string {
  const identity = piece
    ? `<tr><td>Item Name</td><td class="v">${esc(piece.name)}</td></tr>` +
      `<tr class="id-last"><td>Item Code</td><td class="v">${esc(piece.code || '—')}</td></tr>`
    : '';
  const rows = estimateRows(b)
    .map((row) => `<tr><td>${esc(row.label)}</td><td class="v">${esc(row.value)}</td></tr>`)
    .join('');
  return `<div class="card"><h2>${esc(heading)}</h2><table>${identity}${rows}
      <tr class="total"><td>${esc(finalLabel)}</td><td class="v">${esc(rupees(b.total))}</td></tr></table></div>`;
}

/** The page every estimate PDF is: the shop, what it is of, the cards. */
function pageHtml(opts: EstimateHtmlOptions, cards: string): string {
  const date = (opts.date ?? new Date()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,Roboto,Arial,sans-serif;color:#1f1a14;margin:48px}
    h1{font-size:22px;margin:0 0 4px} .sub{color:#7a6f63;font-size:13px;margin-bottom:28px}
    .card{border:1px solid #eadfcc;border-radius:16px;padding:22px 24px;max-width:460px;break-inside:avoid}
    .card+.card{margin-top:14px} .card.grand{background:#faf5ec}
    .card h2{font-size:17px;margin:0 0 14px} table{width:100%;border-collapse:collapse;font-size:15px}
    td{padding:7px 0;color:#6b5f52} td.v{text-align:right;color:#1f1a14;font-weight:700}
    tr.id-last td{border-bottom:1px solid #eadfcc;padding-bottom:11px}
    tr.id-last+tr td{padding-top:11px}
    tr.total td{padding-top:16px;font-size:16px} tr.total td.v{font-size:24px;font-weight:800}
    .note{color:#7a6f63;font-size:12px;margin-top:18px}
  </style></head><body>
    <h1>Estimated Invoice</h1>
    <div class="sub">${esc(opts.shopName ? `${opts.shopName} · ` : '')}${esc(opts.title)} · ${esc(date)}</div>
    ${cards}
    <div class="note">An estimate, not a tax invoice.</div>
  </body></html>`;
}

/** A one-page PDF of the same card: the shop, the piece, the rows, the Grand Total. */
export function estimateHtml(b: EstimateBreakdown, opts: EstimateHtmlOptions): string {
  return pageHtml(opts, cardHtml('MRP Breakdown', b, 'Grand Total', opts.piece));
}

/** The cart's PDF: the card the screen shows for each tag, then the Grand Total. */
export function cartEstimateHtml(
  pieces: readonly EstimatePiece[],
  total: number,
  opts: EstimateHtmlOptions,
): string {
  const cards = pieces
    .map((piece, index) =>
      cardHtml(`Item ${index + 1}`, piece.breakdown, 'Item MRP', { name: piece.name, code: piece.code }),
    )
    .join('');
  const grand = `<div class="card grand"><table><tr class="total"><td>Grand Total</td>
      <td class="v">${esc(rupees(total))}</td></tr></table></div>`;
  return pageHtml(opts, cards + grand);
}
