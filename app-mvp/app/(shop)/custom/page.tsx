import { CustomFrame } from '@/components/custom-frame';
import { CUSTOM_SPACE_PREVIEW_ENABLED } from '@/lib/features';
import { liveProducts } from '@/lib/products';
import { soldOut } from '@/data/catalogue';
import { getSettings } from '@/lib/settings';
import { dayRange } from '@/data/settings';
import { listShopGallery } from '@/lib/gallery';
import type { GalleryImage } from '@/data/gallery';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Custom framing | The Frame Shop',
  description: 'Frame your own photo or artwork at any size. Design it in the studio, choose your frame, and see the price straight away. Delivered nationwide from Lagos.',
};

export default async function CustomPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { custom, zones, business, delivery } = await getSettings();
  const query = await searchParams;
  // The collection is a bonus: without a database or the table, the studio works as before.
  const gallery: GalleryImage[] = await listShopGallery().catch(() => []);
  const chosen = typeof query.image === 'string' ? query.image : '';
  const pieces = !CUSTOM_SPACE_PREVIEW_ENABLED || custom.allowSpacePreview === false ? [] : (await liveProducts()).filter((p) => p.previewable && p.image && p.priceMinor > 0 && !soldOut(p));

  const faq = [
    { q: 'How long does it take?', a: `About ${custom.leadDays} working days in our workshop, plus ${dayRange(delivery.lagosMin, delivery.lagosMax)} working days for Lagos delivery or ${dayRange(delivery.nationwideMin, delivery.nationwideMax)} nationwide (or studio pickup at ${business.address}).` },
    { q: 'What photo quality works best?', a: 'Upload the original photo from your phone or camera rather than a screenshot. We check every image before printing and will let you know if we need a sharper copy.' },
    { q: 'Can I frame physical artwork I already own?', a: `Yes. Select "I have the artwork" below, then choose whether to drop it off at ${business.address} or have us arrange pickup.` },
    { q: 'How does payment work?', a: 'Pay in full securely by card or bank transfer after placing your order. Production begins once payment is confirmed.' },
  ];

  return (
    <main className="cf-page">
      <header className="shop-band">
        <div className="shell">
          <p className="shop-crumbs"><a href="/">Home</a> › Custom framing</p>
          <h1>{custom.studioTitle || "The framing studio"}</h1>
          <p className="lede">{custom.studioIntro}</p>
        </div>
      </header>

      <div className="shell">
        <CustomFrame gallery={gallery} initialImage={gallery.some((image) => image.id === chosen) ? chosen : ''} pieces={pieces} pricing={custom} zones={zones} delivery={delivery} shopAddress={business.address} whatsapp={business.whatsapp} />

        <section className="cf-faq" aria-label="Common questions">
          <h2>Common questions</h2>
          {faq.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </section>
      </div>
    </main>
  );
}
