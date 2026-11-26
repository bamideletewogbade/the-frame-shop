import type { MetadataRoute } from 'next';
import { liveProducts } from '@/lib/products';
import { SITE_URL } from '@/lib/seo';
import { getSettings } from '@/lib/settings';
import { campaignPhase } from '@/data/campaign';

// Built on each request, so a piece added in the back office is listed
// without a redeploy (and the build never needs the database).
export const dynamic = 'force-dynamic';

const PAGES: Array<{ path: string; priority: number; changeFrequency: 'daily' | 'weekly' | 'monthly' }> = [
  { path: '', priority: 1, changeFrequency: 'daily' },
  { path: '/shop', priority: 0.9, changeFrequency: 'daily' },
  { path: '/custom', priority: 0.8, changeFrequency: 'weekly' },
  { path: '/collection', priority: 0.6, changeFrequency: 'weekly' },
  { path: '/faq', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/projects', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/inspiration', priority: 0.5, changeFrequency: 'monthly' },
  { path: '/try', priority: 0.4, changeFrequency: 'monthly' },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // A database hiccup still returns the main pages rather than an error.
  const [products, settings] = await Promise.all([liveProducts().catch(() => []), getSettings().catch(() => null)]);
  // The collection page only has something to show while a campaign is announced or running.
  const campaignOn = settings ? ['teaser', 'live'].includes(campaignPhase(settings.campaign, Date.now())) : false;
  return [
    ...PAGES.filter((page) => page.path !== '/collection' || campaignOn)
      .map((page) => ({ url: `${SITE_URL}${page.path}`, changeFrequency: page.changeFrequency, priority: page.priority })),
    ...products.map((product) => ({ url: `${SITE_URL}/shop/${product.slug}`, changeFrequency: 'weekly' as const, priority: 0.7 })),
  ];
}
