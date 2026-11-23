import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

/**
 * Search engines may read the shop. The back office, the API and the pages
 * that belong to one customer (checkout, payment, their orders, a quote sent
 * to them) are kept out.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api/', '/checkout', '/pay/', '/account', '/quote', '/review/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
