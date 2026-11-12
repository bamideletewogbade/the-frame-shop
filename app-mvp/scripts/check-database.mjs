/**
 * End-to-end check of every feature that reads or writes the database.
 *
 *   node --env-file=.env scripts/check-database.mjs [base-url]
 *
 * Talks to a running server over HTTP the way the shop and the back office do,
 * then confirms in the database itself. Every record it makes is labelled with
 * this run's id ("E2E check <id>") and removed at the end, so it can run against
 * the test database as often as needed. It never takes a payment, sends a
 * message or calls an AI model.
 *
 * Needs DATABASE_URL (for the confirmations and the clean-up) and
 * ADMIN_PASSCODE (to sign in to the back office); both are read from the
 * environment and never printed. Only a local server is allowed unless
 * CHECK_ALLOW_REMOTE=1 is set, because a remote run writes to whatever database
 * that site is connected to.
 */
import { neon } from '@neondatabase/serverless';

const base = (process.argv[2] || process.env.TEST_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base);
if (!local && process.env.CHECK_ALLOW_REMOTE !== '1') {
  console.error(`Refusing to write test records through ${base}. Set CHECK_ALLOW_REMOTE=1 if that is intended.`);
  process.exit(2);
}
if (!process.env.DATABASE_URL || !process.env.ADMIN_PASSCODE) {
  console.error('DATABASE_URL and ADMIN_PASSCODE must be set (node --env-file=.env ...).');
  process.exit(2);
}

const sql = neon(process.env.DATABASE_URL);
const run = Date.now().toString(36).slice(-6);
const LABEL = `E2E check ${run}`;
const email = `e2e-${run}@example.test`;
const phone = `0803${String(Date.now()).slice(-7)}`;
const made = { orders: [], images: [], products: [], expenses: [], enquiries: [] };
const results = [];

// ---------------------------------------------------------------- helpers ---
function jar() {
  const cookies = new Map();
  return {
    header: () => [...cookies].map(([k, v]) => `${k}=${v}`).join('; '),
    take(response) {
      for (const line of response.headers.getSetCookie?.() ?? []) {
        const [pair] = line.split(';');
        const at = pair.indexOf('=');
        const name = pair.slice(0, at).trim();
        const value = pair.slice(at + 1).trim();
        if (/max-age=0/i.test(line) || !value) cookies.delete(name); else cookies.set(name, value);
      }
    },
  };
}
const guest = jar();
const shopper = jar();
const admin = jar();

async function call(path, { method = 'GET', body, as = guest, raw, type } = {}) {
  const headers = { cookie: as.header() };
  let payload;
  if (raw) { payload = raw; headers['content-type'] = type; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['content-type'] = 'application/json'; }
  const response = await fetch(base + path, { method, headers, body: payload, redirect: 'manual', signal: AbortSignal.timeout(45_000) });
  as.take(response);
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, data };
}

function expect(condition, message) { if (!condition) throw new Error(message); }
const show = (value) => (typeof value === 'string' ? value.slice(0, 160) : JSON.stringify(value)?.slice(0, 160));

async function step(area, name, fn) {
  const started = Date.now();
  try {
    const note = await fn();
    results.push({ area, name, ok: true, ms: Date.now() - started, note: note ?? '' });
  } catch (error) {
    results.push({ area, name, ok: false, ms: Date.now() - started, note: error instanceof Error ? error.message : String(error) });
  }
}

// ------------------------------------------------------------------ steps ---
const state = {};

await step('Database', 'Connects and has every table the code uses', async () => {
  const rows = await sql`select table_name from information_schema.tables where table_schema = 'public'`;
  const have = new Set(rows.map((row) => row.table_name));
  const needed = ['products', 'product_prices', 'product_images', 'stock', 'orders', 'order_items', 'payments', 'expenses',
    'customers', 'customer_sessions', 'customer_addresses', 'cart_items', 'guest_order_claims', 'password_resets',
    'enquiries', 'quotes', 'quote_items', 'quote_revisions', 'production_jobs', 'shop_settings', 'wall_images', 'ai_calls',
    'conversations', 'conversation_messages'];
  const missing = needed.filter((table) => !have.has(table));
  expect(!missing.length, `missing tables: ${missing.join(', ')}`);
  return `${needed.length} tables present`;
});

// The piece used for stock checks: in stock, counted, and live.
await step('Shop', 'Pages render from the catalogue', async () => {
  const [piece] = await sql`
    select p.slug, p.name, s.qty from products p join stock s on s.product_slug = p.slug
    where p.status = 'live' and s.qty >= 2 and not p.made_to_order order by s.qty desc limit 1`;
  expect(piece, 'no live, counted piece with at least 2 in stock to test with');
  state.piece = piece;
  for (const path of ['/', '/shop', `/shop/${piece.slug}`]) {
    const page = await call(path);
    expect(page.status === 200, `${path} answered ${page.status}`);
    expect(String(page.data).includes(piece.name), `${path} does not show ${piece.name}`);
  }
  return `/, /shop and /shop/${piece.slug}`;
});

await step('Shop', 'Custom frame prices load from Settings', async () => {
  const response = await call('/api/custom');
  expect(response.status === 200 && response.data.pricing?.finishes?.length, `${response.status} ${show(response.data)}`);
  state.finish = response.data.pricing.finishes[0].id;
  return `${response.data.pricing.finishes.length} finishes`;
});

await step('Shop', 'Customer photo upload', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const response = await call('/api/custom/photo', { method: 'POST', raw: png, type: 'image/png' });
  expect(response.status === 201 && response.data.id, `${response.status} ${show(response.data)}`);
  made.images.push(response.data.id);
  state.photo = response.data.id;
});

await step('Shop', 'Custom frame order', async () => {
  const response = await call('/api/custom', { method: 'POST', body: {
    width: 16, height: 20, finishId: state.finish, print: true, qty: 1, mount: 'mat',
    name: LABEL, phone, area: 'Yaba, Lagos', photoId: state.photo, note: 'Automated check, not a real order.',
  } });
  expect(response.status === 201 && response.data.order?.id, `${response.status} ${show(response.data)}`);
  made.orders.push(response.data.order.id);
  state.customOrder = response.data.order;
  const [row] = await sql`select note from orders where id = ${response.data.order.id}`;
  expect(row?.note.includes(state.photo), 'the photo link was not saved on the order');
  return response.data.order.reference;
});

await step('Shop', 'Guest checkout takes stock', async () => {
  const response = await call('/api/checkout', { method: 'POST', body: {
    items: [{ slug: state.piece.slug, qty: 1 }], name: LABEL, phone, area: 'Yaba, Lagos', note: 'Automated check, not a real order.',
  } });
  expect(response.status === 201 && response.data.order?.id, `${response.status} ${show(response.data)}`);
  made.orders.push(response.data.order.id);
  state.order = response.data.order;
  state.claimToken = response.data.claimToken;
  const [stock] = await sql`select qty from stock where product_slug = ${state.piece.slug}`;
  expect(Number(stock.qty) === Number(state.piece.qty) - 1, `stock ${state.piece.qty} -> ${stock.qty}, expected one less`);
  expect(state.claimToken, 'no claim token for the guest');
  return `${response.data.order.reference}, stock ${state.piece.qty} -> ${stock.qty}`;
});

await step('Shop', 'Checkout refuses more than is in stock', async () => {
  const response = await call('/api/checkout', { method: 'POST', body: {
    items: [{ slug: state.piece.slug, qty: 99 }], name: LABEL, phone, area: 'Yaba, Lagos',
  } });
  if (response.status === 201) made.orders.push(response.data.order.id);
  expect(response.status === 409, `expected 409, got ${response.status} ${show(response.data)}`);
});

await step('Shop', 'Payment page loads the order', async () => {
  const page = await call(`/pay/${state.order.id}`);
  expect(page.status === 200 && String(page.data).includes(state.order.reference), `answered ${page.status} without the reference`);
  const pay = await call('/api/pay');
  return `Online payment ${pay.data?.enabled ? 'on' : 'off (bank transfer shown)'}`;
});

await step('Accounts', 'Create an account', async () => {
  const response = await call('/api/account', { method: 'POST', as: shopper, body: { action: 'register', name: LABEL, email, password: `check-${run}-password`, phone } });
  expect(response.status === 201 && response.data.customer?.id, `${response.status} ${show(response.data)}`);
  state.customer = response.data.customer;
  const me = await call('/api/account', { as: shopper });
  expect(me.status === 200 && me.data.customer?.email === email, `session not recognised: ${me.status}`);
});

await step('Accounts', 'Sign out and back in', async () => {
  const out = await call('/api/account', { method: 'POST', as: shopper, body: { action: 'logout' } });
  expect(out.status === 200, `logout ${out.status}`);
  const gone = await call('/api/account', { as: shopper });
  expect(gone.status === 401, `still signed in after logout (${gone.status})`);
  const wrong = await call('/api/account', { method: 'POST', as: shopper, body: { action: 'login', email, password: 'not-the-password' } });
  expect(wrong.status === 401, `wrong password answered ${wrong.status}`);
  const back = await call('/api/account', { method: 'POST', as: shopper, body: { action: 'login', email, password: `check-${run}-password` } });
  expect(back.status === 200, `login ${back.status} ${show(back.data)}`);
});

await step('Accounts', 'Saved cart', async () => {
  const add = await call('/api/cart', { method: 'POST', as: shopper, body: { action: 'add', slug: state.piece.slug, qty: 1 } });
  expect(add.status === 200, `add ${add.status} ${show(add.data)}`);
  const set = await call('/api/cart', { method: 'POST', as: shopper, body: { action: 'set', slug: state.piece.slug, qty: 2 } });
  expect(set.status === 200, `set ${set.status}`);
  const read = await call('/api/cart', { as: shopper });
  const line = read.data.lines?.find((entry) => entry.slug === state.piece.slug);
  expect(line?.qty === 2, `cart reads back ${show(read.data)}`);
  const clear = await call('/api/cart', { method: 'POST', as: shopper, body: { action: 'clear' } });
  expect(clear.status === 200 && !clear.data.lines?.length, `clear ${clear.status}`);
});

await step('Accounts', 'Saved addresses', async () => {
  const save = await call('/api/account/addresses', { method: 'POST', as: shopper, body: { label: 'Home', recipient: LABEL, phone, area: 'Yaba', address: '1 Test Street' } });
  expect(save.status === 200, `save ${save.status} ${show(save.data)}`);
  const list = await call('/api/account/addresses', { as: shopper });
  const saved = list.data.addresses?.find((entry) => entry.recipient === LABEL);
  expect(saved, `not listed: ${show(list.data)}`);
  const removed = await call(`/api/account/addresses?id=${encodeURIComponent(saved.id)}`, { method: 'DELETE', as: shopper });
  expect(removed.status === 200, `delete ${removed.status}`);
});

await step('Accounts', 'Profile update', async () => {
  const response = await call('/api/account/profile', { method: 'PATCH', as: shopper, body: { name: `${LABEL} renamed`, phone, area: 'Surulere' } });
  expect(response.status === 200, `${response.status} ${show(response.data)}`);
  const [row] = await sql`select name, area from customers where id = ${state.customer.id}`;
  expect(row?.area === 'Surulere', `saved as ${show(row)}`);
});

await step('Accounts', 'Guest order linked on sign in', async () => {
  const claim = await call('/api/account/claim', { method: 'POST', as: shopper, body: { tokens: [state.claimToken] } });
  expect(claim.status === 200, `claim ${claim.status}`);
  const orders = await call('/api/account/orders', { as: shopper });
  expect(orders.data.orders?.some((order) => order.id === state.order.id), `order not in their list: ${show(orders.data)}`);
});

await step('Back office', 'Sign in', async () => {
  const wrong = await call('/api/admin/session', { method: 'POST', as: admin, body: { passcode: 'definitely-not-it' } });
  expect(wrong.status === 401, `wrong passcode answered ${wrong.status}`);
  const response = await call('/api/admin/session', { method: 'POST', as: admin, body: { passcode: process.env.ADMIN_PASSCODE } });
  expect(response.status === 200, `${response.status} ${show(response.data)} (is ADMIN_PASSCODE the one this server uses?)`);
});

for (const [name, path] of [
  ['Today', '/api/admin/overview?note=no'],
  ['Orders, enquiries, customers', '/api/admin/data'],
  ['Products & stock', '/api/admin/products'],
  ['Financials', `/api/admin/money?from=${new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10)}&to=${new Date().toISOString().slice(0, 10)}`],
  ['Workshop', '/api/admin/production'],
  ['Customer accounts', '/api/admin/accounts'],
  ['Settings', '/api/admin/settings?usage=0'],
]) {
  await step('Back office', `${name} loads`, async () => {
    const response = await call(path, { as: admin });
    expect(response.status === 200 && response.data && !response.data.error, `${response.status} ${show(response.data)}`);
  });
}

await step('Back office', 'Customer photo opens for staff only', async () => {
  const outsider = await call(`/api/admin/wall-images?id=${state.photo}`);
  expect(outsider.status === 401, `opened without signing in (${outsider.status})`);
  const response = await fetch(`${base}/api/admin/wall-images?id=${state.photo}`, { headers: { cookie: admin.header() } });
  expect(response.status === 200, `staff got ${response.status}`);
});

await step('Back office', 'New order typed in', async () => {
  const response = await call('/api/admin/orders', { method: 'POST', as: admin, body: {
    customerName: LABEL, phone, area: 'Ikeja', channel: 'walk_in', deliveryMinor: 0,
    dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10), note: 'Automated check.',
    items: [{ productSlug: state.piece.slug, qty: 1 }],
  } });
  expect(response.status === 201 && response.data.order?.id, `${response.status} ${show(response.data)}`);
  made.orders.push(response.data.order.id);
  state.adminOrder = response.data.order;
  return response.data.order.reference;
});

await step('Back office', 'Order status, payment state and note', async () => {
  const response = await call('/api/admin/orders', { method: 'PATCH', as: admin, body: { id: state.adminOrder.id, status: 'confirmed', note: `${LABEL} edited` } });
  expect(response.status === 200, `${response.status} ${show(response.data)}`);
  const [row] = await sql`select status, note from orders where id = ${state.adminOrder.id}`;
  expect(row.status === 'confirmed' && row.note.includes('edited'), `saved as ${show(row)}`);
});

await step('Back office', 'Record and remove a payment', async () => {
  const response = await call('/api/admin/money', { method: 'POST', as: admin, body: {
    orderId: state.order.id, amountMinor: 100_00, method: 'transfer', note: `${LABEL}, no money moved`,
  } });
  expect(response.status === 201, `${response.status} ${show(response.data)}`);
  const [payment] = await sql`select id from payments where order_id = ${state.order.id} order by id desc limit 1`;
  const [order] = await sql`select paid_minor, payment from orders where id = ${state.order.id}`;
  expect(Number(order.paid_minor) === 100_00 && order.payment === 'part_paid', `order now ${show(order)}`);
  const removed = await call(`/api/admin/money?id=${payment.id}`, { method: 'DELETE', as: admin });
  expect(removed.status === 200, `delete ${removed.status} ${show(removed.data)}`);
  const [after] = await sql`select paid_minor from orders where id = ${state.order.id}`;
  expect(Number(after.paid_minor) === 0, `paid after removal ${after.paid_minor}`);
});

await step('Back office', 'Record and remove an expense', async () => {
  const response = await call('/api/admin/expenses', { method: 'POST', as: admin, body: { description: LABEL, amountMinor: 500_00, category: 'materials' } });
  expect(response.status === 201, `${response.status} ${show(response.data)}`);
  const [row] = await sql`select id from expenses where description = ${LABEL}`;
  expect(row, 'not saved');
  made.expenses.push(row.id);
  const removed = await call(`/api/admin/expenses?id=${row.id}`, { method: 'DELETE', as: admin });
  expect(removed.status === 200, `delete ${removed.status}`);
});

await step('Back office', 'Log an enquiry and move it along', async () => {
  const response = await call('/api/admin/enquiries', { method: 'POST', as: admin, body: { name: LABEL, phone, channel: 'whatsapp', message: 'Automated check.' } });
  expect(response.status === 201 && response.data.enquiry?.id, `${response.status} ${show(response.data)}`);
  made.enquiries.push(response.data.enquiry.id);
  const moved = await call('/api/admin/enquiries', { method: 'PATCH', as: admin, body: { id: response.data.enquiry.id, stage: 'answered' } });
  expect(moved.status === 200, `stage ${moved.status} ${show(moved.data)}`);
});

await step('Back office', 'Stock count change', async () => {
  const [before] = await sql`select qty from stock where product_slug = ${state.piece.slug}`;
  const response = await call('/api/admin/stock', { method: 'PATCH', as: admin, body: { productSlug: state.piece.slug, qty: Number(before.qty) + 5 } });
  expect(response.status === 200, `${response.status} ${show(response.data)}`);
  const [after] = await sql`select qty from stock where product_slug = ${state.piece.slug}`;
  const back = await call('/api/admin/stock', { method: 'PATCH', as: admin, body: { productSlug: state.piece.slug, qty: Number(before.qty) } });
  expect(Number(after.qty) === Number(before.qty) + 5 && back.status === 200, `count went ${before.qty} -> ${after.qty}`);
});

await step('Back office', 'Add, edit and delete a product', async () => {
  const input = { name: LABEL, categoryId: 'statement', priceNaira: 12345, dims: { width: 10, height: 12 }, finish: 'Black oak', sizeLabel: '10 x 12 in', status: 'draft', blurb: 'Automated check.' };
  const created = await call('/api/admin/products', { method: 'POST', as: admin, body: input });
  expect(created.status === 201, `create ${created.status} ${show(created.data)}`);
  const [row] = await sql`select id, slug from products where name = ${LABEL}`;
  expect(row, 'not saved');
  made.products.push(row.id);
  const edited = await call('/api/admin/products', { method: 'PATCH', as: admin, body: { ...input, id: row.id, priceNaira: 15000 } });
  expect(edited.status === 200, `edit ${edited.status} ${show(edited.data)}`);
  const [price] = await sql`select price_minor from products where id = ${row.id}`;
  expect(Number(price.price_minor) === 1_500_000, `price saved as ${price.price_minor}`);
  const removed = await call(`/api/admin/products?id=${row.id}`, { method: 'DELETE', as: admin });
  expect(removed.status === 200, `delete ${removed.status} ${show(removed.data)}`);
});

await step('Back office', 'Settings save', async () => {
  const current = await call('/api/admin/settings?usage=0', { as: admin });
  const payments = current.data.settings?.payments;
  expect(payments, `no payments setting: ${show(current.data)}`);
  const saved = await call('/api/admin/settings', { method: 'PUT', as: admin, body: { key: 'payments', value: payments } });
  expect(saved.status === 200, `${saved.status} ${show(saved.data)}`);
  return 'saved the existing value back unchanged';
});

await step('Back office', 'Workshop job from a custom order', async () => {
  const [line] = await sql`select id from order_items where order_id = ${state.customOrder.id}`;
  const started = await call('/api/admin/production', { method: 'POST', as: admin, body: { itemId: line.id } });
  expect(started.status === 200 || started.status === 201, `start ${started.status} ${show(started.data)}`);
  const [job] = await sql`select id from production_jobs where item_id = ${line.id}`;
  expect(job, 'no job saved');
  const moved = await call('/api/admin/production', { method: 'PATCH', as: admin, body: { id: job.id, stage: 'frame', assignee: 'Check' } });
  expect(moved.status === 200, `stage ${moved.status} ${show(moved.data)}`);
});

await step('Back office', 'Cancelling an order puts stock back', async () => {
  const [before] = await sql`select qty from stock where product_slug = ${state.piece.slug}`;
  const response = await call('/api/admin/orders', { method: 'PATCH', as: admin, body: { id: state.order.id, status: 'cancelled' } });
  expect(response.status === 200, `${response.status} ${show(response.data)}`);
  const [after] = await sql`select qty from stock where product_slug = ${state.piece.slug}`;
  expect(Number(after.qty) === Number(before.qty) + 1, `stock ${before.qty} -> ${after.qty}`);
});

// ---------------------------------------------------------------- clean up ---
// Only what this run made: rows carrying its label, or ids it recorded.
// Order children (items, payments, jobs, claims) go with their order.
let cleanup = 'ok';
try {
  for (const order of await sql`select id from orders where customer_name like ${LABEL + '%'}`) made.orders.push(order.id);
  const orderIds = [...new Set(made.orders)];
  // Put back stock still held by the run's orders before they disappear.
  for (const id of orderIds) {
    const held = await sql`select stock_taken, status from orders where id = ${id}`;
    if (held[0]?.stock_taken && held[0].status !== 'cancelled') {
      await call('/api/admin/orders', { method: 'PATCH', as: admin, body: { id, status: 'cancelled' } });
    }
  }
  if (orderIds.length) await sql`delete from orders where id = any(${orderIds}) and customer_name like ${LABEL + '%'}`;
  await sql`delete from customers where (name like ${LABEL + '%'} or email = ${email})`;
  await sql`delete from enquiries where name = ${LABEL}`;
  await sql`delete from expenses where description = ${LABEL}`;
  await sql`delete from products where name = ${LABEL}`;
  if (made.images.length) await sql`delete from wall_images where id = any(${made.images})`;
  const [left] = await sql`
    select (select count(*) from orders where customer_name like ${LABEL + '%'})
         + (select count(*) from customers where name like ${LABEL + '%'} or email = ${email})
         + (select count(*) from enquiries where name = ${LABEL})
         + (select count(*) from products where name = ${LABEL}) as n`;
  if (Number(left.n)) cleanup = `${left.n} labelled rows left behind`;
  const [stock] = await sql`select qty from stock where product_slug = ${state.piece?.slug ?? ''}`;
  if (state.piece && Number(stock?.qty) !== Number(state.piece.qty)) cleanup += `; ${state.piece.slug} stock ${state.piece.qty} -> ${stock?.qty}`;
} catch (error) {
  cleanup = `failed: ${error instanceof Error ? error.message : error}`;
}

// ----------------------------------------------------------------- report ---
const width = Math.max(...results.map((r) => r.name.length));
let area = '';
for (const result of results) {
  if (result.area !== area) { area = result.area; console.log(`\n${area}`); }
  console.log(`  ${result.ok ? 'PASS' : 'FAIL'}  ${result.name.padEnd(width)}  ${String(result.ms).padStart(5)}ms  ${result.note}`);
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed against ${base} (run ${run}). Clean-up: ${cleanup}.`);
process.exit(failed ? 1 : 0);
