import { listShopGallery } from '@/lib/gallery';

/**
 * The published image collection for the custom framing page. Titles, sizes
 * and pixel counts only: the originals are never listed here.
 */
export async function GET() {
  try {
    return Response.json({ images: await listShopGallery() }, { headers: { 'cache-control': 'public, s-maxage=60, stale-while-revalidate=600' } });
  } catch (error) {
    // No database, or the table is not created yet: the page simply shows no collection.
    console.error('[gallery]', error instanceof Error ? error.message : error);
    return Response.json({ images: [] }, { headers: { 'cache-control': 'no-store' } });
  }
}
