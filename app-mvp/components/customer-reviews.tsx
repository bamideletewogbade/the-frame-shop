import { ArrowRight } from '@/lib/icons';
import type { Review } from '@/data/reviews';
import { ReviewList } from '@/components/review-list';

/**
 * The home page's customer section.
 *
 * Real reviews, once Ope has approved some. Until then, photographs of the
 * shop's pieces in customers' homes, from its own Instagram accounts
 * (@theframe_shop, and @decors_store for the decor side).
 */
const installs = [
  { image: 'ig-braided-portrait.jpg', title: 'A wall with personality', alt: 'Golden portrait artwork installed in a customer’s hallway', source: 'https://www.instagram.com/theframe_shop/p/DdRyJkWjOWe/', label: 'Frame Shop customer installation' },
  { image: 'ig-coastal-view.jpg', title: 'A little escape, at home', alt: 'Coastal artwork in a black frame on a finished wall', source: 'https://www.instagram.com/theframe_shop/p/DdRyJkWjOWe/', label: 'Frame Shop customer installation' },
  { image: 'ig-decor-shelves.jpg', title: 'The details bring it together', alt: 'A customer’s shelves styled with gold ornaments and decorative books', source: 'https://www.instagram.com/decors_store/p/DfcOxXDCOiI/', label: 'Decors Store customer post' },
];

export function CustomerReviews({ reviews }: { reviews: Review[] }) {
  if (reviews.length) return <ReviewList reviews={reviews} title="What our customers say" limit={6} />;

  return (
    <section className="customer-reviews" aria-labelledby="reviews-title">
      <div className="shell">
        <p className="eyebrow">In customers&apos; homes</p>
        <div className="home-head"><h2 id="reviews-title">At home with you.</h2></div>
        <p className="reviews-intro">Real spaces, with frames and decor from our shop, as shared on our Instagram.</p>
        <div className="reviews-grid">
          {installs.map((post) => (
            <a key={post.image} className="review-story" href={post.source} target="_blank" rel="noreferrer">
              <img src={`/artwork/${post.image}`} alt={post.alt} loading="lazy" width="720" height="960" />
              <small>{post.label}</small>
              <h3>{post.title}</h3>
              <span>View the post <ArrowRight size={14} /></span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
