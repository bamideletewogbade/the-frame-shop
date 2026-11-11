import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

// Execute production modules with database and gateway boundaries replaced.
// No network requests or payment attempts leave this test process.
function load(file, dependencies = {}) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('require', 'exports', js)((name) => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  }, exports);
  return exports;
}
const store = load('data/admin-store.ts');
function paymentFixture(patch = {}, configured = true) {
  const order = { id: 'order-1', reference: 'TFS-1', status: 'new', paidMinor: 0, deliveryMinor: 800000, items: [{ unitMinor: 1700000, qty: 2 }], ...patch };
  const calls = [];
  const payments = load('lib/online-payments.ts', {
    '@/lib/db': { db: () => async (parts) => {
      assert.ok(!parts.join('').includes('deposit_pct'), 'Legacy quote rates must not determine payment amounts');
      return [{email:'customer@example.test'}];
    } },
    '@/lib/repo': { findOrder: async () => order },
    '@/lib/paystack': { paystackConfigured: () => configured, initialize: async (input) => { calls.push(input); return {authorizationUrl:'https://checkout.paystack.com/test'}; } },
    '@/data/admin-store': store,
  });
  return { ...payments, calls };
}
const request = {orderId:'order-1',email:'customer@example.test',origin:'http://localhost:3100'};

test('new orders require the full server-calculated total including delivery', async () => {
  const f = paymentFixture();
  const result = await f.startPayment({...request, choice:'deposit', amountMinor:1});
  assert.equal(result.ok,true);
  assert.equal(f.calls[0].amountMinor,4200000);
  assert.equal(f.calls[0].metadata.choice,'full');
});
test('existing payments are credited and the entire remaining balance is requested', async () => {
  const f = paymentFixture({paidMinor:1000000});
  await f.startPayment(request);
  assert.equal(f.calls[0].amountMinor,3200000);
});
for (const [name, patch, configured] of [
  ['paid orders',{paidMinor:4200000},true],
  ['cancelled orders',{status:'cancelled'},true],
  ['unconfigured gateway',{},false],
]) test(`${name} cannot start a payment`, async () => {
  const f=paymentFixture(patch,configured);
  assert.equal((await f.startPayment(request)).ok,false);
  assert.equal(f.calls.length,0);
});
test('old partial-payment API requests are rejected before calling the gateway', async () => {
  let called=false;
  const api=load('app/api/pay/route.ts', {
    '@/lib/api': {body:async r=>r.json(),text:v=>String(v??''),fail:(error)=>Response.json({error},{status:400})},
    '@/lib/guard': {guard:()=>({ok:true})},
    '@/lib/paystack': {},
    '@/lib/online-payments': {startPayment:()=>{called=true;}},
  });
  const response=await api.POST(new Request('http://localhost/api/pay',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...request,choice:'deposit'})}));
  assert.equal(response.status,400);
  assert.match((await response.json()).error,/full payment/);
  assert.equal(called,false);
});
test('legacy bank details and deposit settings are not exposed by settings reads', async () => {
  const custom=load('data/custom-frame.ts');
  const settings=load('data/settings.ts', {'@/data/custom-frame':custom});
  const service=load('lib/settings.ts', {
    '@/data/settings':settings,
    '@/lib/db': {db:()=>async()=>[
      {key:'business',value:{name:'Shop',bankName:'Legacy bank',accountName:'Legacy name',accountNumber:'1234567890'}},
      {key:'payments',value:{depositPct:50}},
    ]},
  });
  const result=await service.getSettings();
  assert.ok(!('payments' in result));
  for(const field of ['bankName','accountName','accountNumber'])assert.ok(!(field in result.business));
});
