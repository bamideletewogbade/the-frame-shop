'use client';

import { useEffect, useState } from 'react';
import { ArrowRight } from '@/lib/icons';
import { money } from '@/data/catalogue';
import { WallDesignReview } from '@/components/wall-design-review';
import type { WallDesign } from '@/data/wall-design';
import { quoteTotals } from '@/data/admin-store';
import type { QuoteStatus } from '@/data/admin-store';

/**
 * A quote the shop sent on WhatsApp, and the one button that turns it into an
 * order.
 *
 * THE TOKEN IS IN THE FRAGMENT, /quote#t=..., the same trick as the password
 * reset: a fragment never reaches a server, so the link is in nobody's access
 * log. Unlike the reset it stays in the address bar, because a customer opens
 * a quote more than once and a refresh should not lose it.
 *
 * ACCEPTING DOES NOT TAKE MONEY. It tells the shop yes and creates the order,
 * and the shop sends payment details on WhatsApp. That keeps a mis-tap cheap:
 * nothing is charged, and a person confirms before anything is made.
 */

type CustomerQuote = {
  revision: number;
  design: WallDesign | null;
  /** `pay` is present only once the quote is accepted and the shop has set its bank details. */
  shop: { name: string; whatsapp: string; pay: { bankName: string; accountName: string; accountNumber: string } | null };
  reference: string;
  customerName: string;
  area: string;
  title: string;
  rooms: number;
  items: { productSlug: string; name: string; sizeLabel: string; finish: string; qty: number; unitMinor: number }[];
  deliveryMinor: number;
  depositPct: number;
  leadDays: number;
  validUntil: string;
  note: string;
  status: QuoteStatus;
  orderReference: string;
  totals: { perRoom: number; pieces: number; total: number; deposit: number; balance: number };
};

const SHOP_WHATSAPP = '2348168572880';
const longDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export default function QuotePage() {
  const [token, setToken] = useState<string | null>(null);
  const [quote, setQuote] = useState<CustomerQuote | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [requestText, setRequestText] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { setSelected(quote?.design?.selectedOptionId ?? ''); setReviewed(false); }, [quote?.revision, quote?.design?.selectedOptionId]);

  async function call(action: 'view' | 'accept' | 'request-change', key: string) {
    const response = await fetch('/api/quote', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: key, action, revision: quote?.revision, optionId: selected, message: requestText }),
    });
    const data = await response.json().catch(() => ({})) as { quote?: CustomerQuote; error?: string };
    if (data.quote) setQuote(data.quote);
    if (!response.ok) setError(data.error || 'That did not work.');
    else if (action === 'request-change') { setNotice('Your request is saved for the shop.'); setRequestText(''); }
  }

  // Re-read on hashchange too: a second quote link opened in the same tab
  // changes only the fragment, which does not reload the page.
  useEffect(() => {
    const read = () => {
      const found = new URLSearchParams(window.location.hash.slice(1)).get('t') ?? '';
      setToken(found); setQuote(null); setError('');
      if (found) call('view', found).catch(() => setError('We could not reach the shop. Check your connection and try again.'));
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  async function accept() {
    if (!token || busy) return;
    setBusy(true); setError('');
    try { await call('accept', token); } catch {
      setError('We could not reach the shop. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  async function requestChange() {
    if (!token || busy || !requestText.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try { await call('request-change', token); } catch { setError('The request did not save. Please try again.'); }
    finally { setBusy(false); }
  }

  if (token === null || (token && !quote && !error)) {
    return <main className="shell section acc-page"><p className="acc-quiet">One moment...</p></main>;
  }

  if (!quote) {
    return (
      <main className="shell section acc-page">
        <p className="eyebrow">Your quote</p>
        <h1>{token ? 'We could not open this quote.' : 'This link is incomplete.'}</h1>
        <p className="acc-quiet">{error || 'Message the shop on WhatsApp and we will send it again.'}</p>
        <div className="hero-actions">
          <a className="btn btn-solid" href={`https://wa.me/${SHOP_WHATSAPP}`}>Message the shop <ArrowRight size={16} /></a>
        </div>
      </main>
    );
  }

  const { shop } = quote;
  const option = quote.design?.options.find((entry) => entry.id === (quote.design?.selectedOptionId || selected));
  const items = option?.items ?? quote.items;
  const totals = quoteTotals({ ...quote, items });
  const designReady = !quote.design || Boolean(option?.imageId && option.specification && quote.design.measurementsConfirmed && !quote.design.changeRequest && reviewed);
  const accepted = quote.status === 'accepted';
  const firstPayment = quote.depositPct > 0 ? totals.deposit : totals.total;
  const closed = quote.status === 'declined' || quote.status === 'expired';
  const askText = accepted
    ? shop.pay
      ? `Hello, I have paid for order ${quote.orderReference || quote.reference}. Here is my receipt.`
      : `Hello, I have accepted quote ${quote.reference}${quote.orderReference ? ` (order ${quote.orderReference})` : ''}. How do I pay the deposit?`
    : `Hello, I have a question about quote ${quote.reference}.`;

  return (
    <main className="shell section acc-page qp">
      <p className="eyebrow">Quote {quote.reference} · Revision {quote.revision}</p>
      <h1>{quote.title || `For ${quote.customerName}`}</h1>
      <p className="acc-quiet">
        {quote.title ? `For ${quote.customerName}. ` : ''}
        {closed ? 'This quote is closed.' : accepted ? 'You accepted this quote.' : `The price holds until ${longDate(quote.validUntil)}.`}
      </p>

      {quote.design ? <WallDesignReview design={quote.design} token={token || undefined} selected={selected}
        onSelect={(id) => { setSelected(id); setReviewed(false); }} rooms={quote.rooms} deliveryMinor={quote.deliveryMinor} depositPct={quote.depositPct} locked={accepted} /> : null}
      {quote.design && !selected && !accepted ? <p className="acc-quiet">Choose an option to see its breakdown. The first option is shown below until you choose.</p> : null}
      <section className="qp-card" aria-label="What is included">
        {quote.rooms > 1 ? <h2>Each room</h2> : null}
        {items.map((item, index) => (
          <div className="qp-line" key={index}>
            <div>
              <strong>{item.name}</strong>
              {[item.sizeLabel, item.finish].filter(Boolean).length ? <small>{[item.sizeLabel, item.finish].filter(Boolean).join(' · ')}</small> : null}
            </div>
            <span>{item.qty > 1 ? `${item.qty} x ${money(item.unitMinor)}` : ''}</span>
            <b>{money(item.unitMinor * item.qty)}</b>
          </div>
        ))}
        {quote.rooms > 1 ? (
          <div className="qp-line qp-sub"><div>One room, times {quote.rooms} rooms</div><span>{money(totals.perRoom)} x {quote.rooms}</span><b>{money(totals.pieces)}</b></div>
        ) : null}
        {quote.deliveryMinor > 0 ? (
          <div className="qp-line qp-sub"><div>Delivery{quote.area ? ` to ${quote.area}` : ''}</div><span /><b>{money(quote.deliveryMinor)}</b></div>
        ) : null}
        <div className="qp-line qp-total"><div>Total</div><span /><b>{money(totals.total)}</b></div>
        {quote.depositPct > 0 && quote.depositPct < 100 ? (
          <p className="qp-deposit">
            <strong>{money(totals.deposit)}</strong> deposit ({quote.depositPct}%) to start, and {money(totals.balance)} when it is delivered.
          </p>
        ) : null}
        <p className="acc-quiet qp-when">Ready about {quote.leadDays} days after {quote.depositPct > 0 ? 'the required deposit is confirmed' : 'the quote is accepted'}. The shop will confirm the date.</p>
      </section>

      {quote.note ? <p className="qp-note">{quote.note}</p> : null}

      {quote.design && !accepted && !closed ? <div className="wall-response">
        <label className="wall-check"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} disabled={!selected || !quote.design.measurementsConfirmed || Boolean(quote.design.changeRequest)} /> I have checked the selected mockup, written sizes, finish and price.</label>
        {!quote.design.measurementsConfirmed ? <p className="acc-quiet">You can compare designs now. Acceptance opens after the measurements are confirmed.</p> : null}
        <details><summary>Would you like something changed?</summary><label>Tell the shop what to adjust<textarea value={requestText} onChange={(e) => setRequestText(e.target.value)} maxLength={1000} placeholder="Could we try a lighter frame and move the arrangement higher?" /></label><button className="btn btn-line" type="button" disabled={busy || !requestText.trim()} onClick={requestChange}>Request a change</button></details>
      </div> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {error ? <p className="acc-error" role="alert">{error}</p> : null}

      {accepted ? (
        <div className="qp-done" role="status">
          <h2>Thank you. Your order is {quote.orderReference || 'with the shop'}.</h2>
          {shop.pay ? (
            <>
              <p>To start, transfer {money(firstPayment)} to:</p>
              <dl className="qp-bank">
                <div><dt>Bank</dt><dd>{shop.pay.bankName}</dd></div>
                <div><dt>Account name</dt><dd>{shop.pay.accountName}</dd></div>
                <div><dt>Account number</dt><dd>{shop.pay.accountNumber}</dd></div>
                <div><dt>Reference</dt><dd>{quote.orderReference || quote.reference}</dd></div>
              </dl>
              <p>Then send the shop your receipt on WhatsApp. Work starts when the payment is confirmed.</p>
            </>
          ) : (
            <p>Nothing has been charged. The shop will message you on WhatsApp with how to pay the deposit, and work starts when it arrives.</p>
          )}
        </div>
      ) : null}

      <div className="hero-actions">
        {!accepted && !closed ? (
          <button type="button" className="btn btn-solid" onClick={accept} disabled={busy || !designReady}>
            {busy ? 'One moment...' : `Accept this quote, ${money(totals.total)}`} <ArrowRight size={16} />
          </button>
        ) : null}
        <a className="btn btn-line" href={`https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(askText)}`}>
          {accepted ? (shop.pay ? 'Send my receipt' : 'Ask how to pay') : 'Ask a question'}
        </a>
      </div>
      {!accepted && !closed ? <p className="acc-foot acc-quiet">Accepting tells the shop yes. Nothing is charged here.</p> : null}
    </main>
  );
}
