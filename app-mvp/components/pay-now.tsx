'use client';

import { useEffect, useState } from 'react';
import { Lock } from '@/lib/icons';

/** Return to Paystack checkout, or contact the studio when online payment is unavailable. */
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
