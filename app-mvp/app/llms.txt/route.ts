import { getSettings } from '@/lib/settings';
import { SITE_URL } from '@/lib/seo';
import { llmsTxt } from '@/data/shop-info';

// Read on every request (through the settings cache), so hours, delivery times
// and prices match the site. The build never needs the database.
export const dynamic = 'force-dynamic';

/** A short plain-text guide to the shop for AI assistants, at /llms.txt (llmstxt.org). */
export async function GET() {
  const settings = await getSettings();
  return new Response(llmsTxt(settings, SITE_URL), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
