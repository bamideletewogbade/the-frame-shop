import { loadStore } from '@/lib/repo';
import { dbError } from '@/lib/db';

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
    const store = await loadStore();
    return Response.json(store, {
      headers: { 'cache-control': 'no-store' },
    });
  } catch (error) {
    console.error('[admin/data]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}
