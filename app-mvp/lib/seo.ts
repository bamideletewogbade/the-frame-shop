import type { Metadata } from 'next';
import type { Business } from '@/data/settings';
import { artworkUrl, type Product } from '@/data/catalogue';
import { summarise, type Review } from '@/data/reviews';
import { AREAS_SERVED, SHOP_SUMMARY, STORE_HOURS, googleProfileUrl, type Faq } from '@/data/shop-info';

/**
 * The address search engines should know the shop by. Production sets
 * PUBLIC_BASE_URL to https://theframestore.com.ng; the fallback keeps canonical
 * links and the sitemap pointing at the real domain if it is ever missing.
 */
export const SITE_URL = (process.env.PUBLIC_BASE_URL || 'https://theframestore.com.ng').replace(/\/+$/, '');
export const SITE_NAME = 'The Frame Shop';
export const INSTAGRAM = 'https://www.instagram.com/theframe_shop/';
const DEFAULT_IMAGE = '/artwork/hero-large-frames.jpg';

export const absolute = (path: string) => new URL(path, `${SITE_URL}/`).toString();

/** A product's photograph as a full address: a file in /artwork, or an uploaded image's own URL. */
export const productImageUrl = (image: string) => (/^https?:\/\//i.test(image) ? image : absolute(artworkUrl(image)));

/**
 * Title, description, canonical link and the share card for one page.
 * Next replaces openGraph as a whole when a page sets it, so every page builds
 * its own here rather than inheriting the home page's title in the share card.
 */
export function pageMeta(input: { title: string; description: string; path: string; image?: string }): Metadata {
  const image = input.image || DEFAULT_IMAGE;
  return {
    title: input.title,
    description: input.description,
    alternates: { canonical: input.path },
    openGraph: {
      title: input.title,
      description: input.description,
      url: input.path,
      siteName: SITE_NAME,
      locale: 'en_NG',
      type: 'website',
      images: [{ url: image }],
    },
    twitter: { card: 'summary_large_image', title: input.title, description: input.description, images: [image] },
  };
}

/** Stops `<` in shop-typed text from closing the script tag early. */
export const jsonLd = (data: object) => JSON.stringify(data).replace(/</g, '\\u003c');

/**
 * The shop as a local business, for the home page. No `geo`: the shop's
 * coordinates are not recorded anywhere, and invented ones would put the pin
 * in the wrong street. The Google profile is added once the review link is
 * saved in Admin, Settings.
 */
export function storeSchema(business: Business) {
  const [street, ...rest] = business.address.split(',').map((part) => part.trim()).filter(Boolean);
  const phone = business.whatsapp ? `+${business.whatsapp.replace(/\D/g, '')}` : undefined;
  const google = googleProfileUrl(business.googleReviewUrl);
  return {
    '@context': 'https://schema.org',
    '@type': 'Store',
    '@id': `${SITE_URL}/#store`,
    name: business.name || SITE_NAME,
    description: SHOP_SUMMARY,
    url: SITE_URL,
    image: absolute(DEFAULT_IMAGE),
    logo: absolute('/icon.svg'),
    telephone: phone,
    priceRange: '₦₦',
    currenciesAccepted: 'NGN',
    address: street ? {
      '@type': 'PostalAddress',
      streetAddress: [street, ...rest.slice(0, -1)].join(', '),
      addressLocality: rest.at(-1) || 'Lagos',
      addressRegion: 'Lagos',
      addressCountry: 'NG',
    } : undefined,
    openingHoursSpecification: [{
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: STORE_HOURS.days.map((day) => `https://schema.org/${day}`),
      opens: STORE_HOURS.opens,
      closes: STORE_HOURS.closes,
    }],
    areaServed: AREAS_SERVED.map((area) => ({ '@type': area.type, name: area.name })),
    hasMap: google || undefined,
    sameAs: google ? [INSTAGRAM, google] : [INSTAGRAM],
  };
}

/** Questions and answers as FAQPage data, from the same text the page shows. */
export function faqSchema(faq: Faq[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.link ? `${item.a} ${item.link.label}: ${absolute(item.link.href)}` : item.a },
    })),
  };
}

/**
 * One piece, with its price and whether it can be bought. Stars are added only
 * from approved customer reviews that are also shown on the same page, which
 * is what Google requires.
 */
export function productSchema(product: Product, soldOut: boolean, reviews: Review[] = []) {
  const summary = summarise(reviews);
  return {
    ...(summary ? {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: summary.average, reviewCount: summary.count, bestRating: 5, worstRating: 1 },
      review: reviews.slice(0, 10).map((review) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: review.name },
        datePublished: review.createdAt.slice(0, 10),
        reviewBody: review.body || undefined,
        reviewRating: { '@type': 'Rating', ratingValue: review.rating, bestRating: 5, worstRating: 1 },
      })),
    } : {}),
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.blurb || undefined,
    image: product.image ? [productImageUrl(product.image)] : undefined,
    sku: product.slug,
    brand: { '@type': 'Brand', name: SITE_NAME },
    color: product.finish || undefined,
    size: product.sizeLabel || undefined,
    offers: {
      '@type': 'Offer',
      url: absolute(`/shop/${product.slug}`),
      priceCurrency: 'NGN',
      price: (product.priceMinor / 100).toFixed(2),
      priceValidUntil: product.saleEndsOn || undefined,
      availability: soldOut ? 'https://schema.org/OutOfStock' : product.madeToOrder ? 'https://schema.org/MadeToOrder' : 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@id': `${SITE_URL}/#store` },
    },
  };
}
