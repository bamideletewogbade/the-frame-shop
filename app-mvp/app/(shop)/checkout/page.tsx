import { Checkout } from '@/components/checkout';

export const metadata = {
  title: 'Checkout | The Frame Shop',
  robots: { index: false, follow: false },
};

/** Checkout. The cart lives in the browser, so the page is all client side. */
export default function CheckoutPage() {
  return (
    <main className="ck-page">
      <div className="shell">
        <h1>Checkout</h1>
        <Checkout />
      </div>
    </main>
  );
}
