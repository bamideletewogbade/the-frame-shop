import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';

// Exercise a production build without database access, paid AI or messaging.
const origin = 'http://127.0.0.1:3327';
const passcode = 'local-migration-check-only';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3327'], {
  cwd: process.cwd(),
  env: { ...process.env, DATABASE_URL: '', ADMIN_PASSCODE: passcode, OPENROUTER_API_KEY: '', WHATSAPP_APP_SECRET: '', WHATSAPP_TOKEN: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
let logs = '';
server.stdout.on('data', (data) => { logs += data; });
server.stderr.on('data', (data) => { logs += data; });
const request = (path, options) => fetch(`${origin}${path}`, { redirect: 'manual', ...options });
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error(`Server exited: ${logs}`);
    try { ready = (await request('/admin/login')).status === 200; } catch {}
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.ok(ready, 'Production server started');
  for (const path of ['/', '/shop', '/try', '/custom', '/admin/login']) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /The Frame Shop/);
  }
  assert.equal((await request('/admin')).status, 307);
  assert.equal((await request('/api/admin/products')).status, 401);
  const login = await request('/api/admin/session', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode }),
  });
  assert.equal(login.status, 200, 'Admin login');
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.equal((await request('/admin', { headers: { cookie: cookie.split(';')[0] } })).status, 200);
  assert.equal((await request('/api/whatsapp', { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await request('/api/preview?piece=missing')).status, 400);
  const preview = await request('/api/preview?room=living-room&piece=tree-of-life-landscape');
  assert.equal(preview.status, 200, 'Preview rendering');
  assert.match(preview.headers.get('content-type'), /image\/png/);
  const png = Buffer.from(await preview.arrayBuffer());
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1000);
  assert.equal(png.readUInt32BE(20), 558);
  const trace = JSON.parse(await readFile('.next/server/app/api/preview/route.js.nft.json', 'utf8'));
  assert.ok(trace.files.some((file) => file.includes('public/rooms/living-room.jpg')), 'Room assets traced');
  assert.ok(trace.files.some((file) => file.includes('public/artwork/')), 'Artwork assets traced');
  console.log('PASS: production pages, admin gate/login, webhook rejection, PNG preview and asset tracing.');
} finally {
  server.kill();
}
