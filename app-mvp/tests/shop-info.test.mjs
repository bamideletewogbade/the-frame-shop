import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

// Loads the app's TypeScript modules the way the other tests do: transpiled, with @/ resolved to the app root.
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  cache.set(file, exports);
  new Function('require', 'exports', js)((name) => {
    if (name.startsWith('@/')) return load(`${name.slice(2)}.ts`);
    throw Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

const { DEFAULT_SETTINGS } = load('data/settings.ts');
const info = load('data/shop-info.ts');
const seo = load('lib/seo.ts');

test('the FAQ quotes the saved price list, not placeholder canvas prices', () => {
  const faq = info.shopFaq(DEFAULT_SETTINGS);
  const cost = faq.find((item) => item.q === 'How much does framing cost?').a;
  assert.match(cost, /from ₦12,000 for 12 x 16 inches to ₦140,000 for 42 x 90 inches/);
  assert.match(cost, /For example, ₦15,000 for 16 x 20, ₦40,000 for 24 x 36 and ₦70,000 for 36 x 48 inches\./);
  assert.doesNotMatch(cost, /canvas/i);
});

test('the FAQ follows the settings: address, hours, delivery times and making time', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    business: { ...DEFAULT_SETTINGS.business, address: '1 Test Road, Ikeja, Lagos', hours: 'Every day, 8am to 8pm' },
    delivery: { ...DEFAULT_SETTINGS.delivery, lagosMin: 2, lagosMax: 3 },
    custom: { ...DEFAULT_SETTINGS.custom, leadDays: 4 },
  };
  const text = info.shopFaq(settings).map((item) => item.a).join(' ');
  assert.match(text, /1 Test Road, Ikeja, Lagos/);
  assert.match(text, /Every day, 8am to 8pm\. You can collect/);
  assert.match(text, /in 2 to 3 working days/);
  assert.match(text, /takes 4 working days/);
  assert.match(info.shopFaq(DEFAULT_SETTINGS).map((item) => item.a).join(' '), /Monday to Saturday, 9am to 6pm\. Closed on Sunday\./);
});

test('the Google profile is only taken from a Google review link', () => {
  assert.equal(info.googleProfileUrl(''), '');
  assert.equal(info.googleProfileUrl('https://g.page/r/CabcDEF123_-/review'), 'https://g.page/r/CabcDEF123_-');
  assert.equal(info.googleProfileUrl('https://search.google.com/local/writereview?placeid=ChIJabc123'), 'https://www.google.com/maps/place/?q=place_id:ChIJabc123');
  assert.equal(info.googleProfileUrl('https://example.com/r/abc/review'), '');
});

test('store schema: hours, areas, description, and the Google profile only when known', () => {
  const plain = seo.storeSchema(DEFAULT_SETTINGS.business);
  assert.equal(plain['@type'], 'Store');
  assert.deepEqual(plain.openingHoursSpecification, [{
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day) => `https://schema.org/${day}`),
    opens: '09:00',
    closes: '18:00',
  }]);
  assert.deepEqual(plain.areaServed.map((area) => `${area['@type']}:${area.name}`), ['State:Lagos State', 'State:Ogun State', 'State:Oyo State', 'City:Abuja', 'Country:Nigeria']);
  assert.ok(plain.description.length > 40);
  assert.equal(plain.geo, undefined);
  assert.equal(plain.hasMap, undefined);
  assert.deepEqual(plain.sameAs, ['https://www.instagram.com/theframe_shop/']);
  assert.equal(plain.address.streetAddress, '60 Shipeolu Street, Palmgrove');

  const withGoogle = seo.storeSchema({ ...DEFAULT_SETTINGS.business, googleReviewUrl: 'https://g.page/r/Cabc/review' });
  assert.equal(withGoogle.hasMap, 'https://g.page/r/Cabc');
  assert.deepEqual(withGoogle.sameAs, ['https://www.instagram.com/theframe_shop/', 'https://g.page/r/Cabc']);
});

test('FAQPage schema has one Question with an Answer per FAQ entry', () => {
  const faq = info.shopFaq(DEFAULT_SETTINGS);
  const schema = JSON.parse(seo.jsonLd(seo.faqSchema(faq)));
  assert.equal(schema['@context'], 'https://schema.org');
  assert.equal(schema['@type'], 'FAQPage');
  assert.equal(schema.mainEntity.length, faq.length);
  for (const entry of schema.mainEntity) {
    assert.equal(entry['@type'], 'Question');
    assert.ok(entry.name.endsWith('?'));
    assert.equal(entry.acceptedAnswer['@type'], 'Answer');
    assert.ok(entry.acceptedAnswer.text.length > 20);
  }
});

test('llms.txt is markdown with the key facts and absolute page links', () => {
  const text = info.llmsTxt(DEFAULT_SETTINGS, 'https://theframestore.com.ng');
  assert.match(text, /^# The Frame Shop\n\n> /);
  assert.match(text, /60 Shipeolu Street, Palmgrove, Lagos/);
  assert.match(text, /\+234 816 857 2880/);
  assert.match(text, /\[Questions and answers\]\(https:\/\/theframestore\.com\.ng\/faq\)/);
  assert.match(text, /\[Custom framing\]\(https:\/\/theframestore\.com\.ng\/custom\)/);
  assert.doesNotMatch(text, /Google Business Profile/);
});
