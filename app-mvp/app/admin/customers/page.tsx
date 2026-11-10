'use client';

import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { AdminAccounts } from '@/components/admin-accounts';
import { money } from '@/data/catalogue';
import { orderTotal, type Store } from '@/data/admin-store';
import { fetchStore } from '@/lib/admin-client';
import { phoneKey, waNumber } from '@/lib/phone';

export default function AdminCustomers() {
  const [store, setStore] = useState<Store | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    fetchStore().then((result) => {
      setStore(result.store);
      if (!result.ok) setFailed(result.error);
    });
  }, []);

  if (!store) return <AdminShell current="/admin/customers" title="Customers">Loading...</AdminShell>;
  if (failed) return <AdminShell current="/admin/customers" title="Customers"><p className="ad-fail">{failed}</p></AdminShell>;

  // Matched on the normalised number, not the raw string. An order taken over
  // the counter may have 08031234567 on it and the same person's WhatsApp
  // enquiry 2348031234567, and comparing the text showed them nothing bought.
  const people = store.customers.map((customer) => {
    const key = phoneKey(customer.phone);
    const theirs = key ? store.orders.filter((order) => phoneKey(order.phone) === key) : [];
    return { ...customer, count: theirs.length, spent: theirs.reduce((sum, order) => sum + orderTotal(order), 0) };
  }).sort((a, b) => b.spent - a.spent);

  return (
    <AdminShell current="/admin/customers" title="Customers" lead="Who has bought, what they spent, and how to reach them.">
      <div className="ad-panel">
        <header><h2>{people.length} customers</h2><small>Sorted by what they have spent</small></header>
        {people.map((person) => (
          <div className="row row-cust" key={person.id}>
            <div>
              <strong>{person.name}</strong>
              <small>{person.phone} · {person.area}</small>
            </div>
            <div className="muted">{person.count} order{person.count === 1 ? '' : 's'}</div>
            <span className="money">{money(person.spent)}</span>
            {/* "How to reach them" used to be a number to retype. */}
            {person.phone ? (
              <div className="cust-reach">
                <a className="ad-btn" href={`tel:${person.phone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${person.name}`}>Call</a>
                {waNumber(person.phone) ? (
                  <a className="ad-btn" target="_blank" rel="noreferrer" aria-label={`Message ${person.name} on WhatsApp`}
                    href={`https://wa.me/${waNumber(person.phone)}?text=${encodeURIComponent(`Hello ${person.name}, this is The Frame Shop. `)}`}>WhatsApp</a>
                ) : null}
              </div>
            ) : <span />}
          </div>
        ))}
      </div>
      <AdminAccounts />
      <p style={{ color: 'var(--warm)', fontSize: '.875rem', maxWidth: '60ch' }}>
        A customer record is created the first time someone orders. Repeat buyers are the cheapest
        sales you will ever make, so this list is worth keeping clean.
      </p>
    </AdminShell>
  );
}

