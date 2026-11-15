import { dbError } from '@/lib/db';
import { createGalleryImage, deleteGalleryImage, listAdminGallery, storageReady, updateGalleryImage } from '@/lib/gallery';
import { isBlobUrl } from '@/data/gallery';

/**
 * The image collection, back office side. Signed-in admins only (proxy.ts).
 *
 * POST is the second half of an upload: the original is already in the Blob
 * store, and this request carries its address and pixel size in the query and
 * the web copy (a JPEG under 2 MB the page made in the browser) as the body.
 */
const PREVIEW_MAX = 2 * 1024 * 1024;
const text = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fail = (error: unknown) => {
  const { status, message } = dbError(error);
  return Response.json({ error: message }, { status });
};

export async function GET() {
  try {
    return Response.json({ images: await listAdminGallery(), storage: storageReady() }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  const query = new URL(request.url).searchParams;
  const originalUrl = query.get('url') ?? '';
  const widthPx = Math.round(Number(query.get('w')));
  const heightPx = Math.round(Number(query.get('h')));
  const title = text(query.get('title'), 80) || 'Untitled';
  if (!isBlobUrl(originalUrl)) return Response.json({ error: 'The original is not in image storage.' }, { status: 400 });
  if (!(widthPx > 0 && heightPx > 0 && widthPx <= 100_000 && heightPx <= 100_000)) return Response.json({ error: 'The picture size could not be read.' }, { status: 400 });
  if (Number(request.headers.get('content-length')) > PREVIEW_MAX) return Response.json({ error: 'The web copy is too large.' }, { status: 413 });
  const preview = new Uint8Array(await request.arrayBuffer());
  if (!preview.length || preview.length > PREVIEW_MAX) return Response.json({ error: 'The web copy is missing or too large.' }, { status: 400 });
  if (!(preview[0] === 255 && preview[1] === 216 && preview[2] === 255)) return Response.json({ error: 'The web copy must be a JPEG.' }, { status: 400 });
  try {
    const image = await createGalleryImage({
      title,
      category: text(query.get('category'), 40),
      originalUrl,
      originalBytes: Math.max(0, Math.round(Number(query.get('bytes')) || 0)),
      widthPx,
      heightPx,
      preview,
    });
    return Response.json({ image }, { status: 201 });
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request) {
  const input = await request.json().catch(() => ({})) as Record<string, unknown>;
  const id = text(input.id, 64);
  const patch = {
    title: input.title === undefined ? undefined : text(input.title, 80) || undefined,
    category: input.category === undefined ? undefined : text(input.category, 40),
    published: typeof input.published === 'boolean' ? input.published : undefined,
    sort: Number.isInteger(input.sort) ? Number(input.sort) : undefined,
  };
  try {
    const image = await updateGalleryImage(id, patch);
    return image ? Response.json({ image }) : Response.json({ error: 'That picture is no longer in the collection.' }, { status: 404 });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  try {
    return (await deleteGalleryImage(id)) ? Response.json({ ok: true }) : Response.json({ error: 'That picture is no longer in the collection.' }, { status: 404 });
  } catch (error) {
    return fail(error);
  }
}
