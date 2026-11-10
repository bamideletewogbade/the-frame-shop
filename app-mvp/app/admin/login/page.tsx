'use client';

import { useState } from 'react';
import { Lock } from '@/lib/icons';
import { Logo } from '@/components/logo';

/**
 * The only page under /admin the proxy lets through unsigned.
 *
 * `next` comes from the proxy, so a link straight to /admin/orders lands back
 * on /admin/orders after signing in rather than dumping everyone on the
 * dashboard. It is read off the URL, so it is only ever used as a path on this
 * site: anything with a scheme or a second slash is thrown away, because an
 * open redirect is the classic way a login page turns into a phishing tool.
 */
function destination() {
  if (typeof window === 'undefined') return '/admin';
  const asked = new URLSearchParams(window.location.search).get('next') ?? '';
  return /^\/[^/\\]/.test(asked) ? asked : '/admin';
}

export default function AdminLogin() {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/admin/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) { setError(data.error || 'That did not work.'); return; }
      window.location.href = destination();
    } catch {
      setError('Could not reach the server.');
    } finally { setBusy(false); }
  }

  return (
    <main className="ad-login">
      <form onSubmit={submit}>
        <span className="ad-login-logo"><Logo width={132} /></span>
        <h1 className="sr-only">The Frame Shop back office</h1>
        <p><Lock size={13} /> Back office. Enter the shop passcode.</p>

        <input
          type="password"
          value={passcode}
          onChange={(event) => setPasscode(event.target.value)}
          placeholder="Passcode"
          aria-label="Passcode"
          autoFocus
          autoComplete="current-password"
        />

        <button type="submit" className="ad-btn ad-btn-primary" disabled={busy || !passcode}>
          {busy ? 'Checking...' : 'Sign in'}
        </button>

        {error ? <p className="ad-login-err" role="alert">{error}</p> : null}

        <a href="/">Back to the shop</a>
      </form>
    </main>
  );
}
