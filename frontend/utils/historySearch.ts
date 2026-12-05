/**
 * Settings → History's search, as plain logic with no imports (node loads
 * this very file in utils/__tests__/historySearch.test.mjs).
 *
 * Every list the shop may open — tags scanned, wishlist adds, estimates sent,
 * carts billed —
 * goes into one list, newest first. Each row names what it is ("20K Gold
 * Earrings", "Cart · 2 items"), which list it came from ("Tag history"), and
 * when ("2 Dec, 12:45 pm"). Typing keeps the rows whose name, tag code,
 * invoice number or pieces hold every word typed (owner, 5 Dec 2026).
 */

export type HistorySearchKind = 'scan' | 'wishlist' | 'estimate' | 'cart';

export interface HistorySearchRow {
  key: string;
  kind: HistorySearchKind;
  /** What tapping opens: the scan id, the wishlist entry id, the invoice id. */
  id: string;
  title: string;
  /** The list it came from, printed beside the title. */
  label: string;
  /** "2 Dec, 12:45 pm"; empty when the date is unreadable. */
  when: string;
  /** Milliseconds since 1970, for the order; 0 when unknown. */
  at: number;
  /** Lower-case text the search reads. */
  haystack: string;
}

export const HISTORY_SEARCH_LABELS: Record<HistorySearchKind, string> = {
  scan: 'Tag history',
  wishlist: 'Wishlist history',
  estimate: 'Estimates',
  cart: 'Cart History',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Rec = Record<string, unknown>;

function asRecord(value: unknown): Rec | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : null;
}

function text(record: Rec, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
}

function timeOf(value: unknown): number {
  if (typeof value !== 'string' && typeof value !== 'number') return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/** "2 Dec, 12:45 pm", in the phone's time; empty for 0. */
export function formatSearchWhen(at: number): string {
  if (!at) return '';
  const date = new Date(at);
  const hours = date.getHours();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getDate()} ${MONTHS[date.getMonth()]}, ${hour12}:${minutes} ${hours < 12 ? 'am' : 'pm'}`;
}

function row(kind: HistorySearchKind, key: string, id: string, title: string, at: number, extra: string[]): HistorySearchRow {
  const label = HISTORY_SEARCH_LABELS[kind];
  return {
    key: `${kind}:${key}`,
    kind,
    id,
    title,
    label,
    when: formatSearchWhen(at),
    at,
    haystack: [title, label, ...extra].join(' ').toLowerCase(),
  };
}

/**
 * The three lists' raw entries (GET /history/scans, /wishlist, /checkouts) as
 * one list, newest first. Entries with nothing to open are left out.
 */
export function buildHistorySearchRows(lists: {
  scans?: readonly unknown[];
  wishlist?: readonly unknown[];
  estimates?: readonly unknown[];
  checkouts?: readonly unknown[];
}): HistorySearchRow[] {
  const rows: HistorySearchRow[] = [];

  for (const raw of lists.scans ?? []) {
    const item = asRecord(raw);
    const id = item ? text(item, 'scanId') : '';
    if (!item || !id) continue;
    rows.push(row('scan', text(item, 'id') || id, id, text(item, 'itemName') || 'Tag scan', timeOf(item.createdAt), [
      text(item, 'tagCode'),
    ]));
  }

  for (const raw of lists.wishlist ?? []) {
    const item = asRecord(raw);
    const id = item ? text(item, 'id') : '';
    if (!item || !id) continue;
    rows.push(row('wishlist', id, id, text(item, 'itemName') || 'Wishlist item', timeOf(item.createdAt), [
      text(item, 'tagCode'),
    ]));
  }

  for (const raw of lists.estimates ?? []) {
    const item = asRecord(raw);
    const id = item ? text(item, 'id') : '';
    if (!item || !id) continue;
    const count = Number(item.pieceCount);
    const isCart = !text(item, 'scanId') && Number.isInteger(count) && count > 1;
    const title = isCart ? `Cart · ${count} items` : text(item, 'itemName') || 'Estimate';
    rows.push(row('estimate', id, id, title, timeOf(item.createdAt), [text(item, 'tagCode')]));
  }

  for (const raw of lists.checkouts ?? []) {
    const invoice = asRecord(raw);
    const id = invoice ? text(invoice, 'id') : '';
    if (!invoice || !id) continue;
    const pieces = Array.isArray(invoice.pieces) ? invoice.pieces.map(asRecord).filter((p): p is Rec => p !== null) : [];
    const counted = Number(invoice.pieceCount);
    const count = Number.isInteger(counted) && counted > 0 ? counted : pieces.length;
    const title = count > 0 ? `Cart · ${count} ${count === 1 ? 'item' : 'items'}` : 'Cart';
    rows.push(row('cart', id, id, title, timeOf(invoice.createdAt), [
      text(invoice, 'invoiceNumber'),
      ...pieces.flatMap((piece) => [text(piece, 'itemName'), text(piece, 'tagCode')]),
    ]));
  }

  return rows.sort((a, b) => b.at - a.at);
}

/** The rows holding every word of `query` (any case); all of them for an empty query. */
export function filterHistorySearch(rows: readonly HistorySearchRow[], query: string): HistorySearchRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((entry) => words.every((word) => entry.haystack.includes(word)));
}
