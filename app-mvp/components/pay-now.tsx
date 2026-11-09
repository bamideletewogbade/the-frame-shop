'use client';

import { useEffect, useState } from 'react';
import { Lock } from '@/lib/icons';

/**
 * "Pay now", shown only once Paystack is switched on. Until then it renders
 * nothing, and the customer sees what they always did: the shop will send how
 * to pay. It links to the order's pay page, which offers the down payment or
 * the full amount.
 */
export function PayNow({ orderId, label = 'Pay now', className = 'btn btn-solid' }: { orderId: string; label?: string; className?: string }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let live = true;
    fetch('/api/pay', { cache: 'no-store' })
      .then((response) => response.json() as Promise<{ enabled?: boolean }>)
      .then((data) => { if (live) setEnabled(Boolean(data.enabled)); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  if (!enabled) return null;
  return <a className={className} href={`/pay/${orderId}`}><Lock size={15} /> {label}</a>;
}
