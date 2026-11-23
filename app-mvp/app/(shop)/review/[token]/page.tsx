import { ReviewForm } from '@/components/review-form';
import { orderForInvite } from '@/lib/reviews';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Review your order | The Frame Shop',
  robots: { index: false, follow: false },
};

/**
 * The private page a customer reaches from the link the shop sends after
 * delivery. The link is the only key: whoever has it can review that order.
 */
export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [order, { business }] = await Promise.all([orderForInvite(token).catch(() => null), getSettings()]);

  if (!order) {
    return (
      <main className="shell section rv-page">
        <h1>This review link is not working</h1>
        <p className="rv-lede">It may have been typed wrongly. Message us on WhatsApp and we will send you a new one.</p>
        <a className="btn btn-line" href="https://wa.me/2348168572880" target="_blank" rel="noreferrer">Message us on WhatsApp</a>
      </main>
    );
  }

  return (
    <main className="shell section rv-page">
      <p className="eyebrow">Order {order.reference}</p>
      <h1>{order.firstName ? `How did we do, ${order.firstName}?` : 'How did we do?'}</h1>
      <p className="rv-lede">
        {order.items.length ? `Your order: ${order.items.join(', ')}. ` : ''}
        Your review helps other customers choose, and helps us do better. We read every one before it goes on the website.
      </p>
      {order.status === 'cancelled' ? (
        <p className="rv-note">This order was cancelled, so there is nothing to review.</p>
      ) : order.status !== 'delivered' ? (
        <p className="rv-note">You can review your order once it has reached you. Keep this link and come back then.</p>
      ) : (
        <ReviewForm token={token} suggestedName={order.suggestedName} existing={order.review} googleUrl={business.googleReviewUrl} />
      )}
    </main>
  );
}
