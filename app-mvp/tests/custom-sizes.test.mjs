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
// The five finishes these cases were written against, priced by area.
const area = {
  ...cf.DEFAULT_CUSTOM, mode: 'area', sizes: [],
  finishes: [
    { id: 'black', name: 'Slim black', rateMinor: 3_200 }, { id: 'white', name: 'Slim white', rateMinor: 3_200 },
    { id: 'walnut', name: 'Walnut', rateMinor: 3_800 }, { id: 'gold', name: 'Brushed gold', rateMinor: 4_400 },
    { id: 'ornate', name: 'Ornate gold', rateMinor: 5_600 },
  ],
};
const table = { ...area, mode: 'table', sizes, ownArtworkOffPct: 10 };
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
  const byArea = cf.priceCustom(area, choice({ width: 24, height: 36 }));
  assert.equal(byArea.ok, true);
  assert.equal(byArea.size, null);
  const empty = cf.priceCustom({ ...table, sizes: [] }, choice({ width: 24, height: 36 }));
  assert.equal(empty.unitMinor, byArea.unitMinor);
});

test('the starting table reproduces the area prices exactly', () => {
  const start = cf.tableFromRates(area);
  const switched = { ...area, mode: 'table', sizes: start };
  for (const [width, height] of cf.CUSTOM_SIZES) {
    for (const finish of area.finishes) {
      const before = cf.priceCustom(area, choice({ width, height, finishId: finish.id }));
      const after = cf.priceCustom(switched, choice({ width, height, finishId: finish.id }));
      assert.equal(after.unitMinor, before.unitMinor, `${width}x${height} ${finish.id}`);
    }
  }
  assert.deepEqual(start.filter((s) => s.carrier === 'van').map(cf.sizeName), ['30 x 40', '36 x 48']);
});

test('offered sizes follow the list, smallest first', () => {
  assert.deepEqual(cf.offeredSizes({ ...table, sizes: [sizes[2], sizes[0]] }), [[12, 16], [36, 48]]);
  assert.deepEqual(cf.offeredSizes(area), cf.CUSTOM_SIZES);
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
  assert.equal(cf.sellsCanvas(area), false);
  const price = cf.priceCustom(area, choice({ canvas: true }));
  assert.equal(price.ok, false);
  assert.match(price.error, /WhatsApp/);
  assert.equal(cf.customLabel({ width: 12, height: 16, print: true, canvas: true }), '12 x 16 in, canvas print only, unframed');
});

test('the shop starts on its printed price list, one price in every colour', () => {
  const shop = cf.DEFAULT_CUSTOM;
  assert.equal(shop.mode, 'table');
  assert.equal(shop.sizes.length, 27);
  assert.deepEqual(shop.finishes.map((finish) => finish.name), ['Black', 'White', 'Gold', 'Brown']);
  const listed = [[12, 16, 12_000], [24, 36, 40_000], [30, 40, 50_000], [36, 48, 70_000], [42, 90, 140_000], [16, 16, 15_000], [30, 70, 85_000]];
  for (const [width, height, naira] of listed) {
    for (const finish of shop.finishes) {
      const price = cf.priceCustom(shop, choice({ width, height, finishId: finish.id }));
      assert.equal(price.unitMinor, naira * 100, `${width}x${height} ${finish.id}`);
      assert.equal(price.upsized, false);
    }
  }
  // 5 x 7 is off the list (bulk only); anything past 42 x 90 goes to WhatsApp.
  assert.equal(cf.priceCustom(shop, choice({ width: 5, height: 7 })).ok, false);
  assert.equal(cf.priceCustom(shop, choice({ width: 48, height: 96 })).ok, false);
  // Rows made for the finishes a shop already has carry a price for each of them.
  assert.deepEqual(cf.shopPriceList(['walnut', 'ornate'])[0].framedMinor, { walnut: 1_200_000, ornate: 1_200_000 });
});

test('custom delivery adds its extra to the area fee while preserving bike, van and pickup', () => {
  const pricing = { deliveryMethods: [{ id: 'car', name: 'Car', extraMinor: 300000 }] };
  const zone = { feeMinor: 200000, vanExtraMinor: 500000 };
  assert.equal(cf.framingDeliveryFee(zone, 'car', pricing), 500000);
  assert.equal(cf.framingDeliveryFee(zone, 'bike', pricing), 200000);
  assert.equal(cf.framingDeliveryFee(zone, 'van', pricing), 700000);
  assert.equal(cf.framingDeliveryFee(null, 'car', pricing), 0);
  assert.equal(cf.framingDeliveryFee(zone, 'bike', {}), 200000);
  assert.throws(() => cf.framingDeliveryFee(zone, 'missing', pricing), /unavailable/);
});

test('delivery method validation rejects invalid charges, duplicates and orphaned assignments', () => {
  const method = { id: 'car', name: 'Car', extraMinor: 300000 };
  assert.equal(cf.deliveryMethodsProblem({ deliveryMethods: [method], sizes: [{ carrier: 'car' }] }), '');
  for (const extraMinor of [-1, NaN, Infinity, 0.5, 100000001, '300000']) {
    assert.match(cf.deliveryMethodsProblem({ deliveryMethods: [{ ...method, extraMinor }] }), /charges/);
  }
  assert.match(cf.deliveryMethodsProblem({ deliveryMethods: [method, method] }), /unique/);
  assert.match(cf.deliveryMethodsProblem({ deliveryMethods: [{ ...method, name: ' Bike ' }] }), /different name/);
  assert.match(cf.deliveryMethodsProblem({ deliveryMethods: [], sizes: [{ carrier: 'car' }] }), /missing/);
  assert.equal(cf.deliveryMethodsProblem({ sizes: [{ carrier: 'van' }] }), '');
});


test('Car starts at the area fee and managed defaults can be renamed, repriced or removed', () => {
  const defaults = cf.framingDeliveryMethods({});
  assert.deepEqual(defaults.map(method => method.name), ['Bike', 'Van', 'Car']);
  assert.equal(cf.framingDeliveryFee({feeMinor:200000,vanExtraMinor:500000}, 'car', {}), 200000);
  const managed = { deliveryMethodsManaged: true, deliveryMethods: [{id:'bike',name:'Motorbike',extraMinor:100000}] };
  assert.deepEqual(cf.framingDeliveryMethods(managed).map(method=>method.name), ['Motorbike']);
  assert.equal(cf.framingDeliveryFee({feeMinor:200000,vanExtraMinor:500000}, 'bike', managed),300000);
  assert.equal(cf.defaultFramingCarrier(managed,true),'bike');
  assert.equal(cf.deliveryMethodsProblem({...managed,sizes:[{carrier:'bike'}]}),'');
  assert.match(cf.deliveryMethodsProblem({deliveryMethodsManaged:true,deliveryMethods:[]}),/Keep/);
  assert.equal(cf.framingDeliveryMethods({deliveryMethods:[{id:'existing-car',name:'Car',extraMinor:100000}]}).filter(method=>method.name==='Car').length,1);
});

test('van area pricing remains editable and optional', () => {
 const zone={feeMinor:200000,vanExtraMinor:500000};
 const pricing={deliveryMethodsManaged:true,deliveryMethods:[{id:'van',name:'Van',extraMinor:100000,useVanRates:true}]};
 assert.equal(cf.framingDeliveryFee(zone,'van',pricing),800000);
 pricing.deliveryMethods[0].useVanRates=false;
 assert.equal(cf.framingDeliveryFee(zone,'van',pricing),300000);
});
