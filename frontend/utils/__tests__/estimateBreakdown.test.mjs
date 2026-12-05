/**
 * The Estimated Invoice is the GST invoice's own lines, grouped: its rows add
 * up to the invoice subtotal, for one scan and for a cart, and the text and
 * the PDF carry exactly the figures the card shows.
 *
 * Run with:  node --test utils/__tests__/estimateBreakdown.test.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { estimateBreakdown, estimateText, estimateHtml, estimateRows, withDiscount } = await import(
  pathToFileURL(path.join(ROOT, 'utils', 'estimateBreakdown.ts')).href
);

const line = (key, amount) => ({ key, description: key, note: '', qty: 1, qtyUnit: '', price: amount, amount });

test('one scan: each line goes to its row, and the total is the invoice subtotal', () => {
  const rows = [
    line('gold-base-metal', 44438), line('stone-diamond-0', 10800), line('stone-colorstone-1', 200),
    line('labour-charge', 4480), line('wastage', 3881), line('other-charge-a', 300),
  ];
  const b = estimateBreakdown(rows);
  assert.deepEqual(b, { gold: 44438, diamond: 10800, colorstone: 200, labour: 4480, wastage: 3881, otherCharges: 300, subTotal: 64099, tax: 0, discount: 0, total: 64099 });
  assert.equal(b.total, rows.reduce((s, r) => s + r.amount, 0));
});

test('a cart: lines of every piece are summed by kind', () => {
  const rows = [
    line('piece-0-gold-base-metal', 40000), line('piece-0-labour-charge', 4000),
    line('piece-1-gold-base-metal', 30000), line('piece-1-wastage', 2500), line('piece-1-labour-charge', 3000),
  ];
  const b = estimateBreakdown(rows);
  assert.equal(b.gold, 70000);
  assert.equal(b.labour, 7000);
  assert.equal(b.wastage, 2500);
  assert.equal(b.total, 79500);
});

test('the text and the PDF carry the card\'s rows and Grand Total', () => {
  const b = estimateBreakdown([line('gold-base-metal', 44438), line('labour-charge', 4480), line('wastage', 3881)]);
  // Sub Total and Tax always print, the way the GST invoice prints them,
  // even where the shop ticked no tax (owner, 5 Dec 2026).
  assert.deepEqual(estimateRows(b).map((r) => r.label),
    ['Gold Amount', 'Labour Amount', 'Wastage Amount', 'Sub Total', 'Tax']);
  const text = estimateText(b, '22K Gold Chain · TAG-30145');
  assert.match(text, /Gold Amount: ₹44,438/);
  assert.match(text, /Sub Total: ₹52,799/);
  assert.match(text, /Tax: ₹0/);
  assert.match(text, /Grand Total: ₹52,799/);
  const html = estimateHtml(b, { title: '22K Gold Chain · TAG-30145', shopName: 'Garg Jewellers' });
  for (const v of ['₹44,438', '₹4,480', '₹3,881', '₹52,799', 'Garg Jewellers']) assert.ok(html.includes(v), v);
});

// ---- A cart: a card per tag, then the Grand Total (owner, 1 Dec 2026).

const { estimatePieces, cartEstimateText, cartEstimateHtml } = await import(
  pathToFileURL(path.join(ROOT, 'utils', 'estimateBreakdown.ts')).href
);

const CART_ROWS = [
  line('piece-0-gold-base-metal', 40000), line('piece-0-labour-charge', 4000),
  line('piece-1-gold-base-metal', 30000), line('piece-1-wastage', 2500),
  line('piece-1-labour-charge', 3000), line('piece-1-stone-diamond-0', 9000),
];
const CART_NAMES = [
  { name: '22K Gold Chain', code: 'TAG-30145' },
  { name: 'Diamond Ring', code: 'PK-1042' },
];

test('a cart: every tag keeps its own figures, in the cart\'s order', () => {
  const pieces = estimatePieces(CART_ROWS, CART_NAMES);
  assert.equal(pieces.length, 2);
  assert.deepEqual(pieces.map((p) => p.name), ['22K Gold Chain', 'Diamond Ring']);
  assert.deepEqual(pieces.map((p) => p.code), ['TAG-30145', 'PK-1042']);
  assert.equal(pieces[0].breakdown.total, 44000);
  assert.equal(pieces[1].breakdown.diamond, 9000);
  assert.equal(pieces[1].breakdown.total, 44500);
  // The tags' MRPs are the invoice's subtotal: nothing is lost or counted twice.
  assert.equal(
    pieces.reduce((sum, p) => sum + p.breakdown.total, 0),
    estimateBreakdown(CART_ROWS).total,
  );
});

test('a tag the cart did not name still gets its own numbered card', () => {
  const pieces = estimatePieces(CART_ROWS, [CART_NAMES[0]]);
  assert.equal(pieces[1].name, 'Item 2');
  assert.equal(pieces[1].code, '');
});

test('lines of no piece at all leave the cart without cards, not with wrong ones', () => {
  assert.deepEqual(estimatePieces([line('gold-base-metal', 100)], CART_NAMES), []);
});

test('the cart\'s text and PDF carry each tag and the Grand Total', () => {
  const pieces = estimatePieces(CART_ROWS, CART_NAMES);
  const total = estimateBreakdown(CART_ROWS).total;
  const text = cartEstimateText(pieces, total, 'Cart · 2 pieces');
  assert.match(text, /1\. 22K Gold Chain \(TAG-30145\): ₹44,000/);
  assert.match(text, /2\. Diamond Ring \(PK-1042\): ₹44,500/);
  assert.match(text, /Grand Total: ₹88,500/);
  const html = cartEstimateHtml(pieces, total, { title: 'Cart · 2 pieces', shopName: 'Garg Jewellers' });
  for (const v of ['Item 1', 'Item 2', 'TAG-30145', 'PK-1042', 'Item MRP', '₹44,000', '₹44,500', 'Grand Total', '₹88,500'])
    assert.ok(html.includes(v), v);
});

// ---- One scan: the card names the tag too (owner, 1 Dec 2026).

test('a single scan names its tag in the text and the PDF', () => {
  const b = estimateBreakdown([line('gold-base-metal', 58685), line('labour-charge', 7000), line('wastage', 5609)]);
  const piece = { name: '22K Gold Necklace', code: 'TAG-10432' };
  const text = estimateText(b, '22K Gold Necklace · TAG-10432', piece);
  assert.match(text, /Item Name: 22K Gold Necklace/);
  assert.match(text, /Item Code: TAG-10432/);
  assert.match(text, /Grand Total: ₹71,294/);
  const html = estimateHtml(b, { title: 'x', piece });
  assert.ok(html.includes('TAG-10432'), 'code in the PDF');
  // A scan whose tag matched nothing still prints its figures, and no rows
  // for a name and a code it does not have.
  assert.ok(!estimateText(b, 'x').includes('Item Name'));
  assert.ok(!estimateHtml(b, { title: 'x' }).includes('Item Code'));
});

test('a discount: its own row under the tax, and the Grand Total is net of it', () => {
  const b = withDiscount(estimateBreakdown([line('gold-base-metal', 40000), line('labour-charge', 4000)]), 500);
  assert.equal(b.discount, 500);
  assert.equal(b.subTotal, 44000);
  assert.equal(b.total, 43500);
  const rows = estimateRows(b);
  assert.deepEqual(rows.slice(-3), [
    { label: 'Sub Total', value: '₹44,000' },
    { label: 'Tax', value: '₹0' },
    { label: 'Discount', value: '− ₹500' },
  ]);
  assert.ok(estimateText(b, 'LR110785').includes('Discount: − ₹500\nGrand Total: ₹43,500'));
  assert.match(estimateHtml(b, { title: 'LR110785' }), /<td>Discount<\/td><td class="v">− ₹500<\/td>/);
});

test('the tax the shop ticked is its own row, and the Grand Total carries it', () => {
  // The owner's case 4: 1,60,000 of charges, 4,800 of tax, 800 off.
  const charges = estimateBreakdown([
    line('gold-base-metal', 100000), line('stone-diamond-0', 50000), line('labour-charge', 10000),
  ]);
  const b = withDiscount(charges, 800, 4800);
  assert.equal(b.subTotal, 160000);
  assert.equal(b.tax, 4800);
  assert.equal(b.discount, 800);
  assert.equal(b.total, 164000);
  assert.deepEqual(estimateRows(b).slice(-3), [
    { label: 'Sub Total', value: '₹1,60,000' },
    { label: 'Tax', value: '₹4,800' },
    { label: 'Discount', value: '− ₹800' },
  ]);
  assert.match(estimateText(b, 'TAG-1'), /Grand Total: ₹1,64,000/);

  // Neither stacks: applying again replaces what was there.
  const again = withDiscount(b, 0, 0);
  assert.equal(again.tax, 0);
  assert.equal(again.discount, 0);
  assert.equal(again.total, 160000);
});

test('a discount is replaced, never stacked, and cannot go below nothing', () => {
  const once = withDiscount(estimateBreakdown([line('gold-base-metal', 10000)]), 2000);
  assert.equal(withDiscount(once, 3000).total, 7000);
  assert.equal(withDiscount(once, 99999).total, 0);
  assert.equal(withDiscount(once, 0).total, 10000);
  assert.equal(withDiscount(once, -5).discount, 0);
});
