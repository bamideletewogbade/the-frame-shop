'use client';

import { useCallback, useEffect, useState } from 'react';
import { money } from '@/data/catalogue';
import { ACTION_LABEL, type FollowupAction } from '@/data/followup';
import { fetchFollowups, followupAction, quoteAction } from '@/lib/admin-client';
import { waNumber } from '@/lib/phone';
import type { FollowupItem } from '@/lib/followup';

/**
 * Quotes that have gone quiet, and what to do about each.
 *
 * THE DECISION IS SHOWN WITH ITS REASON AND ITS EVIDENCE. Every card says
 * what to do, why, and (behind "What Jev read") the customer's own words and
 * how sure Jev was. Ope should be able to disagree with it in five seconds,
 * which she can only do if she can see what it saw.
 *
 * NOTHING IS SENT FROM HERE. The WhatsApp button opens her own WhatsApp with
 * the message typed; she presses send. Recording the chase happens when she
 * opens it, so the quote rests three days either way.
 */

const TONE: Record<FollowupAction, string> = {
  reply: 'pill-warn', close: 'pill-soft', wait: 'pill-soft', price: 'pill-part_paid', chase: 'pill-q-sent', look: 'pill-part_paid',
};

const QUESTION_LABEL: Record<string, string> = {
  unanswered: 'Waiting on the shop', declined: 'Said no', wants_time: 'Asked for time', price_concern: 'Pushed back on price',
};

export function Followups({ onChanged }: { onChanged: () => void }) {
  const [items, setItems] = useState<FollowupItem[] | null>(null);
  const [error, setError] = useState('');
  const [pasting, setPasting] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    fetchFollowups().then(setItems).catch((failure: unknown) => {
      setItems([]);
      setError(failure instanceof Error ? failure.message : 'Follow-ups could not be loaded.');
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  if (items === null) return <div className="ad-panel"><p className="row muted">Checking which quotes have gone quiet...</p></div>;
  if (!items.length && !error) return null;

  async function act(item: FollowupItem, run: () => Promise<unknown>, key: string) {
    setBusy(key); setError('');
    try { await run(); load(); onChanged(); } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'That did not save.');
    } finally { setBusy(''); }
  }

  function whatsapp(item: FollowupItem, withMessage: boolean) {
    const number = waNumber(item.phone);
    const text = withMessage && item.message ? `?text=${encodeURIComponent(item.message)}` : '';
    window.open(number ? `https://wa.me/${number}${text}` : `https://wa.me/${text}`, '_blank', 'noopener');
  }

  return (
    <div className="ad-panel fu">
      <header>
        <h2>Follow up</h2>
        <small>{items.length} quote{items.length === 1 ? '' : 's'} gone quiet for two days or more</small>
      </header>
      {error ? <p className="ad-fail" role="alert" style={{ margin: '12px 18px' }}>{error}</p> : null}

      {items.map((item) => {
        const action = item.verdict.action;
        const chases = action === 'chase' || action === 'look' || action === 'price';
        return (
          <div className="row fu-card" key={item.id}>
            <div className="fu-head">
              <div>
                <strong>{item.reference} · {item.customerName}</strong>
                <small className="muted">
                  {money(item.totalMinor)} · sent {item.daysSinceSent} day{item.daysSinceSent === 1 ? '' : 's'} ago
                  {item.chaseCount ? ` · chased ${item.chaseCount}x, last ${item.lastChased}` : ''}
                  {item.expired ? ' · past its date' : ''}
                </small>
              </div>
              <span className={`pill ${TONE[action]}`}>{ACTION_LABEL[action]}</span>
            </div>

            <p className="fu-why">
              {item.verdict.reasons.join(' ')}
              {item.verdict.by === 'jev' ? <span className="fu-by">Read by Jev</span> : null}
            </p>

            {item.said ? (
              <details className="fu-said">
                <summary>What Jev read</summary>
                <pre>{item.said}</pre>
                <div className="fu-p">
                  {Object.entries(item.verdict.p).map(([key, p]) => (
                    <span key={key} className={typeof p === 'number' && p > 0.35 && p < 0.65 ? 'is-hedge' : ''}>
                      {QUESTION_LABEL[key] ?? key}: {typeof p === 'number' ? `${Math.round(p * 100)}%` : '?'}
                    </span>
                  ))}
                </div>
              </details>
            ) : null}

            {chases && item.message ? <blockquote className="fu-message">{item.message}</blockquote> : null}

            <div className="qt-actions">
              {chases ? (
                <button type="button" className="ad-btn ad-btn-primary" disabled={Boolean(busy)}
                  onClick={() => { whatsapp(item, true); void act(item, () => followupAction(item.id, 'chased'), `c${item.id}`); }}>
                  Send on WhatsApp
                </button>
              ) : null}
              {action === 'reply' ? (
                <button type="button" className="ad-btn ad-btn-primary" onClick={() => whatsapp(item, false)}>Open the chat and answer</button>
              ) : null}
              {action === 'close' ? (
                <button type="button" className="ad-btn ad-btn-primary" disabled={Boolean(busy)}
                  onClick={() => act(item, () => quoteAction(item.id, 'declined'), `d${item.id}`)}>Mark declined</button>
              ) : null}
              <button type="button" className={action === 'wait' ? 'ad-btn ad-btn-primary' : 'ad-btn'} disabled={Boolean(busy)}
                onClick={() => act(item, () => followupAction(item.id, 'snooze'), `s${item.id}`)}>Leave it for a week</button>
              <button type="button" className="ad-btn" onClick={() => { setPasting(pasting === item.id ? null : item.id); setDraft(item.note); }}>
                {item.note ? 'Change what they said' : 'Paste what they said'}
              </button>
              {action !== 'close' ? (
                <button type="button" className="ad-btn" disabled={Boolean(busy)}
                  onClick={() => act(item, () => quoteAction(item.id, 'declined'), `d${item.id}`)}>They said no</button>
              ) : null}
            </div>

            {pasting === item.id ? (
              <div className="fu-paste">
                <textarea className="ad-area" value={draft} autoFocus
                  placeholder="Paste their last WhatsApp message here. Jev reads it and suggests what to do."
                  onChange={(e) => setDraft(e.target.value)} />
                <button type="button" className="ad-btn ad-btn-primary" disabled={Boolean(busy)}
                  onClick={() => act(item, async () => { await followupAction(item.id, 'note', draft); setPasting(null); }, `n${item.id}`)}>
                  {busy === `n${item.id}` ? 'Reading...' : 'Save and read it'}
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
