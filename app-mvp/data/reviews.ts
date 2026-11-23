/**
 * Customer reviews, as the site and the back office read them. Safe to import
 * anywhere: no database in here. The queries are in lib/reviews.ts.
 *
 * One review per order. The customer gives the order one overall rating (the
 * number that counts), and may also rate the piece, the delivery and the
 * service, write a few words and add a photo of it on their wall.
 */

export type ReviewStatus = 'pending' | 'approved' | 'hidden';

export type Review = {
  id: string;
  orderId: string;
  /** As shown: "Tolu, Lekki". */
  name: string;
  rating: number;
  productRating: number | null;
  deliveryRating: number | null;
  serviceRating: number | null;
  body: string;
  hasPhoto: boolean;
  status: ReviewStatus;
  createdAt: string;
  /** Product slugs on the order, so a review shows on each piece's page. */
  products: string[];
  /** The pieces by name, for the back office. */
  items: string[];
};

export const ASPECTS = [
  { key: 'productRating', label: 'The piece' },
  { key: 'deliveryRating', label: 'Delivery' },
  { key: 'serviceRating', label: 'Service' },
] as const;

export const REVIEW_TEXT_MAX = 1500;

/** "tolu" or "TOLU" reads "Tolu". */
export const firstName = (customerName: string) => {
  const first = customerName.trim().split(/\s+/)[0] ?? '';
  return first ? first[0].toUpperCase() + first.slice(1).toLowerCase() : '';
};

/** "Tolu, Lekki" from the order: the first name only, and the area if there is one. */
export function displayName(customerName: string, area: string) {
  const first = firstName(customerName) || 'A customer';
  const place = area.trim().split(',')[0]?.trim();
  return (place ? `${first}, ${place}` : first).slice(0, 60);
}

/** Average to one decimal and the count, or null with no reviews. */
export function summarise(reviews: Pick<Review, 'rating'>[]) {
  if (!reviews.length) return null;
  const total = reviews.reduce((sum, review) => sum + review.rating, 0);
  return { count: reviews.length, average: Math.round((total / reviews.length) * 10) / 10 };
}

/** A rating from a form: a whole number 1 to 5, or null. */
export function cleanRating(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/** "14 November 2026", in Lagos. */
export const reviewDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' });
