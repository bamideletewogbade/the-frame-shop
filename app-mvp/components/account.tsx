'use client';

import { useCallback, useContext, useEffect, useState } from 'react';
import { deviceOrders } from '@/lib/device-orders';
import { stableContext } from '@/lib/stable-context';

/**
 * Who is signed in, for the whole shop.
 *
 * ONE FETCH, SHARED. Every component that cares about the customer reads this
 * context instead of asking the server. Without it the masthead, the cart
 * drawer and the checkout form would each call /api/account on mount, which is
 * three round trips to learn one fact and three chances to disagree about it
 * while they are in flight.
 *
 * THREE STATES, NOT TWO. `loading` is separate from `signed out`, because a
 * component that treats "not known yet" as "not signed in" flashes a Sign in
 * button at somebody who is already signed in, every single page load. Anything
 * that renders differently for a customer waits for `ready`.
 */

export type Customer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  area: string;
  hasPassword: boolean;
  hasGoogle: boolean;
  createdAt: string;
};

type AccountApi = {
  customer: Customer | null;
  ready: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Opens the sign in panel, remembering where to go afterwards. */
  ask: (next?: string) => void;
  asking: string | null;
  dismiss: () => void;
};

// Stable across hot reloads. See lib/stable-context.ts for the crash it fixes.
const AccountContext = stableContext<AccountApi | null>('account', null);

const SHOP_WHATSAPP = '2348168572880';

export const useAccount = () => {
  const account = useContext(AccountContext);
  if (!account) throw new Error('useAccount used outside AccountProvider');
  return account;
};

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [ready, setReady] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/account');
      if (response.ok) {
        const data = await response.json() as { customer: Customer };
        const tokens = deviceOrders().flatMap(o => o.claimToken ? [o.claimToken] : []);
        if(tokens.length) await fetch('/api/account/claim',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({tokens})});
        setCustomer(data.customer);
      } else {
        setCustomer(null);
      }
    } catch {
      // A network failure is not proof of being signed out, but there is
      // nothing better to render than the logged out view, and the next
      // refresh will correct it.
      setCustomer(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const signOut = useCallback(async () => {
    await fetch('/api/account', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    }).catch(() => {});
    setCustomer(null);
  }, []);

  return (
    <AccountContext.Provider value={{
      customer, ready, refresh, signOut,
      asking,
      ask: (next) => setAsking(next ?? window.location.pathname),
      dismiss: () => setAsking(null),
    }}>
      {children}
      {asking === null ? null : <SignInPanel next={asking} />}
    </AccountContext.Provider>
  );
}

/**
 * The sign in panel, shown over whatever the customer was doing.
 *
 * A PANEL RATHER THAN A PAGE, because it appears at checkout. Sending someone
 * with a full cart to a separate page and hoping they come back is how carts
 * are abandoned; the cart is still there behind this, and closing it puts them
 * exactly where they were.
 */
function SignInPanel({ next }: { next: string }) {
  const { refresh, dismiss } = useAccount();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [googleReady, setGoogleReady] = useState(false);

  // The Google button is hidden unless the shop has credentials configured,
  // because a button that leads to a Google error page is worse than no button.
  useEffect(() => {
    fetch('/api/account/google-available')
      .then((r) => r.json() as Promise<{ available: boolean }>)
      .then((d) => setGoogleReady(Boolean(d.available)))
      .catch(() => setGoogleReady(false));
  }, []);

  // Escape closes it, and the body stops scrolling behind it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, [dismiss]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/account', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(mode === 'up'
          ? { action: 'register', name, email, password, phone }
          : { action: 'login', email, password }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) { setError(data.error || 'That did not work.'); return; }
      await refresh();
      dismiss();
    } catch {
      setError('We could not reach the shop. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="acc-veil" onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
      <div className="acc-panel" role="dialog" aria-modal="true" aria-label={mode === 'up' ? 'Create an account' : 'Sign in'}>
        <button type="button" className="acc-close" onClick={dismiss} aria-label="Close">&times;</button>

        <h2>{mode === 'up' ? 'Create your account' : 'Welcome back'}</h2>
        <p className="acc-lede">
          {mode === 'up'
            ? 'So your order has a reference, and you can see where it has got to.'
            : 'Sign in to place your order and see your past ones.'}
        </p>

        {googleReady ? (
          <>
            <a className="acc-google" href={`/api/auth/google?next=${encodeURIComponent(next)}`}>
              <GoogleMark /> Continue with Google
            </a>
            <div className="acc-or"><span>or</span></div>
          </>
        ) : null}

        <form onSubmit={submit}>
          {mode === 'up' ? (
            <label>
              Your name
              <input className="acc-input" value={name} required autoComplete="name"
                onChange={(event) => setName(event.target.value)} />
            </label>
          ) : null}

          <label>
            Email
            <input className="acc-input" type="email" value={email} required autoComplete="email"
              inputMode="email" onChange={(event) => setEmail(event.target.value)} />
          </label>

          {mode === 'up' ? (
            <label>
              Phone number
              <input className="acc-input" value={phone} required autoComplete="tel" inputMode="tel"
                placeholder="08031234567" onChange={(event) => setPhone(event.target.value)} />
              <small>So we can confirm delivery. We will not use it for anything else.</small>
            </label>
          ) : null}

          <label>
            Password
            <input className="acc-input" type="password" value={password} required
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
              minLength={mode === 'up' ? 8 : undefined}
              onChange={(event) => setPassword(event.target.value)} />
            {mode === 'up' ? <small>At least 8 characters.</small> : null}
          </label>

          {/* The shop sends reset links by hand for now, so forgetting a
              password is a WhatsApp message, written for them. Sending it from
              the number on the account is what lets the shop trust it. */}
          {mode === 'in' ? (
            <a
              className="acc-forgot"
              href={`https://wa.me/${SHOP_WHATSAPP}?text=${encodeURIComponent(
                `Hello, I have forgotten my password for the website.${email ? ` My email is ${email}.` : ''}`,
              )}`}
              target="_blank"
              rel="noreferrer"
            >
              Forgot your password? Message us on WhatsApp from the number on your account.
            </a>
          ) : null}

          {error ? <p className="acc-error" role="alert">{error}</p> : null}

          <button type="submit" className="btn btn-solid acc-submit" disabled={busy}>
            {busy ? 'One moment...' : mode === 'up' ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="acc-switch">
          {mode === 'up' ? 'Already have an account?' : 'First time here?'}{' '}
          <button type="button" onClick={() => { setMode(mode === 'up' ? 'in' : 'up'); setError(''); }}>
            {mode === 'up' ? 'Sign in' : 'Create one'}
          </button>
        </p>
      </div>
    </div>
  );
}

/** Google's mark, inlined. One less request, and it cannot fail to load. */
function GoogleMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#4285F4" d="M45 24c0-1.6-.1-2.7-.4-3.9H24v7.1h12c-.2 1.8-1.5 4.6-4.4 6.4l6.7 5.2C42.2 35.2 45 30.1 45 24z" />
      <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-6.9-5.3c-1.8 1.3-4.3 2.2-7.6 2.2-5.8 0-10.7-3.8-12.5-9.1l-7.1 5.5C8.1 41.1 15.5 46 24 46z" />
      <path fill="#FBBC05" d="M11.5 28.5c-.5-1.4-.8-2.9-.8-4.5s.3-3.1.7-4.5l-7.1-5.5C2.9 17 2 20.4 2 24s.9 7 2.4 10l7.1-5.5z" />
      <path fill="#EA4335" d="M24 10.6c4.1 0 6.9 1.8 8.5 3.3l6.2-6C34.9 4.5 29.9 2 24 2 15.5 2 8.1 6.9 4.4 14l7.1 5.5c1.8-5.3 6.7-8.9 12.5-8.9z" />
    </svg>
  );
}
