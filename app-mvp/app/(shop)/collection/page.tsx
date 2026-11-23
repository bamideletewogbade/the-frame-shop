import { getSettings } from '@/lib/settings';
import { liveProducts } from '@/lib/products';
import { campaignPhase } from '@/data/campaign';
import { CampaignFeature } from '@/components/campaign';
import { ProductCard } from '@/components/product-card';
import { pageMeta } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata = pageMeta({
  title: 'The collection | The Frame Shop',
  description: 'Our latest collection of wall art and frames, chosen for Nigerian homes. See the pieces, sizes and prices, delivered from Lagos.',
  path: '/collection',
});

export default async function CollectionPage() {
  const [{ campaign, business }, products] = await Promise.all([getSettings(), liveProducts()]);
  const now = Date.now();
  const phase = campaignPhase(campaign, now);
  const selected = campaign.productIds.flatMap(id => products.filter(p => p.id === id));
  if (!['teaser', 'live'].includes(phase)) return <main className="shell home-section"><h1>Discover something for your walls</h1><p>Our current collection announcement has finished or is not yet open. There is still plenty to explore.</p><a className="campaign-cta" href="/shop">Browse the shop ↗</a></main>;
  return <main className="shell collection-page">
    <CampaignFeature campaign={campaign} now={now} full />
    <section id="collection-pieces" className="home-section">
      <div className="home-head"><h2>{phase === 'teaser' ? 'Something beautiful is on its way' : 'Meet the collection'}</h2></div>
      {phase === 'live' && selected.length ? <div className="grid">{selected.map(p => <ProductCard key={p.id} product={p} />)}</div> : <div className="collection-empty"><p>{phase === 'teaser' ? 'Come back at launch to explore the pieces, sizes and prices. Have a room in mind? Let us help you plan it.' : 'We are preparing the collection details. Message us for help with available pieces and packages.'}</p><a className="campaign-cta" href={`https://wa.me/${business.whatsapp}?text=${encodeURIComponent(`Hello, I’d like to know more about ${campaign.title}.`)}`} target="_blank" rel="noreferrer">Ask about the collection ↗</a></div>}
    </section>
  </main>;
}
