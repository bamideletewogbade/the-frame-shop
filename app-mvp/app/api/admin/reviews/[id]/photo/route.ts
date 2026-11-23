import { reviewPhoto } from '@/lib/reviews';

/** Any review's photo, for Ope to see before she approves it. Behind the passcode (proxy.ts). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const photo = await reviewPhoto(id, true);
    if (!photo) return new Response('Not found', { status: 404 });
    return new Response(photo.bytes as unknown as BodyInit, {
      headers: { 'content-type': photo.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
    });
  } catch (error) {
    console.error('[admin review photo]', error instanceof Error ? error.message : error);
    return new Response('Unavailable', { status: 503 });
  }
}
