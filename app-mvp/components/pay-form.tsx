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

  // A guest typed their email at checkout; it was kept on this device so they
  // are not asked twice.
  useEffect(() => { if (!known) { const saved = deviceEmail(orderId); if (saved) setEmail(saved); } }, [known, orderId]);

  const amount = choice === 'deposit' && depositMinor ? depositMinor : dueMinor;

  async function pay() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/pay', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId, choice, email }),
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
            <b>Down payment · {money(depositMinor)}</b><small>{depositPct}% now, the rest before delivery</small>
          </button>
          <button type="button" role="radio" aria-checked={choice === 'full'} aria-pressed={choice === 'full'} onClick={() => setChoice('full')}>
            <b>Pay in full · {money(dueMinor)}</b><small>Nothing more to pay for the pieces</small>
          </button>
        </div>
      ) : null}

      {!known ? (
        <label className="pay-email">Email for your receipt
          <input className="acc-input" type="email" required inputMode="email" autoComplete="email" value={email} placeholder="you@example.com"
            onChange={(event) => setEmail(event.target.value)} />
        </label>
      ) : null}

      {error ? <p className="cf-err" role="alert">{error}</p> : null}

      <button type="submit" className="btn btn-solid pay-go" disabled={busy || !email.trim()}>
        <Lock size={16} /> {busy ? 'Opening secure payment…' : `Pay ${money(amount)}`}
      </button>
      <p className="muted pay-note">Card, bank transfer or USSD, on Paystack's secure page. Your card details never reach this site.</p>
    </form>
  );
}
