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
  //
  // ONE ROW PER PERSON. A website account is kept apart from the record a
  // phone order made until Ope links them (see the accounts list below), so
  // the same number can sit on two records. Listed separately, each showed
  // every order and the person's spend was counted twice.
  const byKey = new Map<string, typeof store.customers>();
  for (const customer of store.customers) {
    const key = phoneKey(customer.phone) || `id:${customer.id}`;
    byKey.set(key, [...(byKey.get(key) ?? []), customer]);
  }
  const people = [...byKey.entries()].map(([key, records]) => {
    // The fullest record speaks for the person: the one with an area, then the first.
    const lead = records.find((record) => record.area) ?? records[0];
    const theirs = key.startsWith('id:') ? [] : store.orders.filter((order) => phoneKey(order.phone) === key);
    return { ...lead, records: records.length, count: theirs.length, spent: theirs.reduce((sum, order) => sum + orderTotal(order), 0) };
  }).sort((a, b) => b.spent - a.spent);

  return (
    <AdminShell current="/admin/customers" title="Customers" lead="Who has bought, what they spent, and how to reach them.">
      <div className="ad-panel">
        <header><h2>{people.length} customers</h2><small>Sorted by what they have spent</small></header>
        {people.map((person) => (
          <div className="row row-cust" key={person.id}>
            <div>
              <strong>{person.name}</strong>
              <small>{[person.phone, person.area].filter(Boolean).join(' · ')}{person.records > 1 ? ' · also has a website account' : ''}</small>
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

