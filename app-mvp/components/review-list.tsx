import { Star } from '@/lib/icons';
import { ASPECTS, reviewDate, summarise, type Review } from '@/data/reviews';

/** Stars as a picture, with the number written out for screen readers. */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  const rounded = Math.round(value);
  return (
    <span className="rv-show-stars" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} aria-hidden="true" className={n <= rounded ? 'on' : ''} />)}
    </span>
  );
}

/** "4.8 out of 5 · 12 reviews", or nothing when there are none. */
export function ReviewSummary({ reviews }: { reviews: Review[] }) {
  const summary = summarise(reviews);
  if (!summary) return null;
  return (
    <p className="rv-summary">
      <Stars value={summary.average} size={18} />
      <b>{summary.average.toFixed(1)}</b> out of 5 · {summary.count} review{summary.count === 1 ? '' : 's'}
    </p>
  );
}

function ReviewCard({ review }: { review: Review }) {
  const aspects = ASPECTS.filter((aspect) => review[aspect.key]);
  return (
    <article className="rv-card">
      {review.hasPhoto ? (
        <img src={`/api/reviews/${review.id}/photo`} alt={`${review.name}'s photo of their order`} loading="lazy" />
      ) : null}
      <div className="rv-card-body">
        <Stars value={review.rating} />
        {review.body ? <p className="rv-text">{review.body}</p> : null}
        {aspects.length ? (
          <ul className="rv-aspect-list">
            {aspects.map((aspect) => <li key={aspect.key}>{aspect.label} <b>{review[aspect.key]}/5</b></li>)}
          </ul>
        ) : null}
        <footer>
          <b>{review.name}</b> · Verified buyer · <time dateTime={review.createdAt}>{reviewDate(review.createdAt)}</time>
        </footer>
      </div>
    </article>
  );
}

/** A heading, the average and the reviews. Renders nothing when there are none. */
export function ReviewList({ reviews, title = 'Customer reviews', limit = 12 }: { reviews: Review[]; title?: string; limit?: number }) {
  if (!reviews.length) return null;
  return (
    <section className="shell section rv-list" aria-labelledby="reviews-heading">
      <div className="section-head"><h2 id="reviews-heading">{title}</h2></div>
      <ReviewSummary reviews={reviews} />
      <div className="rv-grid">
        {reviews.slice(0, limit).map((review) => <ReviewCard key={review.id} review={review} />)}
      </div>
    </section>
  );
}
