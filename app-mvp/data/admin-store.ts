import type { WallDesign } from './wall-design';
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

export type OrderItem = {
  productSlug: string; name: string; sizeLabel: string; finish: string; qty: number; unitMinor: number;
  /** Cost to make one, when known. Only ever set on the way in; see createOrder. */
  costMinor?: number | null;
};

export type Order = {
  approvedDesign?: { design: WallDesign; revision: number; reference: string; rooms?: number } | null;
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
  /** Delivered to them, or collected from the shop. */
  fulfilment: 'delivery' | 'collection';
  /** Street, estate, landmark: what the driver needs beyond the area. */
  address: string;
  /** The shop hangs it as well as dropping it off. */
  install: boolean;
  /** The day it is going out, YYYY-MM-DD, or empty when not yet planned. */
  deliveryOn: string;
  driver: string;
  deliveredAt: string;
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

/**
 * QUOTES. `productSlug` is a catalogue slug, 'custom' for a job that is not in
 * the catalogue, or 'service' for labour such as installation.
 */
export type QuoteItem = {
  productSlug: string; name: string; sizeLabel: string; finish: string; qty: number; unitMinor: number;
  /** What the line costs the shop, each. Never sent to the customer's link. */
  costMinor?: number | null;
};

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'declined' | 'expired';

export type Quote = {
  revision: number;
  design: WallDesign | null;
  id: string;
  reference: string;
  token: string;
  enquiryId: string | null;
  customerName: string;
  phone: string;
  area: string;
  channel: Order['channel'];
  title: string;
  rooms: number;
  items: QuoteItem[];
  deliveryMinor: number;
  depositPct: number;
  leadDays: number;
  validUntil: string;
  note: string;
  /** Expired is worked out on read: a draft or sent quote past its date. */
  status: QuoteStatus;
  sentAt: string;
  acceptedAt: string;
  orderId: string | null;
  orderReference: string;
  createdAt: string;
};

export const QUOTE_LABEL: Record<QuoteStatus, string> = {
  draft: 'Draft', sent: 'Sent', accepted: 'Accepted', declined: 'Declined', expired: 'Expired',
};

/** One room's pieces, times the rooms, plus delivery. The deposit is rounded to the naira. */
export function quoteTotals(quote: Pick<Quote, 'items' | 'rooms' | 'deliveryMinor' | 'depositPct'>) {
  const perRoom = quote.items.reduce((sum, item) => sum + item.unitMinor * item.qty, 0);
  const pieces = perRoom * Math.max(1, quote.rooms);
  const total = pieces + quote.deliveryMinor;
  const deposit = Math.round((total * quote.depositPct) / 100 / 100) * 100;
  return { perRoom, pieces, total, deposit, balance: total - deposit };
}

/** PRODUCTION. In the order a frame is made; a job may skip a stage it does not need. */
export type JobStage = 'waiting' | 'print' | 'cut' | 'frame' | 'check' | 'done';

export const JOB_STAGES: { id: JobStage; label: string }[] = [
  { id: 'waiting', label: 'Waiting' },
  { id: 'print', label: 'Printing' },
  { id: 'cut', label: 'Cutting' },
  { id: 'frame', label: 'Framing' },
  { id: 'check', label: 'Checking' },
  { id: 'done', label: 'Done' },
];

export type Job = {
  approvedDesign: { design: WallDesign; revision: number; reference: string; rooms?: number } | null;
  id: number;
  orderId: string;
  orderReference: string;
  customerName: string;
  orderStatus: OrderStatus;
  dueDate: string;
  productSlug?: string;
  name: string;
  sizeLabel: string;
  finish: string;
  qty: number;
  stage: JobStage;
  assignee: string;
  note: string;
  orderNote?: string;
};

const PHOTO_LINE_RE = /^Customer photo:\s*(\/api\/admin\/wall-images\?id=[0-9a-f-]{36})\s*$/im;

/** Separates an embedded customer photo URL from the human-readable order note. */
export function extractOrderPhoto(note: string): { photoUrl: string | null; displayNote: string } {
  if (!note) return { photoUrl: null, displayNote: '' };
  const match = note.match(PHOTO_LINE_RE);
  if (!match) return { photoUrl: null, displayNote: note };
  const displayNote = note
    .split('\n')
    .filter((line) => !PHOTO_LINE_RE.test(line.trim()))
    .join('\n')
    .trim();
  return { photoUrl: match[1], displayNote };
}

/** Re-attaches the customer photo URL line when saving an edited note. */
export function mergeOrderPhoto(editedNote: string, existingNote: string): string {
  const { photoUrl } = extractOrderPhoto(existingNote);
  const cleaned = editedNote
    .split('\n')
    .filter((line) => !PHOTO_LINE_RE.test(line.trim()))
    .join('\n')
    .trim();
  if (!photoUrl) return cleaned;
  return [cleaned, `Customer photo: ${photoUrl}`].filter(Boolean).join('\n');
}

/** A line on an in-flight order that has no job card, so the shop can send it to the workshop. */
export type Unscheduled = { itemId: number; orderId: string; orderReference: string; customerName: string; name: string; sizeLabel: string; qty: number };

/** Days from today to a YYYY-MM-DD date, in Lagos. Negative is late. */
export function daysUntil(date: string, today = lagosToday()) {
  if (!date) return Infinity;
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Today's date in Lagos, YYYY-MM-DD. The shop's day, not the server's. */
export function lagosToday() {
  return new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
}
