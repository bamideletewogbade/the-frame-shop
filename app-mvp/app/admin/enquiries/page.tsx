'use client';

import { useEffect, useMemo, useState } from 'react';
import { MessageCircle, Plus, X } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { type Enquiry, type Store } from '@/data/admin-store';
import { fetchStore, patchEnquiry } from '@/lib/admin-client';
import { waNumber } from '@/lib/phone';

/**
 * Enquiries: a plain inbox of people who asked about something, so nobody is
 * forgotten between the first message and the order.
 *
 * KEPT SIMPLE ON PURPOSE (2026-11). The AI "turn a chat into an order" panel
 * and the link to quotes are gone; AI is off for now (lib/features.ts). What
 * is left: the list, where each one has got to, reply on WhatsApp, and a short
 * form to log a message that came in on WhatsApp or Instagram.
 */

const STAGES: Enquiry['stage'][] = ['new', 'answered', 'quoted', 'ordered', 'lost'];
const STAGE_LABEL: Record<Enquiry['stage'], string> = {
  new: 'New', answered: 'Replied', quoted: 'Sent a price', ordered: 'Ordered', lost: 'Did not buy',
};
const CHANNEL_LABEL: Record<Enquiry['channel'], string> = { whatsapp: 'WhatsApp', instagram: 'Instagram', website: 'Website' };
type Filter = 'open' | 'all' | Enquiry['stage'];

/** "12 Sept, 6:14 am" rather than the database's 2026-09-12T06:14:41. */
function when(stamp: string) {
  const date = new Date(stamp);
  if (!stamp || Number.isNaN(date.getTime())) return stamp;
  return date.toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' });
}

export default function AdminEnquiries() {
  const [store, setStore] = useState<Store | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('open');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', channel: 'whatsapp' as Enquiry['channel'], message: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchStore().then((result) => {
      setStore(result.store);
      if (!result.ok) setError(result.error);
    });
  }, []);

  const list = useMemo(() => (store?.enquiries ?? []).filter((enquiry) =>
    filter === 'all' ? true
      : filter === 'open' ? enquiry.stage === 'new' || enquiry.stage === 'answered' || enquiry.stage === 'quoted'
        : enquiry.stage === filter), [store, filter]);

  if (!store) return <AdminShell current="/admin/enquiries" title="Enquiries">Loading...</AdminShell>;

  const open = store.enquiries.filter((enquiry) => enquiry.stage === 'new' || enquiry.stage === 'answered' || enquiry.stage === 'quoted').length;
  const fresh = store.enquiries.filter((enquiry) => enquiry.stage === 'new').length;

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

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError('');
    try {
      const response = await fetch('/api/admin/enquiries', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form),
      });
      const data = await response.json() as { enquiry?: Enquiry; error?: string };
      if (!response.ok || !data.enquiry) { setError(data.error || 'That did not save.'); return; }
      const saved = data.enquiry;
      setStore((current) => current && ({
        ...current,
        enquiries: [saved, ...current.enquiries.filter((enquiry) => enquiry.id !== saved.id)],
      }));
      setForm({ name: '', phone: '', channel: form.channel, message: '' });
      setAdding(false);
      setFilter('open');
    } catch {
      setError('That did not save.');
    } finally {
      setSaving(false);
    }
  }

  const FILTERS: Array<{ id: Filter; label: string; count?: number }> = [
    { id: 'open', label: 'To follow up', count: open },
    { id: 'new', label: 'New', count: fresh },
    { id: 'ordered', label: 'Ordered' },
    { id: 'lost', label: 'Did not buy' },
    { id: 'all', label: 'All', count: store.enquiries.length },
  ];

  return (
    <AdminShell current="/admin/enquiries" title="Enquiries" lead="People who asked about something. Reply, then move them along.">
      {error ? <p className="ad-fail" role="alert">{error}</p> : null}

      <div className="enq-bar">
        <div className="ov-chips" role="group" aria-label="Show">
          {FILTERS.map((option) => (
            <button type="button" key={option.id} aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>
              {option.label}{option.count !== undefined ? <b>{option.count}</b> : null}
            </button>
          ))}
        </div>
        <button type="button" className="ad-btn ad-btn-primary" onClick={() => setAdding((value) => !value)} aria-expanded={adding}>
          {adding ? <><X size={14} /> Close</> : <><Plus size={14} /> Log a message</>}
        </button>
      </div>

      {adding ? (
        <form className="ad-panel enq-add" onSubmit={add}>
          <header><h2>Log a message</h2><small>Somebody asked on WhatsApp or Instagram</small></header>
          <div className="row no-grid">
            <label>Name<input className="ad-input" value={form.name} placeholder="Amaka" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Phone<input className="ad-input" value={form.phone} inputMode="tel" placeholder="08031234567" onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
            <label>Came in on
              <select className="ad-select" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value as Enquiry['channel'] })}>
                {(Object.keys(CHANNEL_LABEL) as Enquiry['channel'][]).map((id) => <option key={id} value={id}>{CHANNEL_LABEL[id]}</option>)}
              </select>
            </label>
            <label className="no-wide">What they asked
              <textarea className="ad-area" rows={3} value={form.message} placeholder="Wants the Ashford in walnut, delivered to Ikeja. Asked if we do 48 inch." onChange={(e) => setForm({ ...form, message: e.target.value })} />
            </label>
          </div>
          <div className="row st-foot">
            <span className="muted">A second message from the same number updates their row.</span>
            <button type="submit" className="ad-btn ad-btn-primary" disabled={saving || !form.message.trim() || (!form.name.trim() && !form.phone.trim())}>
              {saving ? 'Saving...' : 'Add to the list'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="ad-panel">
        {list.length === 0 ? (
          <div className="row"><span className="muted">{filter === 'open' ? 'Nobody waiting on a reply.' : 'Nothing here.'}</span></div>
        ) : list.map((enquiry) => (
          <div className={`row row-enq is-${enquiry.stage}`} key={enquiry.id}>
            <div>
              <strong>
                {enquiry.name}
                <span className={`chan chan-${enquiry.channel}`}>{CHANNEL_LABEL[enquiry.channel] ?? enquiry.channel}</span>
              </strong>
              <small>{enquiry.message}</small>
              <small className="muted">{enquiry.phone ? `${enquiry.phone} · ` : ''}{when(enquiry.createdAt)}</small>
              {enquiry.transcript ? (
                <details className="enq-transcript">
                  <summary>Read the conversation</summary>
                  <pre>{enquiry.transcript}</pre>
                </details>
              ) : null}
            </div>
            <div className="enq-actions">
              {waNumber(enquiry.phone) ? (
                <a className="ad-btn ad-btn-primary" target="_blank" rel="noreferrer"
                  onClick={() => { if (enquiry.stage === 'new') setStage(enquiry.id, 'answered'); }}
                  href={`https://wa.me/${waNumber(enquiry.phone)}?text=${encodeURIComponent(`Hello ${enquiry.name}, thank you for reaching out to The Frame Shop. `)}`}>
                  <MessageCircle size={15} aria-hidden="true" />Reply on WhatsApp
                </a>
              ) : null}
              <select className="ad-select" value={enquiry.stage} aria-label={`Where ${enquiry.name} has got to`}
                onChange={(event) => setStage(enquiry.id, event.target.value as Enquiry['stage'])}>
                {STAGES.map((stage) => <option key={stage} value={stage}>{STAGE_LABEL[stage]}</option>)}
              </select>
            </div>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
