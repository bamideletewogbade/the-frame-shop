'use client';

import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { daysUntil, type Order } from '@/data/admin-store';
import { ASPECTS, firstName, reviewDate, summarise, type Review, type ReviewStatus } from '@/data/reviews';
import { fetchSettings, fetchStore } from '@/lib/admin-client';
import { QrCode } from '@/components/qr-code';
import { waNumber } from '@/lib/phone';

/**
 * Reviews: ask for them, read them, and decide what goes on the website.
 *
 * Nothing a customer writes is public until it is approved here. Ask EVERY
 * customer, not only the happy ones: Google's rules forbid picking who gets
 * asked, and a shop with only five-star reviews is not believed anyway.
 */

const STARS = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

async function call(method: string, body?: object, query = '') {
  const response = await fetch(`/api/admin/reviews${query}`, {
    method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'That did not work. Try again.');
  return data;
}

const askText = (order: Order, url: string, google: string) =>
  `Hello ${firstName(order.customerName)}, thank you for your order ${order.reference} from The Frame Shop. `
  + `We would love to hear how you like it. It takes a minute, and a photo of it on your wall is very welcome: ${url}`
  + (google ? `\n\nIf you have a moment, a Google review helps us a lot too: ${google}` : '');

export default function AdminReviews() {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [scan, setScan] = useState<{ order: Order; url: string } | null>(null);
  const [google, setGoogle] = useState('');

  useEffect(() => {
    if (!scan) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setScan(null); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [scan]);

  useEffect(() => {
    call('GET').then((data) => setReviews(data.reviews as Review[])).catch((failure: Error) => { setReviews([]); setError(failure.message); });
    fetchStore().then((result) => { if (result.store) setOrders(result.store.orders); });
    fetchSettings(false).then(({ settings }) => setGoogle(settings.business.googleReviewUrl ?? '')).catch(() => {});
  }, []);

  if (!reviews) return <AdminShell current="/admin/reviews" title="Reviews">Loading...</AdminShell>;

  const reviewed = new Set(reviews.map((review) => review.orderId));
  const toAsk = orders
    .filter((order) => order.status === 'delivered' && !reviewed.has(order.id))
    .filter((order) => !order.deliveredAt || daysUntil(order.deliveredAt.slice(0, 10)) >= -60)
    .sort((a, b) => (b.deliveredAt ?? '').localeCompare(a.deliveredAt ?? ''));
  const waiting = reviews.filter((review) => review.status === 'pending');
  const live = reviews.filter((review) => review.status === 'approved');
  const hidden = reviews.filter((review) => review.status === 'hidden');
  const summary = summarise(live);

  async function getLink(order: Order) {
    setError('');
    try {
      const data = await call('POST', { orderId: order.id });
      setLinks((current) => ({ ...current, [order.id]: String(data.url) }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The link could not be made.');
    }
  }

  async function setStatus(review: Review, status: ReviewStatus) {
    setError('');
    const before = reviews;
    setReviews((list) => list && list.map((entry) => entry.id === review.id ? { ...entry, status } : entry));
    try {
      await call('PATCH', { id: review.id, status });
    } catch (failure) {
      setReviews(before);
      setError(failure instanceof Error ? failure.message : 'That change did not save.');
    }
  }

  async function remove(review: Review) {
    if (!window.confirm(`Delete ${review.name}'s review for good? This cannot be undone. Hide it instead if you might want it back.`)) return;
    setError('');
    try {
      await call('DELETE', undefined, `?id=${encodeURIComponent(review.id)}`);
      setReviews((list) => list && list.filter((entry) => entry.id !== review.id));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'That review was not deleted.');
    }
  }

  /** For a customer standing at the counter: the code fills the screen, they scan it with their own phone. */
  async function showQr(order: Order) {
    setError('');
    try {
      const url = links[order.id] ?? String((await call('POST', { orderId: order.id })).url);
      setLinks((current) => ({ ...current, [order.id]: url }));
      setScan({ order, url });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The QR code could not be made.');
    }
  }

  async function copy(id: string, text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(id); window.setTimeout(() => setCopied(''), 2000); } catch { /* the link is on screen to copy by hand */ }
  }

  const card = (review: Review) => (
    <div className="row rv-admin" key={review.id}>
      {review.hasPhoto ? (
        <a href={`/api/admin/reviews/${review.id}/photo`} target="_blank" rel="noreferrer" className="rv-admin-photo">
          <img src={`/api/admin/reviews/${review.id}/photo`} alt={`Photo from ${review.name}`} />
        </a>
      ) : null}
      <div className="rv-admin-body">
        <strong><span className="rv-admin-stars" aria-label={`${review.rating} out of 5`}>{STARS(review.rating)}</span> {review.name}</strong>
        <small className="muted">{reviewDate(review.createdAt)} · {review.items.join(', ') || 'Order'}</small>
        {review.body ? <p>{review.body}</p> : <p className="muted">No comment, stars only.</p>}
        {ASPECTS.some((aspect) => review[aspect.key]) ? (
          <small className="muted">{ASPECTS.filter((aspect) => review[aspect.key]).map((aspect) => `${aspect.label} ${review[aspect.key]}/5`).join(' · ')}</small>
        ) : null}
      </div>
      <div className="rv-admin-actions">
        {review.status !== 'approved' ? <button type="button" className="ad-btn ad-btn-primary" onClick={() => setStatus(review, 'approved')}>Put on website</button> : null}
        {review.status !== 'hidden' ? <button type="button" className="ad-btn" onClick={() => setStatus(review, 'hidden')}>{review.status === 'approved' ? 'Take down' : 'Hide'}</button> : null}
        <button type="button" className="ad-btn" onClick={() => remove(review)}>Delete</button>
      </div>
    </div>
  );

  return (
    <AdminShell current="/admin/reviews" title="Reviews" lead="Ask customers for a review after delivery, then choose which ones go on the website.">
      {error ? <p className="ad-fail" role="alert">{error}</p> : null}

      {scan ? (
        <div className="rv-scan" role="dialog" aria-modal="true" aria-labelledby="rv-scan-title" onClick={() => setScan(null)}>
          <div className="rv-scan-box" onClick={(event) => event.stopPropagation()}>
            <h2 id="rv-scan-title">{firstName(scan.order.customerName) ? `${firstName(scan.order.customerName)}, scan to review` : 'Scan to review'}</h2>
            <p className="muted">Open the camera on your phone and point it at the code.</p>
            <QrCode value={scan.url} size={260} label={`QR code to review order ${scan.order.reference}`} />
            <small className="muted">Order {scan.order.reference}</small>
            <button type="button" className="ad-btn ad-btn-primary" autoFocus onClick={() => setScan(null)}>Done</button>
          </div>
        </div>
      ) : null}

      <div className="ad-tiles">
        <div className={waiting.length ? 'tile alert' : 'tile'}><span>Waiting for you</span><strong>{waiting.length}</strong><small>Not on the website yet</small></div>
        <div className="tile"><span>On the website</span><strong>{live.length}</strong><small>{summary ? `${summary.average.toFixed(1)} out of 5 on average` : 'None yet'}</small></div>
        <div className="tile"><span>To ask</span><strong>{toAsk.length}</strong><small>Delivered, no review yet</small></div>
      </div>

      <div className="ad-panel">
        <header><h2>Waiting for you</h2><small>{waiting.length ? 'Read each one, then put it on the website or hide it' : 'Nothing new'}</small></header>
        {waiting.length ? waiting.map(card) : <p className="row muted">New reviews arrive here. Nothing shows on the website until you put it there.</p>}
      </div>

      <div className="ad-panel">
        <header>
          <h2>Ask for a review</h2>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <small>Delivered in the last 60 days</small>
            {toAsk.length ? <a className="ad-btn" href={`/admin/reviews/cards?ids=${toAsk.map((order) => order.id).join(',')}`}>Print all cards</a> : null}
          </div>
        </header>
        {toAsk.length ? toAsk.map((order) => {
          const url = links[order.id];
          const number = waNumber(order.phone);
          return (
            <div className="row rv-ask" key={order.id}>
              <div>
                <strong>{order.reference} · {order.customerName}</strong>
                <small className="muted">{order.items.map((item) => item.name).join(', ')}{order.deliveredAt ? ` · delivered ${reviewDate(order.deliveredAt)}` : ''}</small>
              </div>
              <div className="rv-admin-actions">
                {!url ? (
                  <button type="button" className="ad-btn" onClick={() => getLink(order)}>Get review link</button>
                ) : (
                  <>
                    {number ? <a className="ad-btn ad-btn-primary" href={`https://wa.me/${number}?text=${encodeURIComponent(askText(order, url, google))}`} target="_blank" rel="noreferrer">Send on WhatsApp</a> : null}
                    <button type="button" className="ad-btn" onClick={() => copy(order.id, askText(order, url, google))}>{copied === order.id ? 'Copied' : 'Copy message'}</button>
                  </>
                )}
                <button type="button" className="ad-btn" onClick={() => showQr(order)}>Show QR</button>
                <a className="ad-btn" href={`/admin/reviews/cards?ids=${encodeURIComponent(order.id)}`}>Print card</a>
              </div>
            </div>
          );
        }) : <p className="row muted">Every delivered order from the last 60 days has a review, or none have been delivered yet.</p>}
      </div>

      <div className="ad-panel">
        <header><h2>On the website</h2><small>{live.length} review{live.length === 1 ? '' : 's'}</small></header>
        {live.length ? live.map(card) : <p className="row muted">None yet.</p>}
      </div>

      {hidden.length ? (
        <div className="ad-panel">
          <header><h2>Hidden</h2><small>Customers cannot see these</small></header>
          {hidden.map(card)}
        </div>
      ) : null}
    </AdminShell>
  );
}
