'use client';

import { useEffect, useState } from 'react';
import { Sparkles } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';
import { type Enquiry, type OrderItem, type Store } from '@/data/admin-store';
import { createOrder, fetchStore, patchEnquiry } from '@/lib/admin-client';
import { waNumber } from '@/lib/phone';

type Draft = {
  customerName: string; phone: string; area: string;
  items: OrderItem[]; questions: string[]; summary: string;
};

const STAGES: Enquiry['stage'][] = ['new', 'answered', 'quoted', 'ordered', 'lost'];
const STAGE_LABEL: Record<Enquiry['stage'], string> = {
  new: 'New', answered: 'Answered', quoted: 'Quoted', ordered: 'Ordered', lost: 'Lost',
};

export default function AdminEnquiries() {
  const [store, setStore] = useState<Store | null>(null);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchStore().then((result) => {
      setStore(result.store);
      if (!result.ok) setError(result.error);
    });
  }, []);

  if (!store) return <AdminShell current="/admin/enquiries" title="Enquiries">Loading...</AdminShell>;

  function setStage(id: string, stage: Enquiry['stage']) {
    const before = store?.enquiries.find((enquiry) => enquiry.id === id);
    if (!before) return;

    setError('');
    setStore((current) => current && ({
      ...current,
      enquiries: current.enquiries.map((enquiry) => enquiry.id === id ? { ...enquiry, stage } : enquiry),
    }));

    patchEnquiry(id, stage).catch((failure: unknown) => {
      setStore((current) => current && ({
        ...current,
        enquiries: current.enquiries.map((enquiry) => enquiry.id === id ? before : enquiry),
      }));
      setError(failure instanceof Error ? failure.message : 'That did not save.');
    });
  }

  async function read() {
    setBusy(true); setError(''); setDraft(null);
    try {
      const response = await fetch('/api/assist', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conversation: text }),
      });
      const data = await response.json() as Draft & { error?: string };
      if (!response.ok) { setError(data.error || 'That did not work.'); return; }
      setDraft(data);
    } catch {
      setError('The assistant could not be reached.');
    } finally { setBusy(false); }
  }

  /**
   * Saves the draft as a real order.
   *
   * The reference and the prices are decided by the server, not here. The old
   * version numbered orders from how many were on screen, which handed out a
   * reference somebody already had the moment an order was removed, and it sent
   * up its own prices, which anyone could have edited on the way past.
   */
  async function saveOrder() {
    if (!draft || !draft.items.length || saving) return;
    setSaving(true); setError('');
    try {
      const order = await createOrder({
        customerName: draft.customerName,
        phone: draft.phone,
        area: draft.area,
        items: draft.items,
        note: draft.summary,
      });
      setStore((current) => current && ({ ...current, orders: [order, ...current.orders] }));
      setDraft(null); setText('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The order did not save.');
    } finally {
      setSaving(false);
    }
  }

  const total = draft?.items.reduce((sum, i) => sum + i.unitMinor * i.qty, 0) ?? 0;

  return (
    <AdminShell
      current="/admin/enquiries"
      title="Enquiries"
      lead="Everyone who has asked about something, and where each one has got to."
    >
      <div className="ad-panel">
        <header>
          <h2><Sparkles size={16} style={{ verticalAlign: -2, color: 'var(--brass)' }} /> Turn a chat into an order</h2>
          <small>Paste the WhatsApp conversation</small>
        </header>
        <div className="row" style={{ display: 'grid', gap: 12 }}>
          <textarea
            className="ad-area"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={'Customer: Good afternoon, is the 36 by 70 black one available?\nYou: Yes it is, 85,000 naira\nCustomer: Okay I want 2, deliver to Lekki Phase 1. My name is Amaka, 08031234567'}
          />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="ad-btn ad-btn-primary" onClick={read} disabled={busy || !text.trim()}>
              {busy ? 'Reading the chat...' : 'Read the conversation'}
            </button>
            {text ? <button type="button" className="ad-btn" onClick={() => { setText(''); setDraft(null); setError(''); }}>Clear</button> : null}
          </div>
          {busy ? <div className="assist-working" role="status" aria-label="Reading the conversation" /> : null}
          {error ? <p className="assist-err">{error}</p> : null}

          {draft ? (
            <div className="assist-out">
              <h3>Draft order, check it before you save</h3>
              <p style={{ margin: '0 0 10px', fontSize: '.9375rem' }}>
                <strong>{draft.customerName || 'Name not given'}</strong>
                {draft.phone ? ` · ${draft.phone}` : ''}{draft.area ? ` · ${draft.area}` : ''}
              </p>
              {draft.items.length === 0 ? (
                <p className="assist-note">Nothing in the catalogue matched. Everything is in the questions below.</p>
              ) : draft.items.map((item) => (
                <div className="assist-line" key={item.productSlug}>
                  <span>{item.name} · {item.sizeLabel} · {item.finish} x{item.qty}</span>
                  <span className="money">{money(item.unitMinor * item.qty)}</span>
                </div>
              ))}
              {draft.items.length ? (
                <div className="assist-line"><strong>Total before delivery</strong><span className="money">{money(total)}</span></div>
              ) : null}

              {draft.questions.length ? (
                <>
                  <h3 style={{ marginTop: 16 }}>Needs a person</h3>
                  <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--warm)', fontSize: '.9375rem', display: 'grid', gap: 5 }}>
                    {draft.questions.map((question) => <li key={question}>{question}</li>)}
                  </ul>
                </>
              ) : null}

              <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
                <button type="button" className="ad-btn ad-btn-primary" onClick={saveOrder} disabled={!draft.items.length || saving}>
                  {saving ? 'Saving...' : 'Save as an order'}
                </button>
                <button type="button" className="ad-btn" onClick={() => setDraft(null)}>Discard</button>
              </div>
              <p className="assist-note">
                The assistant can only pick pieces that exist in your catalogue. It never invents a product or a
                price, and anything it is unsure about is listed above rather than guessed.
              </p>
            </div>
          ) : null}
        </div>
      </div>

      <div className="ad-panel">
        <header><h2>{store.enquiries.length} enquiries</h2></header>
        {store.enquiries.map((enquiry) => (
          <div className="row row-enq" key={enquiry.id}>
            <div>
              <strong>
                {enquiry.name}
                <span className={`chan chan-${enquiry.channel}`}>{enquiry.channel}</span>
                {enquiry.capturedByAssistant ? <span className="chan chan-bot"><Sparkles size={11} /> assistant</span> : null}
              </strong>
              <small>{enquiry.message}</small>
              {enquiry.phone ? <small className="muted">{enquiry.phone}</small> : null}
              {/* She should be able to read what was actually said before she
                  calls back, rather than trusting a one line summary. */}
              {enquiry.transcript ? (
                <details className="enq-transcript">
                  <summary>Read the conversation</summary>
                  <pre>{enquiry.transcript}</pre>
                </details>
              ) : null}
            </div>
            <div style={{ display: 'grid', gap: 8, justifyItems: 'end' }}>
              <select className="ad-select" style={{ width: 'auto' }} value={enquiry.stage}
                onChange={(event) => setStage(enquiry.id, event.target.value as Enquiry['stage'])}>
                {STAGES.map((stage) => <option key={stage} value={stage}>{STAGE_LABEL[stage]}</option>)}
              </select>
              {waNumber(enquiry.phone) ? (
                <a className="ad-btn" target="_blank" rel="noreferrer"
                  href={`https://wa.me/${waNumber(enquiry.phone)}?text=${encodeURIComponent(`Hello ${enquiry.name}, thank you for reaching out. `)}`}>
                  Reply
                </a>
              ) : null}
              {enquiry.stage !== 'ordered' && enquiry.stage !== 'lost' ? (
                <a className="ad-btn" href={`/admin/projects?enquiry=${encodeURIComponent(enquiry.id)}`}>Write a quote</a>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}

