import { AccountProvider } from '@/components/account';
import { CartProvider } from '@/components/cart';
import { CatalogueProvider } from '@/components/catalogue';
import { liveProducts } from '@/lib/products';
import { Masthead, SiteFooter } from '@/components/chrome';
import { Concierge } from '@/components/concierge';
import { ScrollMotion } from '@/components/scroll-motion';

/**
 * Account OUTSIDE cart, deliberately. The cart drawer needs to know who is
 * signed in so it can send them to checkout or ask them to sign in first;
 * nothing about the account needs to know what is in the cart.
 */
export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  // The live catalogue, read once here for everything in the browser that
  // needs it (the cart, mostly). See components/catalogue.tsx.
  const products = await liveProducts();
  return (
    <CatalogueProvider products={products}>
    <AccountProvider>
    <CartProvider>
      {/* A rolling line of what the shop actually does. It replaces the old
          preview banner in the same slot, so the masthead still sits under a
          dark strip and the page keeps its proportions. */}
      <div className="ticker" aria-hidden="true">
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <span key={copy}>
              <b>Sized for your wall</b><i /> Nationwide delivery<i /> <b>Ready to hang</b><i />
              Hotels and short-lets<i /> <b>Bespoke commissions</b><i /> Premium finish<i />
            </span>
          ))}
        </div>
      </div>
      <ScrollMotion />
      <Masthead />
      {children}
      <SiteFooter />
      <Concierge />
    </CartProvider>
    </AccountProvider>
    </CatalogueProvider>
  );
}
