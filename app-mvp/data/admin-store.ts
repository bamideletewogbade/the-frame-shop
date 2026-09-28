/**
 * The shapes the back office works in, and the arithmetic that goes with them.
 *
 * This file used to be the store itself, holding everything in localStorage.
 * It no longer holds anything. The data lives in Postgres (see db/schema.sql
 * and lib/repo.ts) and reaches the screens over /api/admin/*, which is what
 * lib/admin-client.ts calls.
 *
 * What is left here is deliberately inert: types, labels and two pure
 * functions. That means both the server and the browser can import it, which
 * is the whole reason it is no longer a client module. Nothing in here touches
 * a network, a database or a global.
 */

import type { Product } from '@/data/catalogue';

export type OrderStatus = 'new' | 'confirmed' | 'in_production' | 'ready' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'part_paid' | 'paid';

export const ORDER_STATUS: { id: OrderStatus; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'in_production', label: 'Being made' },
  { id: 'ready', label: 'Ready' },
  { id: 'out_for_delivery', label: 'Out for delivery' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
];

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  unpaid: 'Unpaid',
  part_paid: 'Part paid',
  paid: 'Paid',
};

export type OrderItem = { productSlug: string; name: string; sizeLabel: string; finish: string; qty: number; unitMinor: number };

export type Order = {
  id: string;
  reference: string;
  customerName: string;
  phone: string;
  area: string;
  channel: 'shop' | 'whatsapp' | 'instagram' | 'walk_in';
  items: OrderItem[];
  deliveryMinor: number;
  status: OrderStatus;
  payment: PaymentStatus;
  paidMinor: number;
  note: string;
  dueDate: string;
  createdAt: string;
};

export type Enquiry = {
  id: string;
  name: string;
  phone: string;
  /**
   * Which channel the conversation came in on. The assistant is one service
   * behind several front doors, so this has to travel with every enquiry: the
   * same agent answers on the website today and on WhatsApp and Instagram next,
   * and "where did this person reach us" is the question she will ask first.
   */
  channel: 'whatsapp' | 'instagram' | 'website';
  message: string;
  stage: 'new' | 'answered' | 'quoted' | 'ordered' | 'lost';
  createdAt: string;
  /** What they were looking at when they left details, by slug. */
  interest?: string;
  /** The conversation, so she can read what was said before she replies. */
  transcript?: string;
  /** Set when the assistant captured this rather than a person typing it in. */
  capturedByAssistant?: boolean;
};

export type Customer = { id: string; name: string; phone: string; area: string; note: string };

export type Store = {
  orders: Order[]; enquiries: Enquiry[]; customers: Customer[]; stock: Record<string, number>;
  /** The whole catalogue, whatever each piece's status. See lib/products.ts. */
  products: Product[];
};

export const EMPTY_STORE: Store = { orders: [], enquiries: [], customers: [], stock: {}, products: [] };

export const orderTotal = (order: Order) =>
  order.items.reduce((sum, item) => sum + item.unitMinor * item.qty, 0) + order.deliveryMinor;

export const outstanding = (order: Order) => Math.max(0, orderTotal(order) - order.paidMinor);
