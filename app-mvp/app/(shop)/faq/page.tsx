import { MessageCircle } from '@/lib/icons';
import { getSettings } from '@/lib/settings';
import { shopFaq } from '@/data/shop-info';
import { faqSchema, jsonLd, pageMeta } from '@/lib/seo';

export const metadata = pageMeta({
  title: 'Questions and answers | The Frame Shop',
  description: 'Where the shop is, delivery across Nigeria, how long custom framing takes, how prices work and how to pay. The Frame Shop, Palmgrove, Lagos.',
  path: '/faq',
});

// Read on every request, so a delivery time or price changed in Settings shows here at once.
export const dynamic = 'force-dynamic';

/**
 * The questions customers ask before they buy, answered from the settings.
 * Linked from the footer only; the top nav stays Frames, Decor, Custom frame.
 * The same text goes into FAQPage structured data, which is what search
 * engines and AI assistants read.
 */
export default async function FaqPage() {
  const settings = await getSettings();
  const faq = shopFaq(settings);

  return (
    <main className="cf-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqSchema(faq)) }} />
      <header className="shop-band">
        <div className="shell">
          <p className="shop-crumbs"><a href="/">Home</a> › Questions and answers</p>
          <h1>Questions and answers</h1>
          <p className="lede">Delivery, prices, custom framing and paying, in plain words.</p>
        </div>
      </header>

      <div className="shell">
        <section className="cf-faq" aria-label="Questions and answers">
          {faq.map((item, index) => (
            <details key={item.q} open={index < 3}>
              <summary>{item.q}</summary>
              <p>
                {item.a}
                {item.link ? <> <a href={item.link.href}>{item.link.label}</a></> : null}
              </p>
            </details>
          ))}
        </section>

        <p style={{ margin: '32px 0 64px' }}>
          <a className="btn btn-solid" href={`https://wa.me/${settings.business.whatsapp}`} target="_blank" rel="noreferrer">
            <MessageCircle size={16} /> Another question? WhatsApp us
          </a>
        </p>
      </div>
    </main>
  );
}
