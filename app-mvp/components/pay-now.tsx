'use client';

import { useEffect, useState } from 'react';
import { Lock } from '@/lib/icons';

/**
 * The way back to paying for an order, from the customer's account.
 *
 * With Paystack on it says "Pay now" and the pay page offers card, transfer or
 * USSD. With it off it still links to the same page, which then shows the
 * shop's bank details and the order reference. It used to render nothing at
 * all while Paystack was off, so a signed-in customer with an unpaid order had
 * no way back to how to pay.
 */
export function PayNow({ orderId, label = 'Pay now', className = 'btn btn-solid' }: { orderId: string; label?: string; className?: string }) {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/pay', { cache: 'no-store' })
      .then((response) => response.json() as Promise<{ enabled?: boolean }>)
      .then((data) => { if (live) setOnline(Boolean(data.enabled)); })
      .catch(() => { if (live) setOnline(false); });
    return () => { live = false; };
  }, []);
  if (online === null) return null;
  return (
    <a className={className} href={`/pay/${orderId}`}>
      <Lock size={15} /> {online ? label : 'How to pay'}
    </a>
  );
}
