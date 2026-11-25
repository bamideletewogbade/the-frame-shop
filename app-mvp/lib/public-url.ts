/**
 * The address to put in anything a customer opens on their own phone: a review
 * QR code, a payment link, a price tag.
 *
 * The back office can run on localhost (local development) or on a vercel.app
 * preview address. Neither opens on a customer's phone, so links made there
 * point at the live shop instead. That is safe because local development uses
 * the live database (see CLAUDE.md), so a review or payment link made locally
 * exists on the live site too.
 *
 * No secrets and no server-only imports: used by API routes and pages alike.
 */
export const LIVE_SITE = 'https://theframestore.com.ng';

export function shareableOrigin(origin: string) {
  const clean = origin.replace(/\/+$/, '');
  return /localhost|127\.0\.0\.1|\[::1\]|vercel\.app/i.test(clean) ? LIVE_SITE : clean;
}
