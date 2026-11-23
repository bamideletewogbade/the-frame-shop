import { CustomFrame } from '@/components/custom-frame';
import { getSettings } from '@/lib/settings';
import { lagosTime, outsideTime } from '@/data/settings';
import { shopGalleryOrSamples } from '@/lib/gallery';
import type { GalleryImage } from '@/data/gallery';
import { sellsCanvas } from '@/data/custom-frame';
import { pageMeta } from '@/lib/seo';
import { reviewsForProduct } from '@/lib/reviews';
import { ReviewList } from '@/components/review-list';

export const dynamic = 'force-dynamic';

export const metadata = pageMeta({
  title: 'Custom framing in Lagos | The Frame Shop',
  description: 'Pick one of our pictures, printed and framed or as a print only. Choose a size and see the price straight away. Delivered nationwide from Lagos.',
  path: '/custom',
});

export default async function CustomPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { custom, zones, business, delivery } = await getSettings();
  const query = await searchParams;
  // The shop's published pictures, or the ten samples until some are uploaded.
  const [gallery, reviews]: [GalleryImage[], Awaited<ReturnType<typeof reviewsForProduct>>] = await Promise.all([shopGalleryOrSamples(), reviewsForProduct('custom-frame')]);
  const chosen = typeof query.image === 'string' ? query.image : '';

  const faq = [
    { q: 'How long does it take?', a: `Production takes ${custom.leadDays} working ${custom.leadDays === 1 ? 'day' : 'days'}. After that, delivery within Lagos is ${lagosTime(delivery)}, and outside Lagos takes ${outsideTime(delivery)}, depending on distance. You can also pick it up at ${business.address}.` },
    { q: 'Why can’t I select certain sizes?', a: 'Each image has a maximum print size at which it can maintain its sharpness and quality. Larger sizes are automatically disabled if the image cannot support them, ensuring that every print comes out clear, sharp and beautiful.' },
    ...(sellsCanvas(custom) ? [{ q: 'Can I order the print without a frame?', a: 'Yes. Select "Print only" above and we print your picture on canvas, without a frame.' }] : []),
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
        <CustomFrame gallery={gallery} initialImage={gallery.some((image) => image.id === chosen) ? chosen : ''} pricing={custom} zones={zones} delivery={delivery} shopAddress={business.address} whatsapp={business.whatsapp} />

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

      {/* Reviews from orders that had a custom frame on them. */}
      <ReviewList reviews={reviews} title="Custom framing reviews" />
    </main>
  );
}
