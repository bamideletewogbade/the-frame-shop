'use client';

import { useEffect, useState } from 'react';
import { Lock } from '@/lib/icons';
import { deviceEmail } from '@/lib/device-orders';
import { money } from '@/data/catalogue';

/**
 * Choose a down payment or the full amount, then on to Paystack.
 *
 * The amounts shown are the server's; the button sends only the choice, and
 * the server works the amount out again from the order as it is now.
 */
export function PayForm({ orderId, dueMinor, depositMinor, depositPct, email: known }: {
  orderId: string; dueMinor: number; depositMinor: number | null; depositPct: number; email: string;
}) {
  const [choice, setChoice] = useState<'deposit' | 'full'>(depositMinor ? 'deposit' : 'full');
  const [email, setEmail] = useState(known);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (known) return;
    const saved = deviceEmail(orderId);
    if (saved) { setEmail(saved); return; }
    try {
      const guest = JSON.parse(localStorage.getItem('tfs-guest') || '{}') as Record<string, string>;
      if (guest.email) setEmail(guest.email);
    } catch {}
  }, [known, orderId]);

  const amount = choice === 'deposit' && depositMinor ? depositMinor : dueMinor;

  async function pay() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/pay', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId, choice, email: email.trim() }),
      });
      const body = await response.json() as { url?: string; error?: string };
      if (!response.ok || !body.url) { setError(body.error || 'Payment could not be started. Try again.'); setBusy(false); return; }
      window.location.href = body.url;
    } catch {
      setError('We could not reach the payment page. Check your connection and try again.');
      setBusy(false);
    }
  }

  return (
    <form className="pay-form" onSubmit={(event) => { event.preventDefault(); void pay(); }}>
      {depositMinor ? (
        <div className="cf-choices is-two" role="radiogroup" aria-label="How much to pay">
          <button type="button" role="radio" aria-checked={choice === 'deposit'} aria-pressed={choice === 'deposit'} onClick={() => setChoice('deposit')}>
            <b>Pay {depositPct}% deposit · {money(depositMinor)}</b><small>Balance before delivery</small>
          </button>
          <button type="button" role="radio" aria-checked={choice === 'full'} aria-pressed={choice === 'full'} onClick={() => setChoice('full')}>
            <b>Pay in full · {money(dueMinor)}</b><small>Complete payment now</small>
          </button>
        </div>
      ) : null}

      {!known ? (
        <label className="pay-email">Email for Paystack receipt
          <input className="acc-input" type="email" required inputMode="email" autoComplete="email" value={email} placeholder="you@example.com"
            onChange={(event) => setEmail(event.target.value)} />
        </label>
      ) : null}

      {error ? <p className="cf-err" role="alert">{error}</p> : null}

      <button type="submit" className="btn btn-solid pay-go" disabled={busy || !email.trim()}>
        <Lock size={16} /> {busy ? 'Opening Paystack…' : `Pay ${money(amount)} with Paystack`}
      </button>
      <p className="muted pay-note">Secure payment via Paystack (Card, Bank Transfer, or USSD).</p>
    </form>
  );
}
