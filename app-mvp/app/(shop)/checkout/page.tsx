import { Checkout } from '@/components/checkout';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Checkout | The Frame Shop',
  robots: { index: false, follow: false },
};

export default async function CheckoutPage() {
  const { business, zones, delivery } = await getSettings();
  return (
    <main className="ck-page">
      <div className="shell">
        <h1>Checkout</h1>
        <Checkout zones={zones} delivery={delivery} shopAddress={business.address} whatsapp={business.whatsapp} />
      </div>
    </main>
  );
}
