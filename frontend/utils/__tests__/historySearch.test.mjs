/**
 * Pins Settings → History's search (utils/historySearch.ts): the three lists
 * as one, newest first, each row labelled with its list, and typing keeps the
 * rows holding every word typed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { buildHistorySearchRows, filterHistorySearch, formatSearchWhen } from '../historySearch.ts';

const lists = {
  scans: [
    { id: 's1', scanId: 'scan-1', itemName: '20K Gold Earrings', tagCode: 'ER-101', createdAt: '2026-12-02T07:15:00.000Z' },
    { id: 's2', scanId: 'scan-2', itemName: 'Diamond Ring', tagCode: 'DR-7', createdAt: '2026-11-30T09:30:00.000Z' },
    { id: 's3', scanId: '', itemName: 'No id', createdAt: '2026-12-03T09:30:00.000Z' },
  ],
  wishlist: [{ id: 'w1', itemName: 'Gold Chain', tagCode: 'GC-1', createdAt: '2026-12-01T05:00:00.000Z' }],
  estimates: [{ id: 'e1', scanId: 'scan-1', itemName: '20K Gold Earrings', tagCode: 'ER-101', pieceCount: 1, total: 164800, createdAt: '2026-11-27T09:29:00.000Z' }],
  checkouts: [
    {
      id: 'inv-1',
      invoiceNumber: 'MRP/25/0042',
      pieceCount: 2,
      pieces: [{ itemName: 'Diamond Ring', tagCode: 'DR-7' }, { itemName: 'Bangle', tagCode: 'BG-2' }],
      createdAt: '2026-10-17T10:00:00.000Z',
    },
  ],
};

test('the three lists become one, newest first, each labelled with its list', () => {
  const rows = buildHistorySearchRows(lists);
  assert.deepEqual(rows.map((r) => r.title), ['20K Gold Earrings', 'Gold Chain', 'Diamond Ring', '20K Gold Earrings', 'Cart · 2 items']);
  assert.deepEqual(rows.map((r) => r.label), ['Tag history', 'Wishlist history', 'Tag history', 'Estimates', 'Cart History']);
  assert.deepEqual(rows.map((r) => r.id), ['scan-1', 'w1', 'scan-2', 'e1', 'inv-1']);
});

test('typing keeps the rows holding every word, in any case, by name, code, invoice or piece', () => {
  const rows = buildHistorySearchRows(lists);
  assert.deepEqual(filterHistorySearch(rows, 'gold').map((r) => r.kind), ['scan', 'wishlist', 'estimate']);
  assert.deepEqual(filterHistorySearch(rows, 'estimates').map((r) => r.id), ['e1']);
  assert.deepEqual(filterHistorySearch(rows, 'DIAMOND ring').map((r) => r.kind), ['scan', 'cart']);
  assert.deepEqual(filterHistorySearch(rows, 'bg-2').map((r) => r.id), ['inv-1']);
  assert.deepEqual(filterHistorySearch(rows, '0042').map((r) => r.id), ['inv-1']);
  assert.deepEqual(filterHistorySearch(rows, 'wishlist').map((r) => r.id), ['w1']);
  assert.equal(filterHistorySearch(rows, '').length, 5);
  assert.equal(filterHistorySearch(rows, 'platinum').length, 0);
});

test('the date reads "2 Dec, 12:45 pm" and an unknown one is empty', () => {
  const at = new Date(2026, 11, 2, 12, 45).getTime();
  assert.equal(formatSearchWhen(at), '2 Dec, 12:45 pm');
  assert.equal(formatSearchWhen(new Date(2026, 10, 30, 0, 5).getTime()), '30 Nov, 12:05 am');
  assert.equal(formatSearchWhen(0), '');
});
