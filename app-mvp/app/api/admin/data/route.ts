import { loadStore } from '@/lib/repo';
import { dbError } from '@/lib/db';
import { allProducts } from '@/lib/products';

/**
 * The whole back office, in one request.
 *
 * Behind the passcode gate: proxy.ts matches /api/admin/:path* and answers 401
 * to anything unsigned, so this handler never has to check for itself.
 *
 * No caching. Everything here is somebody's order or somebody's phone number,
 * and a cached copy of either is both wrong and a privacy problem.
 */
export async function GET() {
  try {
    // Every product, drafts and hidden ones included: the back office is where
    // those are managed, and an order can be taken for any of them.
    const [store, products] = await Promise.all([loadStore(), allProducts()]);
    return Response.json({ ...store, products }, {
      headers: { 'cache-control': 'no-store' },
    });
  } catch (error) {
    console.error('[admin/data]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}
