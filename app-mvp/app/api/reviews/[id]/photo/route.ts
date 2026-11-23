import { reviewPhoto } from '@/lib/reviews';

/** A customer's photo from an approved review. Anything else is "not found". */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const photo = await reviewPhoto(id, false);
    if (!photo) return new Response('Not found', { status: 404 });
    return new Response(photo.bytes as unknown as BodyInit, {
      headers: {
        'content-type': photo.mime,
        // Short, so a review Ope hides stops showing its photo within the hour.
        'cache-control': 'public, max-age=3600',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('[review photo]', error instanceof Error ? error.message : error);
    return new Response('Unavailable', { status: 503 });
  }
}
