import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { storageReady } from '@/lib/gallery';

/**
 * Hands the admin page a short-lived token to send one original straight to
 * the private Blob store. The file goes from her browser to storage, never
 * through this server, so Vercel's 4.5 MB request limit does not apply.
 *
 * Signed-in admins only: proxy.ts guards everything under /api/admin.
 */
const MAX_BYTES = 100 * 1024 * 1024;

export async function POST(request: Request) {
  if (!storageReady()) return Response.json({ error: 'Image storage is not connected yet.' }, { status: 503 });
  try {
    const body = (await request.json()) as HandleUploadBody;
    const result = await handleUpload({
      request,
      body,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith('collection/')) throw new Error('Uploads go to the collection folder.');
        return {
          allowedContentTypes: ['image/jpeg', 'image/png', 'image/tiff', 'image/webp'],
          maximumSizeInBytes: MAX_BYTES,
          addRandomSuffix: true,
        };
      },
    });
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'The upload could not start.' }, { status: 400 });
  }
}
