'use client';

/**
 * How the back office screens talk to the database.
 *
 * Every call goes to /api/admin/*, which proxy.ts gates behind the passcode.
 * The browser never sees a connection string and never composes SQL; it asks
 * for a change and the server decides whether that change is allowed.
 *
 * WRITES ARE GRANULAR ON PURPOSE. The old localStorage version rewrote the
 * whole store on every keystroke, which was fine when the store was one browser
 * tab and is wrong the moment two people are signed in: Ope marking an order
 * delivered on her phone would silently undo a note her assistant typed thirty
 * seconds earlier on the laptop. One request changes one row.
 */

import type { Enquiry, Order, OrderItem, Store } from '@/data/admin-store';
import { EMPTY_STORE } from '@/data/admin-store';

export type LoadResult =
  | { ok: true; store: Store }
  | { ok: false; store: Store; error: string };

async function send(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'That did not save.');
  }
  return data;
}

/**
 * Reads the whole back office.
 *
 * Returns a usable empty store on failure rather than throwing, because a
 * screen that renders nothing at all is indistinguishable from a screen that is
 * still loading, and the person waiting deserves to be told which it is.
 */
export async function fetchStore(): Promise<LoadResult> {
  try {
    const data = await send('/api/admin/data');
    return { ok: true, store: data as unknown as Store };
  } catch (error) {
    return {
      ok: false,
      store: EMPTY_STORE,
      error: error instanceof Error ? error.message : 'The back office could not be loaded.',
    };
  }
}

export async function patchOrder(id: string, patch: Partial<Pick<Order,
  'status' | 'payment' | 'paidMinor' | 'dueDate' | 'note' | 'area'>>): Promise<Order> {
  const data = await send('/api/admin/orders', {
    method: 'PATCH',
    body: JSON.stringify({ id, ...patch }),
  });
  return data.order as Order;
}

/**
 * `items` carries slugs and quantities only. The prices, names, sizes and
 * finishes are read from the catalogue on the server, so nothing here decides
 * what anything costs.
 */
export async function createOrder(draft: {
  customerName: string;
  phone: string;
  area: string;
  items: Array<Pick<OrderItem, 'productSlug' | 'qty'>>;
  channel?: Order['channel'];
  note?: string;
  deliveryMinor?: number;
  dueDate?: string;
}): Promise<Order> {
  const data = await send('/api/admin/orders', {
    method: 'POST',
    body: JSON.stringify(draft),
  });
  return data.order as Order;
}

export async function patchEnquiry(id: string, stage: Enquiry['stage']): Promise<Enquiry> {
  const data = await send('/api/admin/enquiries', {
    method: 'PATCH',
    body: JSON.stringify({ id, stage }),
  });
  return data.enquiry as Enquiry;
}

export async function setStock(productSlug: string, qty: number): Promise<void> {
  await send('/api/admin/stock', {
    method: 'PATCH',
    body: JSON.stringify({ productSlug, qty }),
  });
}
