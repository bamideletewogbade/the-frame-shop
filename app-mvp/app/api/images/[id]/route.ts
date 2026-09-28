import { loadImage } from '@/lib/products';

/**
 * A product photograph uploaded in the back office, served to the shop.
 *
 * Public, because it is a picture on a public product page. Cached for a year
 * and marked immutable: an id is a fresh UUID for every upload and is never
 * reused for different bytes, so replacing a photograph gives the product a new
 * address rather than changing what an old one returns. That is what makes a
 * year safe, and it means a phone on a slow connection downloads each picture
 * once.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9-]{8,64}$/.test(id)) return new Response('Not found', { status: 404 });

  try {
    const image = await loadImage(id);
    if (!image) return new Response('Not found', { status: 404 });
    return new Response(image.bytes as unknown as BodyInit, {
      headers: {
        'content-type': image.mime,
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('[images]', error instanceof Error ? error.message : error);
    return new Response('Unavailable', { status: 503 });
  }
}
