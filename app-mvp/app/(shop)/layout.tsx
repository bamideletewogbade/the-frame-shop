// Storefront styles. Shop only: the root layout loads the shared base.css.
import '../globals.css';
import { AccountProvider } from '@/components/account';
import { CartProvider } from '@/components/cart';
import { CatalogueProvider } from '@/components/catalogue';
import { liveProducts } from '@/lib/products';
import { Masthead, SiteFooter } from '@/components/chrome';
import { Concierge } from '@/components/concierge';
import { WhatsAppFloat } from '@/components/whatsapp-float';
import { AI_ENABLED } from '@/lib/features';
import { ScrollMotion } from '@/components/scroll-motion';
import { getSettings } from '@/lib/settings';
import { CampaignBanner, CampaignSync } from '@/components/campaign';
import { campaignRevision } from '@/lib/campaign-revision';

// Catalogue changes must be visible without a redeployment.
export const dynamic = 'force-dynamic';

/**
 * Account OUTSIDE cart, deliberately. The cart drawer needs to know who is
 * signed in so it can send them to checkout or ask them to sign in first;
 * nothing about the account needs to know what is in the cart.
 */
export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  // The live catalogue, read once here for everything in the browser that
  // needs it (the cart, mostly). See components/catalogue.tsx.
  const products = await liveProducts();
  const { campaign } = await getSettings();
  const now = Date.now();
  const revision = await campaignRevision(campaign, now);
  return (
    <CatalogueProvider products={products}>
    <AccountProvider>
    <CartProvider>
      <ScrollMotion />
      <Masthead />
      <CampaignSync revision={revision} />
      <CampaignBanner campaign={campaign} now={now} />
      {children}
      <SiteFooter />
      {/* AI is off for now (lib/features.ts): a plain WhatsApp button instead of the AI chat. */}
      {AI_ENABLED ? <Concierge /> : <WhatsAppFloat />}
    </CartProvider>
    </AccountProvider>
    </CatalogueProvider>
  );
}
