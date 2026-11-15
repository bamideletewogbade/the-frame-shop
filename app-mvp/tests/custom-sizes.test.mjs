import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

// The custom framing price rules, run as the shop and the server run them.
function load(file) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('require', 'exports', js)(() => { throw new Error('no dependencies expected'); }, exports);
  return exports;
}
const cf = load('data/custom-frame.ts');

const sizes = [
  { id: 'a', width: 12, height: 16, framedMinor: { black: 1_500_000, white: 1_500_000, walnut: 0, gold: 2_000_000, ornate: 2_500_000 }, canvasMinor: 800_000, carrier: 'bike' },
  { id: 'b', width: 24, height: 36, framedMinor: { black: 4_500_000, white: 4_500_000, walnut: 5_000_000, gold: 5_500_000, ornate: 6_500_000 }, canvasMinor: 2_000_000, carrier: 'bike' },
  { id: 'c', width: 36, height: 48, framedMinor: { black: 9_000_000, white: 9_000_000, walnut: 9_500_000, gold: 10_000_000, ornate: 12_000_000 }, canvasMinor: 0, carrier: 'van' },
];
const table = { ...cf.DEFAULT_CUSTOM, mode: 'table', sizes, ownArtworkOffPct: 10 };
const choice = (patch) => ({ width: 12, height: 16, finishId: 'black', print: true, qty: 1, ...patch });

test('an exact list size uses its list price either way up', () => {
  for (const [width, height] of [[12, 16], [16, 12]]) {
    const price = cf.priceCustom(table, choice({ width, height }));
    assert.equal(price.ok, true);
    assert.equal(price.unitMinor, 1_500_000);
    assert.equal(price.upsized, false);
    assert.equal(price.size.id, 'a');
  }
});

test('a typed size is priced as the smallest list size it fits inside', () => {
  const price = cf.priceCustom(table, choice({ width: 20, height: 30 }));
  assert.equal(price.ok, true);
  assert.equal(price.size.id, 'b');
  assert.equal(price.upsized, true);
  // 13 x 40 fits neither 12 x 16 nor 24 x 36 (too long), so it goes to 36 x 48.
  assert.equal(cf.priceCustom(table, choice({ width: 13, height: 40 })).size.id, 'c');
});

test('bigger than the list sends the customer to WhatsApp', () => {
  const price = cf.priceCustom(table, choice({ width: 40, height: 60 }));
  assert.equal(price.ok, false);
  assert.match(price.error, /largest listed size is 36 x 48/);
});

test('a finish with no price at a size is refused, not priced at zero', () => {
  const price = cf.priceCustom(table, choice({ finishId: 'walnut' }));
  assert.equal(price.ok, false);
  assert.match(price.error, /Walnut is not made at 12 x 16/);
});

test('own artwork takes the shop discount, rounded up to ₦500; quantity multiplies', () => {
  const price = cf.priceCustom(table, choice({ width: 24, height: 36, print: false, qty: 2 }));
  assert.equal(price.unitMinor, 4_050_000);
  assert.equal(price.totalMinor, 8_100_000);
});

test('area mode is unchanged, and an empty table falls back to it', () => {
  const area = cf.priceCustom(cf.DEFAULT_CUSTOM, choice({ width: 24, height: 36 }));
  assert.equal(area.ok, true);
  assert.equal(area.size, null);
  const empty = cf.priceCustom({ ...table, sizes: [] }, choice({ width: 24, height: 36 }));
  assert.equal(empty.unitMinor, area.unitMinor);
});

test('the starting table reproduces the area prices exactly', () => {
  const start = cf.tableFromRates(cf.DEFAULT_CUSTOM);
  const switched = { ...cf.DEFAULT_CUSTOM, mode: 'table', sizes: start };
  for (const [width, height] of cf.CUSTOM_SIZES) {
    for (const finish of cf.DEFAULT_CUSTOM.finishes) {
      const before = cf.priceCustom(cf.DEFAULT_CUSTOM, choice({ width, height, finishId: finish.id }));
      const after = cf.priceCustom(switched, choice({ width, height, finishId: finish.id }));
      assert.equal(after.unitMinor, before.unitMinor, `${width}x${height} ${finish.id}`);
    }
  }
  assert.deepEqual(start.filter((s) => s.carrier === 'van').map(cf.sizeName), ['30 x 40', '36 x 48']);
});

test('offered sizes follow the list, smallest first', () => {
  assert.deepEqual(cf.offeredSizes({ ...table, sizes: [sizes[2], sizes[0]] }), [[12, 16], [36, 48]]);
  assert.deepEqual(cf.offeredSizes(cf.DEFAULT_CUSTOM), cf.CUSTOM_SIZES);
});

test('a pasted WhatsApp price list is read line by line', () => {
  const rows = cf.parsePriceList([
    'Good morning, here is the price list 👇',
    '12x16 - ₦15,000',
    '16 by 20 = 25k, canvas 12k',
    'A2 (16.5 x 23.4)  N 30000',
    '20" x 24": 40,000 / 18,000',
    '24 X 36 ₦45000',
    'Delivery is extra',
  ].join('\n'));
  assert.deepEqual(rows.map(({ width, height, prices }) => [width, height, prices]), [
    [12, 16, [15000]],
    [16, 20, [25000, 12000]],
    [16.5, 23.4, [30000]],
    [20, 24, [40000, 18000]],
    [24, 36, [45000]],
  ]);
});

test('canvas print only is priced from the canvas column, at canvas sizes only', () => {
  const exact = cf.priceCustom(table, choice({ canvas: true, finishId: '' }));
  assert.equal(exact.ok, true);
  assert.equal(exact.unitMinor, 800_000);
  assert.equal(exact.finish.name, 'Canvas print');
  // 30 x 40 is not a canvas size; 36 x 48 has no canvas price, so it is too big.
  const large = cf.priceCustom(table, choice({ canvas: true, width: 30, height: 40 }));
  assert.equal(large.ok, false);
  assert.match(large.error, /largest canvas print is 24 x 36/);
  // In between: the next canvas size up, and no own-artwork discount.
  const between = cf.priceCustom(table, choice({ canvas: true, print: false, width: 20, height: 30, qty: 3 }));
  assert.equal(between.size.id, 'b');
  assert.equal(between.upsized, true);
  assert.equal(between.totalMinor, 6_000_000);
  assert.deepEqual(cf.offeredSizes(table, true), [[12, 16], [24, 36]]);
  assert.equal(cf.sellsCanvas(table), true);
});

test('no canvas prices, or area mode: canvas is not sold online', () => {
  assert.equal(cf.sellsCanvas(cf.DEFAULT_CUSTOM), false);
  const price = cf.priceCustom(cf.DEFAULT_CUSTOM, choice({ canvas: true }));
  assert.equal(price.ok, false);
  assert.match(price.error, /WhatsApp/);
  assert.equal(cf.customLabel({ width: 12, height: 16, print: true, canvas: true }), '12 x 16 in, canvas print only, unframed');
});
