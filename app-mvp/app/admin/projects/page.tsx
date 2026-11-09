'use client';

import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { QuoteEditor, type QuoteSeed } from '@/components/admin-quote-editor';
import { QuoteHistory } from '@/components/quote-history';
import { WallDesignReview } from '@/components/wall-design-review';
import { Followups } from '@/components/admin-followups';
import { money, type Product } from '@/data/catalogue';
import { QUOTE_LABEL, quoteTotals, type Enquiry, type Order, type Quote, type QuoteStatus } from '@/data/admin-store';
import { fetchQuotes, fetchSettings, fetchStore, quoteAction } from '@/lib/admin-client';
import type { Zone } from '@/data/settings';
import { waNumber } from '@/lib/phone';

/**
 * Quotes & projects.
 *
 * The screen between "how much?" and an order. A quote is written here, sent
 * as a link on WhatsApp, and accepted either by the customer tapping Accept on
 * the link or by the shop pressing "They said yes" when the answer came back
 * as a chat message. Both write the order the same way.
 *
 * Opened from an enquiry as /admin/projects?enquiry=<id>, the form starts with
 * that person's name, number and channel, and sending the quote moves the
 * enquiry to Quoted without anyone touching it.
 */

type Filter = 'open' | 'all';

const ENQUIRY_CHANNEL: Record<Enquiry['channel'], Order['channel']> = { whatsapp: 'whatsapp', instagram: 'instagram', website: 'shop' };

const linkFor = (quote: Quote) => `${window.location.origin}/quote#t=${quote.token}`;

function whatsappText(quote: Quote) {
  const totals = quoteTotals(quote);
  return `Hello ${quote.customerName}, here is your quote from The Frame Shop`
    + `${quote.title ? ` for ${quote.title}` : ''}: ${money(totals.total)}`
    + `${quote.depositPct > 0 ? `, with a ${quote.depositPct}% deposit of ${money(totals.deposit)} to start` : ''}.`
    + `\n\nYou can see everything on it and accept it here:\n${linkFor(quote)}`
    + `\n\nThe price holds until ${new Date(`${quote.validUntil}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`;
}

export default function AdminQuotes() {
  const [quotes, setQuotes] = useState<Quote[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [filter, setFilter] = useState<Filter>('open');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Quote | 'new' | null>(null);
  const [seed, setSeed] = useState<QuoteSeed | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');

  useEffect(() => {
    // Settings are a nicety here (the zone picker), so a failure to load them
    // does not stop a quote being written.
    fetchSettings(false).then((result) => setZones(result.settings.zones)).catch(() => {});

    Promise.all([fetchQuotes(), fetchStore()])
      .then(([data, store]) => {
        setQuotes(data.quotes);
        setProducts(store.store.products);
        if (!store.ok) setError(store.error);

        // Read once, then taken out of the address bar, so a refresh after
        // saving does not open a second quote for the same person.
        const params = new URLSearchParams(window.location.search);
        const quoteId = params.get('quote');
        if (quoteId) { setFilter('all'); setOpenId(quoteId); }
        const enquiryId = params.get('enquiry');
        if (enquiryId) window.history.replaceState(null, '', window.location.pathname);
        const enquiry = enquiryId ? store.store.enquiries.find((entry) => entry.id === enquiryId) : null;
        if (enquiry) {
          setSeed({
            enquiryId: enquiry.id,
            customerName: enquiry.name === 'Name not given' ? '' : enquiry.name,
            phone: enquiry.phone,
            channel: ENQUIRY_CHANNEL[enquiry.channel],
          });
          setEditing('new');
        }
      })
      .catch((failure: unknown) => {
        setQuotes([]);
        setError(failure instanceof Error ? failure.message : 'Quotes could not be loaded.');
      });
  }, []);

  if (!quotes) return <AdminShell current="/admin/projects" title="Quotes & projects">Loading...</AdminShell>;

  function replace(quote: Quote) {
    setQuotes((current) => current && (current.some((entry) => entry.id === quote.id)
      ? current.map((entry) => entry.id === quote.id ? quote : entry)
      : [quote, ...current]));
  }

  async function act(quote: Quote, action: 'sent' | 'declined' | 'accept') {
    setError(''); setNotice('');
    try {
      const result = await quoteAction(quote.id, action, quote.revision, selected[quote.id]);
      replace(result.quote);
      if (result.orderReference) setNotice(`${quote.reference} is now order ${result.orderReference}. Record the deposit on the Money screen when it lands, then confirm the order.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'That did not save.');
    }
  }

  /** Opens WhatsApp with the message ready, then records that it went. */
  function send(quote: Quote) {
    const number = waNumber(quote.phone);
    const url = number
      ? `https://wa.me/${number}?text=${encodeURIComponent(whatsappText(quote))}`
      : `https://wa.me/?text=${encodeURIComponent(whatsappText(quote))}`;
    window.open(url, '_blank', 'noopener');
    if (quote.status === 'draft') void act(quote, 'sent');
  }

  async function copy(quote: Quote) {
    try {
      await navigator.clipboard.writeText(linkFor(quote));
      setNotice(`Link to ${quote.reference} copied.`);
    } catch {
      setError('The link could not be copied. Open the quote and copy it from the address bar instead.');
    }
  }

  const open: QuoteStatus[] = ['draft', 'sent'];
  const rows = filter === 'open' ? quotes.filter((quote) => open.includes(quote.status)) : quotes;
  const waiting = quotes.filter((quote) => quote.status === 'sent');
  const waitingValue = waiting.reduce((sum, quote) => sum + quoteTotals(quote).total, 0);
  const won = quotes.filter((quote) => quote.status === 'accepted').length;
  const decided = quotes.filter((quote) => ['accepted', 'declined', 'expired'].includes(quote.status)).length;

  return (
    <AdminShell current="/admin/projects" title="Quotes & projects" lead="Price a job, send it as a link, and turn the yes into an order.">
      {error ? <p className="ad-fail" role="alert">{error}</p> : null}
      {notice ? <p className="qt-notice" role="status">{notice}</p> : null}

      <div className="ad-tiles">
        <div className="tile"><span>Waiting on an answer</span><strong>{waiting.length}</strong><small>{money(waitingValue)} if they all say yes</small></div>
        <div className="tile"><span>Won</span><strong>{won}</strong><small>{decided ? `${Math.round((won / decided) * 100)}% of quotes that got an answer` : 'No answers yet'}</small></div>
        <div className="tile"><span>Drafts</span><strong>{quotes.filter((quote) => quote.status === 'draft').length}</strong><small>Written, not sent</small></div>
      </div>

      {/* Above the list, because a quote gone quiet is money about to walk away
          and the list is only records. Declining from here updates the list. */}
      <Followups onChanged={() => { fetchQuotes().then((data) => setQuotes(data.quotes)).catch(() => {}); }} />

      {editing ? (
        <QuoteEditor
          key={editing === 'new' ? 'new' : editing.id}
          products={products}
          zones={zones}
          editing={editing === 'new' ? null : editing}
          seed={editing === 'new' ? seed : null}
          onClose={() => { setEditing(null); setSeed(null); }}
          onSaved={(quote) => {
            replace(quote);
            setEditing(null); setSeed(null);
            setOpenId(quote.id);
            setFilter('open');
          }}
        />
      ) : (
        <button type="button" className="ad-btn ad-btn-primary" style={{ marginBottom: 18 }} onClick={() => setEditing('new')}>New quote</button>
      )}

      <div className="ad-panel">
        <header>
          <h2>{rows.length} quote{rows.length === 1 ? '' : 's'}</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className={filter === 'open' ? 'ad-btn ad-btn-primary' : 'ad-btn'} onClick={() => setFilter('open')}>Open</button>
            <button type="button" className={filter === 'all' ? 'ad-btn ad-btn-primary' : 'ad-btn'} onClick={() => setFilter('all')}>Everything</button>
          </div>
        </header>

        {rows.length === 0 ? (
          <p className="row muted">{filter === 'open' ? 'No quotes waiting. Write one from an enquiry, or press New quote.' : 'No quotes yet.'}</p>
        ) : null}

        {rows.map((quote) => {
          const picked = quote.design?.options.find((option) => option.id === selected[quote.id]);
          const shownItems = quote.status === 'accepted' ? quote.items : picked?.items ?? quote.items;
          const totals = quoteTotals({ ...quote, items: shownItems });
          const isOpen = openId === quote.id;
          const live = quote.status === 'draft' || quote.status === 'sent' || quote.status === 'expired';
          return (
            <div key={quote.id}>
              <div className="row row-orders">
                <div>
                  <strong>{quote.reference} · {quote.customerName}</strong>
                  {quote.design ? <small>{quote.design.options.length} options / revision {quote.revision}{quote.design.changeRequest ? ' / Change requested' : !quote.design.measurementsConfirmed ? ' / Measurements needed' : ''}</small> : null}
                  <small>{quote.title || quote.items.map((item) => item.name).join(', ')}{quote.rooms > 1 ? ` · ${quote.rooms} rooms` : ''}</small>
                </div>
                <div className="money">{quote.design && !picked && quote.status !== 'accepted' ? 'Option 1: ' : ''}{money(totals.total)}</div>
                <span className={`pill pill-q-${quote.status}`}>{QUOTE_LABEL[quote.status]}</span>
                <button type="button" className="ad-btn" onClick={() => setOpenId(isOpen ? null : quote.id)}>{isOpen ? 'Close' : 'Open'}</button>
              </div>

              {isOpen ? (
                <div className="row qt-open">
                  {quote.design ? <WallDesignReview design={quote.design} selected={selected[quote.id] || quote.design.selectedOptionId || ''}
                    onSelect={(id) => setSelected((current) => ({ ...current, [quote.id]: id }))}
                    rooms={quote.rooms} deliveryMinor={quote.deliveryMinor} depositPct={quote.depositPct} locked={quote.status === 'accepted'} /> : null}
                  <div className="qt-lines">
                    {shownItems.map((item, index) => (
                      <div key={index}>
                        <span>{item.name}{item.sizeLabel ? ` · ${item.sizeLabel}` : ''} x{item.qty}</span>
                        <span className="money">{money(item.unitMinor * item.qty)}</span>
                      </div>
                    ))}
                    {quote.rooms > 1 ? (
                      <div className="muted"><span>One room {money(totals.perRoom)}, times {quote.rooms}</span><span className="money">{money(totals.pieces)}</span></div>
                    ) : null}
                    {quote.deliveryMinor > 0 ? (
                      <div className="muted"><span>Delivery{quote.area ? ` to ${quote.area}` : ''}</span><span className="money">{money(quote.deliveryMinor)}</span></div>
                    ) : null}
                    <div className="qt-total"><strong>Total</strong><span className="money">{money(totals.total)}</span></div>
                    {quote.depositPct > 0 ? (
                      <div className="muted"><span>Deposit {quote.depositPct}%, then {money(totals.balance)} on delivery</span><span className="money">{money(totals.deposit)}</span></div>
                    ) : null}
                  </div>

                  <p className="muted" style={{ margin: 0, fontSize: '.875rem' }}>
                    {quote.phone || 'No number'} · good until {quote.validUntil} · ready {quote.leadDays} days after {quote.depositPct > 0 ? 'confirmed deposit' : 'acceptance'}
                    {quote.sentAt ? ` · sent ${quote.sentAt}` : ''}
                    {quote.note ? <><br />Note: {quote.note}</> : null}
                  </p>

                  <QuoteHistory key={`${quote.id}-${quote.revision}`} id={quote.id} revision={quote.revision} />
                  <div className="qt-actions">
                    {quote.status === 'accepted' ? (
                      <a className="ad-btn ad-btn-primary" href="/admin/orders">Accepted {quote.acceptedAt}: order {quote.orderReference || '(removed)'}</a>
                    ) : null}
                    {live ? (
                      <>
                        <button type="button" className="ad-btn ad-btn-primary" onClick={() => send(quote)}>
                          {quote.status === 'draft' ? 'Send on WhatsApp' : 'Send again'}
                        </button>
                        <button type="button" className="ad-btn" onClick={() => copy(quote)}>Copy link</button>
                        <a className="ad-btn" href={`/quote#t=${quote.token}`} target="_blank" rel="noreferrer">See what they see</a>
                        <button type="button" className="ad-btn" onClick={() => setEditing(quote)}>Edit</button>
                        <button type="button" className="ad-btn" onClick={() => act(quote, 'accept')} disabled={Boolean(quote.design && (!selected[quote.id] || !quote.design.measurementsConfirmed || quote.design.changeRequest))}>They said yes: make the order</button>
                        <button type="button" className="ad-btn" onClick={() => act(quote, 'declined')}>They said no</button>
                      </>
                    ) : null}
                    {quote.status === 'declined' ? (
                      <button type="button" className="ad-btn" onClick={() => setEditing(quote)}>Revise and send again</button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </AdminShell>
  );
}
