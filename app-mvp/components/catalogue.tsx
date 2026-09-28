'use client';

import { useContext } from 'react';
import type { Product } from '@/data/catalogue';
import { stableContext } from '@/lib/stable-context';

/**
 * The live catalogue, for the parts of the shop that run in the browser.
 *
 * The shop layout reads it on the server and hands it down here, once per page.
 * The cart is the main reader: it stores slugs and quantities, and needs the
 * current name, price and picture to draw a line. It used to import the list
 * from data/catalogue.ts directly, which was fine while the catalogue was code
 * and wrong the day it moved to the database, because the cart would have kept
 * showing the old prices.
 *
 * Only live pieces arrive here. A slug in somebody's cart for a piece that has
 * since been hidden simply has no product, and the cart leaves the line out
 * rather than selling something the shop took down.
 */
const CatalogueContext = stableContext<Product[]>('catalogue', []);

export function CatalogueProvider({ products, children }: { products: Product[]; children: React.ReactNode }) {
  return <CatalogueContext.Provider value={products}>{children}</CatalogueContext.Provider>;
}

export function useCatalogue() {
  const products = useContext(CatalogueContext);
  return {
    products,
    productBySlug: (slug: string) => products.find((product) => product.slug === slug),
  };
}
