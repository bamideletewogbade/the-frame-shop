import { CustomFrame } from '@/components/custom-frame';
import { getSettings } from '@/lib/settings';
import { dayRange } from '@/data/settings';
import { shopGalleryOrSamples } from '@/lib/gallery';
import type { GalleryImage } from '@/data/gallery';
import { sellsCanvas } from '@/data/custom-frame';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Custom framing | The Frame Shop',
  description: 'Pick one of our pictures, printed and framed or as a print only. Choose a size and see the price straight away. Delivered nationwide from Lagos.',
};

export default async function CustomPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { custom, zones, business, delivery } = await getSettings();
  const query = await searchParams;
  // The shop's published pictures, or the ten samples until some are uploaded.
  const gallery: GalleryImage[] = await shopGalleryOrSamples();
  const chosen = typeof query.image === 'string' ? query.image : '';

  const faq = [
    { q: 'How long does it take?', a: `About ${custom.leadDays} working days in our workshop, plus ${dayRange(delivery.lagosMin, delivery.lagosMax)} working days for Lagos delivery or ${dayRange(delivery.nationwideMin, delivery.nationwideMax)} nationwide (or studio pickup at ${business.address}).` },
    { q: 'Why can I not choose some sizes?', a: 'Each picture prints sharply up to a certain size. Sizes bigger than that are switched off for that picture, so every print comes out clear.' },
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
    </main>
  );
}
