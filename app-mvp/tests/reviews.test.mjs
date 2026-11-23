import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

// Review rules that need no database: names, ratings and the average.
const source = readFileSync(new URL('../data/reviews.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const r = {};
new Function('require', 'exports', js)(() => ({}), r);

test('the name shown is the first name and the area, tidied', () => {
  assert.equal(r.displayName('bamidele tewogbade', 'Ibadan'), 'Bamidele, Ibadan');
  assert.equal(r.displayName('TOLU ADE', 'Lekki Phase 1, Lagos'), 'Tolu, Lekki Phase 1');
  assert.equal(r.displayName('Amaka', ''), 'Amaka');
  assert.equal(r.displayName('   ', ''), 'A customer');
});

test('only whole ratings from 1 to 5 count', () => {
  assert.equal(r.cleanRating('5'), 5);
  assert.equal(r.cleanRating(1), 1);
  for (const bad of ['0', '6', '4.5', '', 'abc', null, undefined]) assert.equal(r.cleanRating(bad), null);
});

test('the average is to one decimal, and there is none without reviews', () => {
  assert.equal(r.summarise([]), null);
  assert.deepEqual(r.summarise([{ rating: 5 }, { rating: 4 }, { rating: 4 }]), { count: 3, average: 4.3 });
});
