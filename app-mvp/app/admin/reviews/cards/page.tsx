'use client';

import { useEffect, useState } from 'react';
import { LogoMark } from '@/components/logo';
import { QrCode } from '@/components/qr-code';
import { firstName } from '@/data/reviews';
import type { Order } from '@/data/admin-store';
import { fetchSettings, fetchStore } from '@/lib/admin-client';

/**
 * Thank-you cards, four to an A4 sheet, to cut and put in each package.
 *
 * Each card carries a QR code for THAT order's own review page, so the
 * customer scans it while unboxing and lands on a form that already knows
 * their order. If the shop's Google review link is saved in Settings, a second
 * code sends them to Google too.
 *
 * Opened as /admin/reviews/cards?ids=<order id>,<order id>
 */

type Card = { order: Order; url: string };

async function reviewLink(orderId: string) {
  const response = await fetch('/api/admin/reviews', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId }),
  });
  const data = await response.json().catch(() => ({})) as { url?: string; error?: string };
  if (!response.ok || !data.url) throw new Error(data.error || 'A review link could not be made.');
  return data.url;
}

export default function ThankYouCards() {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [google, setGoogle] = useState('');
  const [shop, setShop] = useState({ name: 'The Frame Shop', whatsapp: '' });
  const [error, setError] = useState('');

  useEffect(() => {
    const ids = (new URLSearchParams(window.location.search).get('ids') ?? '').split(',').map((id) => id.trim()).filter(Boolean);
    if (!ids.length) { setCards([]); setError('No orders were chosen. Open the cards from Deliveries or Reviews.'); return; }
    (async () => {
      try {
        const [{ store }, { settings }] = await Promise.all([fetchStore(), fetchSettings(false)]);
        setGoogle(settings.business.googleReviewUrl ?? '');
        setShop({ name: settings.business.name, whatsapp: settings.business.whatsapp });
        const orders = ids.map((id) => store.orders.find((order) => order.id === id)).filter((order): order is Order => Boolean(order));
        const made = await Promise.all(orders.map(async (order) => ({ order, url: await reviewLink(order.id) })));
        setCards(made);
        if (made.length < ids.length) setError('Some of those orders could not be found, so they have no card.');
      } catch (failure) {
        setCards([]);
        setError(failure instanceof Error ? failure.message : 'The cards could not be made.');
      }
    })();
  }, []);

  const phone = shop.whatsapp ? `0${shop.whatsapp.replace(/^234/, '')}` : '';

  return (
    <div className="tc-page">
      <div className="tc-tools">
        <a className="ad-btn" href="/admin/reviews">Back to Reviews</a>
        <button type="button" className="ad-btn ad-btn-primary" disabled={!cards?.length} onClick={() => window.print()}>
          Print {cards?.length ? `${cards.length} card${cards.length === 1 ? '' : 's'}` : 'cards'}
        </button>
        <p className="muted">Four cards fit on an A4 sheet. Cut along the faint lines.
          {google ? '' : ' Add your Google review link in Settings to put a Google QR code on each card too.'}</p>
        {error ? <p className="ad-fail" role="alert">{error}</p> : null}
        {!cards ? <p className="muted">Making the cards...</p> : null}
      </div>

      <div className="tc-sheet">
        {cards?.map(({ order, url }) => (
          <article className="tc-card" key={order.id}>
            <header>
              <LogoMark size={34} />
              <span>{shop.name}</span>
            </header>
            <h2>Thank you{firstName(order.customerName) ? `, ${firstName(order.customerName)}` : ''}.</h2>
            <p>We hope you love it on your wall. Tell us how we did: it takes a minute, and a photo is very welcome.</p>
            <div className={google ? 'tc-codes two' : 'tc-codes'}>
              <figure>
                <QrCode value={url} size={google ? 118 : 150} label={`QR code to review order ${order.reference}`} />
                <figcaption>Review your order</figcaption>
              </figure>
              {google ? (
                <figure>
                  <QrCode value={google} size={118} label="QR code to review the shop on Google" />
                  <figcaption>Review us on Google</figcaption>
                </figure>
              ) : null}
            </div>
            <footer>
              <span>Order {order.reference}</span>
              <span>theframestore.com.ng{phone ? ` · WhatsApp ${phone}` : ''}</span>
            </footer>
          </article>
        ))}
      </div>
    </div>
  );
}
