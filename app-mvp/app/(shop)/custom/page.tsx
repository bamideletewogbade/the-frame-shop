import { CustomFrame } from '@/components/custom-frame';
import { money } from '@/data/catalogue';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Custom framing | The Frame Shop',
  description: 'Frame your own photo or artwork at any size. See it to scale on a wall, choose the finish, and see the price straight away. Delivered nationwide from Lagos.',
};

const STEPS = [
  { title: 'Upload or bring it', detail: 'A photo from your phone, or a print, painting or certificate you already have.' },
  { title: 'Choose size and finish', detail: 'See it to scale on a wall and the price as you go.' },
  { title: 'We make and deliver', detail: 'Checked by a person first, then framed and delivered nationwide.' },
];

/**
 * The custom framing page: what happens, the builder, and the answers people
 * ask on WhatsApp before ordering. Rates come from Settings in the back office.
 */
export default async function CustomPage() {
  const { custom, payments } = await getSettings();
  const deposit = payments.depositPct > 0 && payments.depositPct < 100 ? payments.depositPct : 0;

  const faq = [
    { q: 'How long does it take?', a: `About ${custom.leadDays} working days to make, then delivery: 2 to 4 days in Lagos, and quoted for the rest of Nigeria before you pay.` },
    { q: 'What photo do I need?', a: 'The original from your phone or camera is best, not a screenshot or one saved from WhatsApp, which are compressed. The page tells you how well your photo will print at the size you choose.' },
    { q: 'Can I bring something I already have?', a: 'Yes. Choose "I have the artwork", then bring it to the shop at 60 Shipeolu Street, Palmgrove, or we arrange pickup. Measure the artwork and choose the frame size around it.' },
    { q: 'How do I pay?', a: deposit ? `Nothing is charged when you order. Once the shop confirms, you can pay a ${deposit}% down payment or the full amount, by card or transfer.` : 'Nothing is charged when you order. Once the shop confirms, you pay by card or transfer.' },
    { q: 'Something unusual?', a: 'Jerseys, mirrors, canvases, very large pieces or a whole wall: message us on WhatsApp with a photo and we will quote it.' },
  ];

  return (
    <main className="cf-page">
      <header className="shop-band">
        <div className="shell">
          <p className="shop-crumbs"><a href="/">Home</a> › Custom framing</p>
          <h1>Custom framing</h1>
          <p className="shop-band-lede">
            Your photo or artwork, any size from {custom.minInches} to {custom.maxInches} inches
            {custom.enabled ? `, from ${money(custom.minimumMinor)}` : ''}.
          </p>
        </div>
      </header>

      <div className="shell">
        <ol className="cf-how">
          {STEPS.map((step, index) => (
            <li key={step.title}><span>{index + 1}</span><div><b>{step.title}</b><small>{step.detail}</small></div></li>
          ))}
        </ol>

        <CustomFrame pricing={custom} />

        <section className="cf-faq" aria-label="Questions">
          <h2>Questions people ask</h2>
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
