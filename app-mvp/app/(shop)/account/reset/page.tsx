'use client';

import { useEffect, useState } from 'react';
import { ArrowRight } from '@/lib/icons';
import { useAccount } from '@/components/account';

/**
 * Setting a new password from a link the shop sent on WhatsApp.
 *
 * THE TOKEN IS IN THE FRAGMENT, /account/reset#t=..., and is taken out of the
 * address bar the moment the page reads it. A fragment never reaches a server,
 * so it is not in any access log, and clearing it means a screenshot of the
 * page or a look at the browser history does not hand the link to anyone else
 * in the thirty minutes it is alive.
 */
export default function ResetPassword() {
  const { refresh } = useAccount();
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const found = new URLSearchParams(window.location.hash.slice(1)).get('t') ?? '';
    setToken(found);
    if (found) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (password !== again) { setError('The two passwords are not the same.'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/account', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'reset', token, password }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) { setError(data.error || 'That did not work.'); return; }
      await refresh();
      window.location.href = '/account';
    } catch {
      setError('We could not reach the shop. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (token === null) return <main className="shell section"><p className="acc-quiet">One moment...</p></main>;

  if (!token) {
    return (
      <main className="shell section acc-page">
        <p className="eyebrow">Reset your password</p>
        <h1>This link is incomplete.</h1>
        <p className="acc-quiet">Message the shop on WhatsApp from the number on your account and we will send a new one.</p>
        <div className="hero-actions">
          <a className="btn btn-ghost" href="/">Back to the shop <ArrowRight size={16} /></a>
        </div>
      </main>
    );
  }

  return (
    <main className="shell section acc-page">
      <p className="eyebrow">Reset your password</p>
      <h1>Choose a new password.</h1>
      <p className="acc-quiet">This link works once and for thirty minutes. You will be signed out everywhere else.</p>
      <form className="acc-reset" onSubmit={submit}>
        <label>
          New password
          <input className="acc-input" type="password" value={password} required minLength={8}
            autoComplete="new-password" autoFocus onChange={(event) => setPassword(event.target.value)} />
          <small>At least 8 characters.</small>
        </label>
        <label>
          The same again
          <input className="acc-input" type="password" value={again} required minLength={8}
            autoComplete="new-password" onChange={(event) => setAgain(event.target.value)} />
        </label>
        {error ? <p className="acc-error" role="alert">{error}</p> : null}
        <button type="submit" className="btn btn-solid" disabled={busy}>
          {busy ? 'One moment...' : 'Save and sign in'}
        </button>
      </form>
    </main>
  );
}
