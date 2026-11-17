/**
 * The image collection, database and storage side.
 *
 * Originals sit in a private Vercel Blob store: every read goes through this
 * server with the store's token, so a print-quality file is never one link
 * away from being copied. The shop only ever sees the web copy kept in
 * Postgres. The rules for what prints sharply are in data/gallery.ts.
 */

import { del, get } from '@vercel/blob';
import { db } from '@/lib/db';
import { SAMPLE_GALLERY, sampleImage, type GalleryAdminImage, type GalleryImage } from '@/data/gallery';

type Row = Record<string, unknown>;

/** Uploads need the store's read-write token, added when the store is connected to the Vercel project. */
export const storageReady = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

const shopImage = (row: Row): GalleryImage => ({
  id: String(row.id),
  title: String(row.title),
  category: String(row.category ?? ''),
  widthPx: Number(row.width_px),
  heightPx: Number(row.height_px),
});

const adminImage = (row: Row): GalleryAdminImage => ({
  ...shopImage(row),
  published: Boolean(row.published),
  sort: Number(row.sort) || 0,
  originalBytes: Number(row.original_bytes) || 0,
  createdAt: new Date(String(row.created_at)).toISOString(),
});

/** Published pictures, in the shop's order: by sort, then oldest first so new uploads join the end. */
export async function listShopGallery(): Promise<GalleryImage[]> {
  const rows = await db()`
    select id, title, category, width_px, height_px from gallery_images
    where published order by sort, created_at` as Row[];
  return rows.map(shopImage);
}

/** What the shop page offers: the published collection, or the ten samples while it is empty or unreachable. */
export async function shopGalleryOrSamples(): Promise<GalleryImage[]> {
  const real = await listShopGallery().catch(() => []);
  return real.length ? real : SAMPLE_GALLERY.map(({ src: _src, ...image }) => image);
}

/** The picture an order may name: a published one, or a sample while samples are what the shop shows. */
export async function orderableGalleryImage(id: string): Promise<(GalleryImage & { originalUrl: string; sample?: boolean }) | null> {
  const sample = sampleImage(id);
  if (!sample) return shopGalleryImage(id).catch(() => null);
  if ((await listShopGallery().catch(() => [])).length) return null;
  const { src, ...image } = sample;
  return { ...image, originalUrl: src, sample: true };
}

export async function listAdminGallery(): Promise<GalleryAdminImage[]> {
  const rows = await db()`
    select id, title, category, width_px, height_px, published, sort, original_bytes, created_at
    from gallery_images order by sort, created_at` as Row[];
  return rows.map(adminImage);
}

/** One picture the shop may sell: published, with its original's address for the order note. */
export async function shopGalleryImage(id: string): Promise<(GalleryImage & { originalUrl: string }) | null> {
  if (!/^[a-z0-9-]{8,64}$/.test(id)) return null;
  const rows = await db()`
    select id, title, category, width_px, height_px, original_url from gallery_images
    where id = ${id} and published` as Row[];
  return rows[0] ? { ...shopImage(rows[0]), originalUrl: String(rows[0].original_url) } : null;
}

export async function createGalleryImage(input: {
  title: string; category: string; originalUrl: string; originalBytes: number; widthPx: number; heightPx: number; preview: Uint8Array;
}): Promise<GalleryAdminImage> {
  const id = crypto.randomUUID();
  let binary = '';
  for (const byte of input.preview) binary += String.fromCharCode(byte);
  const rows = await db()`
    insert into gallery_images (id, title, category, original_url, original_bytes, width_px, height_px, preview, sort)
    values (${id}, ${input.title}, ${input.category}, ${input.originalUrl}, ${input.originalBytes}, ${input.widthPx}, ${input.heightPx},
      decode(${btoa(binary)}, 'base64'), (select coalesce(max(sort), 0) + 1 from gallery_images))
    returning id, title, category, width_px, height_px, published, sort, original_bytes, created_at` as Row[];
  return adminImage(rows[0]);
}

export async function updateGalleryImage(id: string, patch: { title?: string; category?: string; published?: boolean; sort?: number }) {
  const rows = await db()`
    update gallery_images set
      title = coalesce(${patch.title ?? null}, title),
      category = coalesce(${patch.category ?? null}, category),
      published = coalesce(${patch.published ?? null}, published),
      sort = coalesce(${patch.sort ?? null}, sort)
    where id = ${id}
    returning id, title, category, width_px, height_px, published, sort, original_bytes, created_at` as Row[];
  return rows[0] ? adminImage(rows[0]) : null;
}

/** Removes the row first, then the original. A failed storage delete leaves an orphan file, never a broken listing. */
export async function deleteGalleryImage(id: string) {
  const rows = await db()`delete from gallery_images where id = ${id} returning original_url` as Row[];
  if (!rows[0]) return false;
  if (storageReady()) {
    await del(String(rows[0].original_url)).catch((error) => console.error('[gallery] original not deleted', error instanceof Error ? error.message : error));
  }
  return true;
}

export async function galleryPreview(id: string): Promise<Uint8Array | null> {
  if (!/^[a-z0-9-]{8,64}$/.test(id)) return null;
  const rows = await db()`select encode(preview, 'base64') as data from gallery_images where id = ${id}` as Row[];
  if (!rows[0]) return null;
  const binary = atob(String(rows[0].data).replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** The print-quality original, streamed from the private store for the admin and workshop. */
export async function galleryOriginal(id: string) {
  const rows = await db()`select title, original_url from gallery_images where id = ${id}` as Row[];
  if (!rows[0] || !storageReady()) return null;
  const file = await get(String(rows[0].original_url), { access: 'private' });
  return file ? { title: String(rows[0].title), file } : null;
}
