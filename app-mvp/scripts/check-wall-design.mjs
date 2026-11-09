import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const sql = neon(process.env.DATABASE_URL);
const tracked = { quotes: [], images: [] };
const fixturePath = new URL('../.wall-design-check.json', import.meta.url);
async function cleanup(data) {
  // Delete only identifiers created by this test, and only its labelled quotes.
  for (const id of data.quotes) {
    const rows = await sql`select order_id from quotes where id = ${id} and customer_name = 'Wall design verification'`;
    await sql`delete from quotes where id = ${id} and customer_name = 'Wall design verification'`;
    for (const row of rows) if (row.order_id) await sql`delete from orders where id = ${row.order_id} and customer_name = 'Wall design verification'`;
  }
  for (const id of data.images) await sql`delete from wall_images where id = ${id}`;
}
if (process.argv.includes('--cleanup')) {
  if (existsSync(fixturePath)) { await cleanup(JSON.parse(readFileSync(fixturePath, 'utf8'))); unlinkSync(fixturePath); }
  console.log('Removed only this check’s fixtures.');
  process.exit(0);
}
let cookie = '';
async function api(path, payload, admin = false, method = 'POST') {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(admin ? { cookie } : {}) },
    ...(method === 'GET' ? {} : { body: JSON.stringify(payload) }), signal: AbortSignal.timeout(30000) });
  const data = await response.json();
  return { status: response.status, data };
}
const auth = await fetch(base + '/api/admin/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: process.env.ADMIN_PASSCODE }) });
assert.equal(auth.status, 200); cookie = auth.headers.get('set-cookie').split(';')[0];
try {
  const image = await fetch(base + '/api/admin/wall-images', { method: 'POST', headers: { cookie, 'content-type': 'image/jpeg' }, body: readFileSync(new URL('../public/rooms/living-room.jpg', import.meta.url)) });
  assert.equal(image.status, 201); const { id: imageId } = await image.json(); tracked.images.push(imageId);
  assert.equal((await fetch(base + `/api/admin/wall-images?id=${imageId}`)).status, 401);
  const badImage = await fetch(base + '/api/admin/wall-images', { method: 'POST', headers: { cookie }, body: '<svg></svg>' });
  assert.equal(badImage.status, 400);
  const item = (price, name) => ({ productSlug: 'custom', name, sizeLabel: '40 x 60 cm', finish: 'Walnut', qty: 3, unitMinor: price, costMinor: 100000 });
  const draft = { customerName: 'Wall design verification', phone: '', area: 'Test room', channel: 'whatsapp', title: 'Wall design verification — sample room',
    enquiryId: null, rooms: 2, deliveryMinor: 100000, depositPct: 50, leadDays: 7,
    validUntil: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), note: 'Test fixture; no customer, payment or message.', items: [item(200000, 'Option A frames')], revision: 1,
    design: { wallImageId: imageId, budget: 'Private budget note', measurements: 'Wall 280 cm; test measurement only.', measurementsConfirmed: false,
      selectedOptionId: null, changeRequest: '', options: [
        { id: 'a', label: 'Walnut trio', imageId, specification: 'Three 40 × 60 cm frames, 6 cm gaps. Test illustration.', items: [item(200000, 'Option A frames')] },
        { id: 'b', label: 'Larger statement', imageId, specification: 'Three 40 × 60 cm premium frames. Test illustration.', items: [item(300000, 'Option B frames')] },
      ] } };
  const created = await api('/api/admin/quotes', draft, true); assert.equal(created.status, 201, JSON.stringify(created.data));
  let quote = created.data.quote; tracked.quotes.push(quote.id);
  const view = await api('/api/quote', { token: quote.token }); assert.equal(view.status, 200);
  assert.equal(JSON.stringify(view.data).includes('costMinor'), false); assert.equal(JSON.stringify(view.data).includes('Private budget note'), false);
  assert.equal((await fetch(base + '/api/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: quote.token, action: 'image', imageId }) })).status, 200);
  const unrelated = await api('/api/admin/quotes', { ...draft, design: null }, true); assert.equal(unrelated.status, 201); tracked.quotes.push(unrelated.data.quote.id);
  assert.equal((await api('/api/quote', { token: unrelated.data.quote.token, action: 'image', imageId })).status, 404);
  assert.equal((await api('/api/quote', { token: quote.token, action: 'accept', revision: 1, optionId: 'b' })).status, 409);
  const revised = await api('/api/admin/quotes', { ...draft, id: quote.id, revision: 1, design: { ...draft.design, measurementsConfirmed: true } }, true, 'PUT');
  assert.equal(revised.status, 200, JSON.stringify(revised.data)); quote = revised.data.quote;
  assert.equal(quote.revision, 2);
  assert.equal((await api('/api/quote', { token: quote.token, action: 'accept', revision: 1, optionId: 'b' })).status, 409);
  assert.equal((await api('/api/admin/quotes', { ...draft, id: quote.id, revision: 1 }, true, 'PUT')).status, 409);
  const request = await api('/api/quote', { token: quote.token, action: 'request-change', revision: 2, message: 'Try a lighter finish.' });
  assert.equal(request.status, 200); quote = request.data.quote;
  assert.equal((await api('/api/quote', { token: created.data.quote.token, action: 'accept', revision: quote.revision, optionId: 'b' })).status, 409);
  const updated = await api('/api/admin/quotes', { ...draft, id: created.data.quote.id, revision: quote.revision, design: { ...draft.design, measurementsConfirmed: true } }, true, 'PUT');
  assert.equal(updated.status, 200); quote = updated.data.quote;
  const acceptBody = { token: quote.token, action: 'accept', revision: quote.revision, optionId: 'b' };
  const accepted = await Promise.all([api('/api/quote', acceptBody), api('/api/quote', acceptBody)]);
  for (const result of accepted) assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(accepted[0].data.quote.orderReference, accepted[1].data.quote.orderReference);
  assert.equal(accepted[0].data.quote.totals.total, 1900000);
  const rows = await sql`select o.* from orders o join quotes q on q.order_id = o.id where q.id = ${quote.id}`;
  assert.equal(rows.length, 1); assert.equal(rows[0].due_date, null); assert.equal(rows[0].approved_design.design.selectedOptionId, 'b');
  const lines = await sql`select * from order_items where order_id = ${rows[0].id}`;
  assert.equal(lines.length, 1); assert.equal(lines[0].qty, 6); assert.equal(Number(lines[0].unit_minor), 300000);
  assert.equal((await api('/api/admin/quotes', { ...draft, id: quote.id, revision: quote.revision }, true, 'PUT')).status, 409);
  assert.equal((await api('/api/quote', { ...acceptBody, optionId: 'a' })).status, 409);
  const payment = await api('/api/admin/money', { orderId: rows[0].id, amountMinor: 950000, method: 'transfer', receivedAt: '2026-09-29', note: 'Verification only; no money moved.' }, true);
  assert.equal(payment.status, 201, JSON.stringify(payment.data));
  const after = await sql`select to_char(due_date, 'YYYY-MM-DD') as due from orders where id = ${rows[0].id}`;
  assert.equal(after[0].due, '2026-10-06');
  const history = await sql`select revision from quote_revisions where quote_id = ${quote.id}`;
  assert.ok(history.length >= 2);
  // Create a reviewable, unaccepted fixture for browser inspection when requested.
  if (process.argv.includes('--keep')) {
    const preview = await api('/api/admin/quotes', { ...draft, design: { ...draft.design, measurementsConfirmed: true } }, true);
    assert.equal(preview.status, 201); tracked.quotes.push(preview.data.quote.id);
    writeFileSync(fixturePath, JSON.stringify({ ...tracked, previewId: preview.data.quote.id, previewToken: preview.data.quote.token }));
    console.log('Browser fixture:', base + '/quote#t=' + preview.data.quote.token);
  }
  console.log('PASS: private image access; file validation; staff-cost redaction; cross-quote isolation; measurement gate; stale acceptance/edit; change request; concurrent acceptance; chosen price/quantities; immutable acceptance; deposit-based date; history.');
} finally {
  if (!process.argv.includes('--keep') || !existsSync(fixturePath)) await cleanup(tracked);
}
