'use client';

import { useCallback, useEffect, useState } from 'react';
import { waNumber } from '@/lib/phone';

/**
 * Website accounts, on the Customers screen.
 *
 * Two jobs the site cannot do for itself until WhatsApp is connected, because
 * both need proof that a person owns a phone number, and a message from that
 * number in Ope's own WhatsApp is that proof:
 *
 *  - A password reset link, handed to her with a button that opens a chat TO
 *    THE NUMBER ON THE ACCOUNT with the link already written. Sending it there,
 *    and only there, is the check. Pasting it to whoever asked would let anyone
 *    who knows a customer's email take their account.
 *  - Linking the orders the shop already holds under that number, once she has
 *    confirmed the person is messaging from it.
 */

type Account = {
  id: string; name: string; email: string; phone: string;
  hasPassword: boolean; hasGoogle: boolean; createdAt: string;
  linked: boolean; waiting: { name: string; orders: number } | null;
};

export function AdminAccounts() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState('');
  const [links, setLinks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/accounts', { cache: 'no-store' });
      const data = await response.json() as { accounts?: Account[]; error?: string };
      if (!response.ok) throw new Error(data.error || 'Could not load accounts.');
      setAccounts(data.accounts ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load accounts.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function act(account: Account, action: 'reset' | 'link') {
    if (action === 'link' && !window.confirm(
      `Only do this if ${account.name} is messaging you on WhatsApp from ${account.phone}.\n\n`
      + `It moves the ${account.waiting?.orders ?? 0} order(s) on that number into their website account, where they can see them.`,
    )) return;

    setBusy(`${action}:${account.id}`); setError('');
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, id: account.id }),
      });
      const data = await response.json() as { url?: string; error?: string };
      if (!response.ok) throw new Error(data.error || 'That did not work.');
      if (action === 'reset' && data.url) setLinks((current) => ({ ...current, [account.id]: data.url! }));
      if (action === 'link') await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'That did not work.');
    } finally {
      setBusy('');
    }
  }

  const message = (account: Account, url: string) =>
    `Hello ${account.name.split(' ')[0]}, here is your link to set a new password for The Frame Shop website. `
    + `It works once, for the next 30 minutes:\n\n${url}`;

  return (
    <div className="ad-panel">
      <header>
        <h2>Website accounts{accounts ? ` · ${accounts.length}` : ''}</h2>
        <small>Reset a password, or link past orders, only for someone messaging from the number shown</small>
      </header>

      {error ? <p className="ad-fail">{error}</p> : null}
      {!accounts ? <p className="muted">Loading...</p> : null}
      {accounts && !accounts.length ? <p className="muted">Nobody has made an account on the website yet.</p> : null}

      {accounts?.map((account) => {
        const url = links[account.id];
        const wa = waNumber(account.phone);
        return (
          <div className="row row-acct" key={account.id}>
            <div>
              <strong>{account.name}</strong>
              <small>{account.email} · {account.phone || 'no number'}</small>
              <small className="muted">
                {[account.hasPassword ? 'password' : null, account.hasGoogle ? 'Google' : null].filter(Boolean).join(' and ') || 'no sign in method'}
                {' · since '}{account.createdAt}
                {account.linked ? ' · orders linked' : ''}
              </small>
            </div>

            <div className="acct-actions">
              {account.waiting ? (
                <button type="button" className="ad-btn" disabled={Boolean(busy)} onClick={() => act(account, 'link')}>
                  {busy === `link:${account.id}` ? 'Linking...' : `Link ${account.waiting.orders} past order${account.waiting.orders === 1 ? '' : 's'}`}
                </button>
              ) : null}
              <button type="button" className="ad-btn" disabled={Boolean(busy)} onClick={() => act(account, 'reset')}>
                {busy === `reset:${account.id}` ? 'Making link...' : url ? 'New reset link' : 'Reset link'}
              </button>
            </div>

            {url ? (
              <div className="acct-link">
                <small>Send this only to {account.phone}. It works once, for 30 minutes.</small>
                <div>
                  {wa ? (
                    <a className="ad-btn ad-btn-primary" href={`https://wa.me/${wa}?text=${encodeURIComponent(message(account, url))}`}
                      target="_blank" rel="noreferrer">
                      Open WhatsApp to {account.phone}
                    </a>
                  ) : null}
                  <button type="button" className="ad-btn" onClick={() => navigator.clipboard?.writeText(url)}>Copy link</button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
