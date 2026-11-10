import { ArrowRight } from '@/lib/icons';

const reviews = [
  { image: 'ig-braided-portrait.jpg', title: 'A wall with personality', alt: 'Golden portrait artwork installed in a customer’s hallway', source: 'https://www.instagram.com/theframe_shop/p/DdRyJkWjOWe/', label: 'Frame Shop customer installation' },
  { image: 'ig-coastal-view.jpg', title: 'A little escape, at home', alt: 'Coastal artwork in a black frame on a finished wall', source: 'https://www.instagram.com/theframe_shop/p/DdRyJkWjOWe/', label: 'Frame Shop customer installation' },
  { image: 'ig-decor-shelves.jpg', title: 'The details bring it together', alt: 'A customer’s shelves styled with gold ornaments and decorative books', source: 'https://www.instagram.com/decors_store/p/DfcOxXDCOiI/', label: 'Decor Store customer review' },
];

export function CustomerReviews() {
  return (
    <section className="customer-reviews" aria-labelledby="reviews-title">
      <div className="shell">
        <p className="eyebrow">Customer reviews</p>
        <div className="home-head"><h2 id="reviews-title">At home with you.</h2></div>
        <p className="reviews-intro">Real spaces, with frames and decor from our shop. A look at the photos shared in our customer review posts.</p>
        <div className="reviews-grid">
          {reviews.map((review) => (
            <a key={review.image} className="review-story" href={review.source} target="_blank" rel="noreferrer">
              <img src={`/artwork/${review.image}`} alt={review.alt} loading="lazy" width="720" height="960" />
              <small>{review.label}</small>
              <h3>{review.title}</h3>
              <span>View the original post <ArrowRight size={14} /></span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
