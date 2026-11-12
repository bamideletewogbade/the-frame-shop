// Run against the local app: node scripts/import-decors.mjs [--apply]
// Uses the authenticated admin API and its validation, never overwrites products.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import nextEnv from '@next/env';
nextEnv.loadEnvConfig(process.cwd(), true);
const root = process.env.DECOR_IMPORT_DIR || 'C:\\Users\\HP\\Downloads\\tfs\\decors';
const base = 'http://localhost:3000';
const definitions = [
  { name: 'Embrace Sculpture — Black & Gold', categoryId: 'ornaments', priceNaira: 25000, sizeLabel: 'One sculpture', finish: 'Black with gold heart', prefix: '#figurines', blurb: 'A seated couple with a gold-coloured heart, for a console, shelf or side table. Price is for one sculpture; the photograph shows two. Dimensions are available on request. Styling accessories are not included.' },
  { name: 'Black & Gold Fluted Vase Set', categoryId: 'vases', priceNaira: 75000, sizeLabel: 'Set of two vases', finish: 'Black with gold detailing', prefix: '2 in 1', blurb: 'Two fluted vases with gold-coloured lines, styled together or separately. The price includes both vases shown. Dimensions are available on request. Styling accessories are not included.' },
  { name: 'Ivory Wave Vase — Tall', categoryId: 'vases', priceNaira: 45000, sizeLabel: 'One vase · tall shape', finish: 'Textured ivory', prefix: 'Swipe', blurb: 'An ivory-coloured decorative vase with sculptural wave detailing. This listing is for the taller shape on the left of the photograph, sold individually. Dimensions are available on request. The other vase and styling accessories are not included.' },
  { name: 'Ivory Wave Vase — Rounded', categoryId: 'vases', priceNaira: 45000, sizeLabel: 'One vase · rounded shape', finish: 'Textured ivory', prefix: 'Swipe', blurb: 'An ivory-coloured decorative vase with sculptural wave detailing. This listing is for the rounded shape on the right of the photograph, sold individually. Dimensions are available on request. The other vase and styling accessories are not included.' },
];
const login = await fetch(`${base}/api/admin/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: process.env.ADMIN_PASSCODE }) });
if (!login.ok) throw Error('Admin sign-in failed.');
const cookie = login.headers.get('set-cookie')?.split(';')[0];
async function api(route, data) {
  const response = await fetch(`${base}/api/admin/${route}`, { method: data ? 'POST' : 'GET', headers: { cookie, 'content-type': 'application/json' }, ...(data ? { body: JSON.stringify(data) } : {}) });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || `Request failed: ${response.status}`);
  return result;
}
const existing = (await api('products')).products;
console.log('Existing décor:', existing.filter(p => ['vases','ornaments','mirrors','candles'].includes(p.categoryId)).map(p => ({ name:p.name, slug:p.slug, status:p.status })));
const files = await readdir(root);
const uploaded = new Map();
for (const definition of definitions) {
  const slug = definition.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (existing.some(p => p.slug === slug || p.name === definition.name)) { console.log('Already present:', definition.name); continue; }
  const filename = files.find(file => file.startsWith(definition.prefix) && file.endsWith('.jpg'));
  if (!filename) throw Error(`Missing photograph for ${definition.name}`);
  if (!process.argv.includes('--apply')) { console.log('Ready to add:', definition.name, definition.priceNaira, filename); continue; }
  if (!uploaded.has(filename)) {
    const bytes = await readFile(path.join(root, filename));
    const image = await api('products/image', { dataUrl: `data:image/jpeg;base64,${bytes.toString('base64')}` });
    uploaded.set(filename, image.url);
  }
  const { prefix, ...fields } = definition;
  const created = await api('products', { ...fields, image: uploaded.get(filename), dims: { width: 0, height: 0 }, madeToOrder: false, leadTimeDays: null, featured: false, previewable: false, status: 'live', costNaira: '', salePriceNaira: '', saleEndsOn: '' });
  console.log('Added:', definition.name, created.slug);
}
