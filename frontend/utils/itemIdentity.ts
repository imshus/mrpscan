import type { ScanItemData } from '@/types/scanner';

/**
 * How a scanned piece is identified on screen and on the invoice.
 *
 * The name is what Masters -> Item Code gives: when one of the tag's numbers
 * matches a saved code, that row's name; without a match, empty. The number
 * is the matched code, else the number the tag was printed with, so the Item
 * Code shows even when there is no Item Name (owner, 5 Dec 2026; it used to
 * stay blank without a match).
 */
export interface ItemIdentity {
  name: string;
  number: string;
}

export function resolveItemIdentity(scanData: ScanItemData): ItemIdentity {
  return {
    name: scanData.itemName?.trim() || '',
    number: scanData.itemCode?.trim() || scanData.sku?.trim() || '',
  };
}

/** One line pairing the two, for the invoice. Empty when neither is known. */
export function formatItemIdentity(identity: ItemIdentity): string {
  if (identity.name && identity.number) return `${identity.name} · ${identity.number}`;
  return identity.name || identity.number || '';
}

/**
 * The code a priced or saved piece is shown by: the shop's matched item code,
 * else the number the tag was printed with. Empty when neither is known.
 */
export function displayItemCode(scanData: Pick<ScanItemData, 'itemCode' | 'sku'> | undefined): string {
  return scanData?.itemCode?.trim() || scanData?.sku?.trim() || '';
}
