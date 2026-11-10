import { CustomFrame } from '@/components/custom-frame';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Custom framing | The Frame Shop',
  description: 'Frame your own photo or artwork at any size. Try it in a room, choose your frame, and see the price straight away. Delivered nationwide from Lagos.',
};

export default async function CustomPage() {
  const { custom, payments, zones, business } = await getSettings();
  const deposit = payments.depositPct > 0 && payments.depositPct < 100 ? payments.depositPct : 0;

  const faq = [
    { q: 'How long does it take?', a: `About ${custom.leadDays} working days in our workshop, plus 2–4 days for Lagos delivery (or studio pickup at ${business.address}).` },
    { q: 'What photo quality works best?', a: 'Upload the original photo from your phone or camera rather than a screenshot. We check every image before printing and will let you know if we need a sharper copy.' },
    { q: 'Can I frame physical artwork I already own?', a: `Yes. Select "I have the artwork" below, then choose whether to drop it off at ${business.address} or have us arrange pickup.` },
    { q: 'How does payment work?', a: deposit ? `Pay a ${deposit}% deposit or the full amount securely via Paystack (card, bank transfer, or USSD) right after placing your order.` : 'Pay securely via Paystack (card, bank transfer, or USSD) right after placing your order.' },
  ];

  return (
    <main className="cf-page">
      <header className="shop-band">
        <div className="shell">
          <p className="shop-crumbs"><a href="/">Home</a> › Custom framing</p>
          <h1>Custom framing</h1>
          <p className="lede">Frame your photo or artwork to your exact size. Preview it live and see the price immediately.</p>
        </div>
      </header>

      <div className="shell">
        <CustomFrame pricing={custom} zones={zones} shopAddress={business.address} whatsapp={business.whatsapp} />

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
