import { galleryOriginal } from '@/lib/gallery';

/**
 * Downloads a collection picture's print-quality original, for the workshop.
 * Signed-in admins only (proxy.ts); the file streams from the private store.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const found = await galleryOriginal(id);
    if (!found || found.file.statusCode !== 200) return new Response('Not found', { status: 404 });
    const extension = found.file.blob.pathname.split('.').pop() ?? 'jpg';
    const name = `${found.title.replace(/[^a-z0-9 ]/gi, '').trim().replace(/\s+/g, '-').toLowerCase() || 'original'}.${extension}`;
    return new Response(found.file.stream, {
      headers: {
        'content-type': found.file.blob.contentType,
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'private, no-store',
      },
    });
  } catch (error) {
    console.error('[gallery original]', error instanceof Error ? error.message : error);
    return new Response('Unavailable', { status: 503 });
  }
}
