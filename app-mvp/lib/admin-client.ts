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

import type { Enquiry, Job, Order, OrderItem, OrderStatus, Quote, Store, Unscheduled } from '@/data/admin-store';
import { EMPTY_STORE } from '@/data/admin-store';
import type { Settings } from '@/data/settings';
import type { AiUsage } from '@/lib/ai-log';
import type { FollowupItem } from '@/lib/followup';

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

export type OrderPatch = Partial<Pick<Order,
  'status' | 'payment' | 'paidMinor' | 'deliveryMinor' | 'dueDate' | 'note' | 'area'
  | 'fulfilment' | 'address' | 'install' | 'deliveryOn' | 'driver'>>;

export async function patchOrder(id: string, patch: OrderPatch): Promise<Order> {
  const data = await send('/api/admin/orders', {
    method: 'PATCH',
    body: JSON.stringify({ id, ...patch }),
  });
  return data.order as Order;
}

export type NewOrderItemInput =
  | Pick<OrderItem, 'productSlug' | 'qty'>
  | { productSlug: 'custom-frame'; name: string; sizeLabel: string; finish: string; qty: number; unitMinor: number };

/**
 * Catalogue lines carry slugs and quantities only; custom frame lines carry
 * the shop's dimensions, finish, and unit price.
 */
export async function createOrder(draft: {
  customerName: string;
  phone: string;
  area: string;
  items: NewOrderItemInput[];
  channel?: Order['channel'];
  note?: string;
  deliveryMinor?: number;
  dueDate?: string;
  fulfilment?: Order['fulfilment'];
  address?: string;
  install?: boolean;
  /** Paid for and taken away at the counter: saved as already picked up. */
  handedOver?: boolean;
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

/** Null stops counting the piece, so it is never shown as sold out. */
export async function setStock(productSlug: string, qty: number | null): Promise<void> {
  await send('/api/admin/stock', {
    method: 'PATCH',
    body: JSON.stringify({ productSlug, qty }),
  });
}

/** Quotes. Lines may carry a price: see app/api/admin/quotes/route.ts for why that is allowed here. */
export async function fetchQuotes(): Promise<{ quotes: Quote[]; today: string }> {
  return await send('/api/admin/quotes') as { quotes: Quote[]; today: string };
}

export type QuoteInput = Omit<Quote, 'id' | 'reference' | 'token' | 'status' | 'sentAt' | 'acceptedAt' | 'orderId' | 'orderReference' | 'createdAt'> & { id?: string };

export async function saveQuote(input: QuoteInput): Promise<Quote> {
  const data = await send('/api/admin/quotes', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify(input) });
  return data.quote as Quote;
}

export async function quoteAction(id: string, action: 'sent' | 'declined' | 'accept', revision?: number, optionId?: string): Promise<{ quote: Quote; orderReference?: string }> {
  return await send('/api/admin/quotes', { method: 'PATCH', body: JSON.stringify({ id, action, revision, optionId }) }) as { quote: Quote; orderReference?: string };
}

/** Settings, and what the AI has cost. Pass usage: false when only the settings are needed. */
/** Whether the Bachs keys are set, and which kind. Never the keys themselves. */
export type PaymentsStatus = { configured: boolean; mode: 'live' | 'test'; webhook: boolean };

export async function fetchSettings(usage = true): Promise<{ settings: Settings; usage: AiUsage | null; payments?: PaymentsStatus }> {
  return await send(`/api/admin/settings${usage ? '' : '?usage=0'}`) as { settings: Settings; usage: AiUsage | null; payments?: PaymentsStatus };
}

export async function saveSettings<K extends keyof Settings>(key: K, value: Settings[K]): Promise<Settings> {
  const data = await send('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ key, value }) });
  return data.settings as Settings;
}

/** Quotes that have gone quiet, each with what to do next. May call Jev; see lib/followup.ts. */
export async function fetchFollowups(): Promise<FollowupItem[]> {
  return (await send('/api/admin/quotes/followup')).items as FollowupItem[];
}

export async function followupAction(id: string, action: 'chased' | 'snooze' | 'note', note?: string): Promise<void> {
  await send('/api/admin/quotes/followup', { method: 'PATCH', body: JSON.stringify({ id, action, note }) });
}

/** The workshop board. */
export type Board = { jobs: Job[]; unscheduled: Unscheduled[] };

export async function fetchBoard(): Promise<Board> {
  return await send('/api/admin/production') as Board;
}

export async function sendToWorkshop(itemId: number): Promise<Board> {
  return await send('/api/admin/production', { method: 'POST', body: JSON.stringify({ itemId }) }) as Board;
}

export async function patchJob(id: number, patch: Partial<Pick<Job, 'stage' | 'assignee' | 'note'>>): Promise<{ orderStatus: OrderStatus }> {
  return await send('/api/admin/production', { method: 'PATCH', body: JSON.stringify({ id, ...patch }) }) as { orderStatus: OrderStatus };
}
