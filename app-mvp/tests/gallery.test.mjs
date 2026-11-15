import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

// The image collection rules: which sizes a picture prints sharply at.
const source = readFileSync(new URL('../data/gallery.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const g = {};
new Function('require', 'exports', js)(() => ({}), g);

// A 24 MP camera file, 4000 x 6000.
const camera = { widthPx: 4000, heightPx: 6000 };
// A WhatsApp copy, 1200 x 1600.
const whatsapp = { widthPx: 1200, heightPx: 1600 };

test('a camera original prints sharply up to about 28 x 42, either way up', () => {
  assert.deepEqual(g.sharpLimit(camera), { width: 28, height: 42 });
  assert.equal(g.printsSharp(camera, 24, 36), true);
  assert.equal(g.printsSharp(camera, 36, 24), true);
  assert.equal(g.printsSharp(camera, 30, 40), false);
});

test('a WhatsApp copy is only good for small prints', () => {
  assert.deepEqual(g.sharpLimit(whatsapp), { width: 8, height: 11 });
  assert.equal(g.printsSharp(whatsapp, 8, 10), true);
  assert.equal(g.printsSharp(whatsapp, 12, 16), false);
});

test('the 5% allowance: 3,420 pixels still makes 24 inches', () => {
  assert.equal(g.printsSharp({ widthPx: 3420, heightPx: 5130 }, 24, 36), true);
  assert.equal(g.printsSharp({ widthPx: 3400, heightPx: 5130 }, 24, 36), false);
});

test('landscape is a clear width lead, not a near-square', () => {
  assert.equal(g.isLandscape({ widthPx: 6000, heightPx: 4000 }), true);
  assert.equal(g.isLandscape({ widthPx: 1020, heightPx: 1000 }), false);
  assert.equal(g.isLandscape(camera), false);
});

test('file names become readable titles', () => {
  assert.equal(g.titleFromFile('sunset_lekki-beach 02.jpg'), 'Sunset Lekki Beach 02');
  assert.equal(g.titleFromFile('IMG_4412.JPG'), 'IMG 4412');
  assert.equal(g.titleFromFile('.jpg'), 'Untitled');
});

test('only Vercel Blob addresses are accepted as originals', () => {
  assert.equal(g.isBlobUrl('https://abc123.private.blob.vercel-storage.com/collection/a-xyz.jpg'), true);
  assert.equal(g.isBlobUrl('https://abc123.public.blob.vercel-storage.com/collection/a.jpg'), true);
  assert.equal(g.isBlobUrl('http://abc123.private.blob.vercel-storage.com/a.jpg'), false);
  assert.equal(g.isBlobUrl('https://evil.example.com/blob.vercel-storage.com/a.jpg'), false);
  assert.equal(g.isBlobUrl('https://private.blob.vercel-storage.com.evil.com/a.jpg'), false);
  assert.equal(g.isBlobUrl('not a url'), false);
});
