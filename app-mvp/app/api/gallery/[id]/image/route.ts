import { galleryPreview } from '@/lib/gallery';

/**
 * The web copy of a collection picture. Every upload gets a fresh id, so the
 * bytes behind an address never change and a year's caching is safe, the same
 * rule as /api/images/[id].
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const bytes = await galleryPreview(id);
    if (!bytes) return new Response('Not found', { status: 404 });
    return new Response(bytes as unknown as BodyInit, {
      headers: {
        'content-type': 'image/jpeg',
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('[gallery image]', error instanceof Error ? error.message : error);
    return new Response('Unavailable', { status: 503 });
  }
}
