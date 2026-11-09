import { db } from './db';
import { designImageIds, type WallDesign } from '@/data/wall-design';

export async function verifyDesignImages(design: WallDesign | null) {
  const ids = [...new Set(designImageIds(design))];
  if (!ids.length) return;
  const rows = await db()`select id from wall_images where id = any(${ids})` as Record<string, unknown>[];
  if (rows.length !== ids.length) throw new Error('A room photo or mockup is missing. Upload it again.');
}

export async function wallImage(id: string): Promise<Response> {
  const rows = await db()`select mime, encode(bytes, 'base64') as data from wall_images where id = ${id}` as Record<string, unknown>[];
  if (!rows.length) return Response.json({ error: 'Image not found.' }, { status: 404 });
  const bytes = Uint8Array.from(atob(String(rows[0].data).replace(/\s/g, '')), (char) => char.charCodeAt(0));
  return new Response(bytes, { headers: {
    'content-type': String(rows[0].mime), 'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff', 'content-disposition': 'inline',
  } });
}
