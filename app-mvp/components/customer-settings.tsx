'use client';

import { useEffect, useState } from 'react';
import { useAccount } from './account';

type Address = { id: string; label: string; recipient: string; phone: string; area: string; address: string };
const empty: Address = { id: '', label: '', recipient: '', phone: '', area: '', address: '' };

export function CustomerSettings() {
  const { customer, refresh } = useAccount();
  const [profile, setProfile] = useState({ name: customer?.name || '', phone: customer?.phone || '', area: customer?.area || '' });
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [draft, setDraft] = useState<Address>(empty);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function call(url: string, init?: RequestInit) {
    const r = await fetch(url, init);
    const d = (await r.json()) as { error?: string; addresses: Address[] };
    if (!r.ok) throw Error(d.error || 'Please try again.');
    return d;
  }

  async function load() {
    try {
      setAddresses((await call('/api/account/addresses')).addresses);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function save(url: string, data: unknown, method = 'POST') {
    setBusy(true);
    setMessage('');
    try {
      await call(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
      await refresh();
      await load();
      setMessage('Saved.');
      if (url.endsWith('addresses')) {
        setDraft(empty);
        setAdding(false);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-settings">
      <div className="acc-card-panel">
        <h2>Your details</h2>
        <form
          className="acc-settings-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save('/api/account/profile', profile, 'PATCH');
          }}
        >
          <div className="ck-row-2">
            <label>
              Full name
              <input className="acc-input" required value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
            </label>
            <label>
              Phone number
              <input className="acc-input" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
            </label>
          </div>
          <label>
            Default area or town
            <input className="acc-input" value={profile.area} placeholder="e.g. Lekki Phase 1, Lagos" onChange={(e) => setProfile({ ...profile, area: e.target.value })} />
          </label>
          <div className="acc-settings-foot">
            <small className="acc-quiet">Signed in with {customer?.email}</small>
            <button className="btn btn-solid" disabled={busy}>Save details</button>
          </div>
        </form>
      </div>

      <div className="acc-card-panel">
        <div className="acc-panel-head">
          <h2>Saved addresses</h2>
          {!adding && !draft.id ? (
            <button type="button" className="btn btn-line" onClick={() => setAdding(true)}>+ Add address</button>
          ) : null}
        </div>

        {addresses.length === 0 && !adding && !draft.id ? (
          <p className="acc-quiet">No saved addresses yet.</p>
        ) : null}

        <div className="acc-address-list">
          {addresses.map((a) => (
            <article key={a.id} className="acc-address-card">
              <div>
                <strong>{a.label}</strong>
                <p>{a.recipient} · {a.phone}<br />{a.address}, {a.area}</p>
              </div>
              <div className="acc-address-actions">
                <button type="button" className="btn btn-line" disabled={busy} onClick={() => { setDraft(a); setAdding(true); }}>Edit</button>
                <button
                  type="button"
                  className="btn btn-line"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await call('/api/account/addresses?id=' + encodeURIComponent(a.id), { method: 'DELETE' });
                      await load();
                    } catch (e) {
                      setMessage(e instanceof Error ? e.message : String(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>

        {adding || draft.id ? (
          <form
            className="acc-settings-form acc-address-form"
            onSubmit={(e) => {
              e.preventDefault();
              void save('/api/account/addresses', draft);
            }}
          >
            <h3>{draft.id ? 'Edit address' : 'New address'}</h3>
            <div className="ck-row-2">
              <label>
                Label (e.g. Home, Office)
                <input className="acc-input" required maxLength={120} value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
              </label>
              <label>
                Recipient name
                <input className="acc-input" required maxLength={120} value={draft.recipient} onChange={(e) => setDraft({ ...draft, recipient: e.target.value })} />
              </label>
            </div>
            <div className="ck-row-2">
              <label>
                Phone number
                <input className="acc-input" required maxLength={120} value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
              </label>
              <label>
                Area or town
                <input className="acc-input" required maxLength={120} value={draft.area} onChange={(e) => setDraft({ ...draft, area: e.target.value })} />
              </label>
            </div>
            <label>
              Street address &amp; landmark
              <input className="acc-input" required maxLength={500} value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
            </label>
            <div className="acc-address-actions">
              <button className="btn btn-solid" disabled={busy}>Save address</button>
              <button type="button" className="btn btn-line" onClick={() => { setDraft(empty); setAdding(false); }}>Cancel</button>
            </div>
          </form>
        ) : null}
      </div>

      {message ? <p className="acc-status" role="status">{message}</p> : null}
    </section>
  );
}
