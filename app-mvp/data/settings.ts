/**
 * The shop's settings: their shapes, their defaults, and the one pure rule
 * that uses them (which delivery zone an address falls in).
 *
 * Inert, like data/admin-store.ts, so the server and the browser can both
 * import it. Reading and writing happens in lib/settings.ts.
 *
 * THE DEFAULTS ARE WHAT THE CODE DID BEFORE SETTINGS EXISTED. A shop that has
 * never opened the Settings screen behaves exactly as it did yesterday: the
 * address the assistant gives is the one that was written into it, there are
 * no delivery zones so delivery is still quoted by hand, and the assistant can
 * do everything it could.
 */

import { DEFAULT_CUSTOM, type CustomPricing } from '@/data/custom-frame';
import { DEFAULT_CAMPAIGN, type Campaign } from '@/data/campaign';

export type Business = {
  name: string;
  /** International format without the plus, as wa.me wants it: 2348168572880. */
  whatsapp: string;
  address: string;
  hours: string;
  /** Naira to one US dollar, for showing what the AI cost. The AI is billed in dollars. */
  nairaPerDollar: number;
};

export type Zone = {
  id: string;
  name: string;
  /** Places in this zone, comma separated: "Lekki, Ikoyi, Victoria Island, VI, Ajah". */
  places: string;
  feeMinor: number;
  /** How long it takes, in the customer's words: "2 to 3 days". */
  days: string;
};

/**
 * How long delivery takes, in working days, set once in Settings and shown
 * everywhere a customer reads a delivery time: the home page, product pages,
 * checkout, the framing studio and the assistant. A delivery zone's own "How
 * long" still wins for an address that matches that zone.
 */
export type Delivery = {
  lagosMin: number;
  lagosMax: number;
  nationwideMin: number;
  nationwideMax: number;
  /** For made to order pieces that have no working days of their own. */
  madeToOrderDays: number;
};

/** "2 to 4", or "3" when both ends are the same. */
export const dayRange = (min: number, max: number) => (min === max ? `${min}` : `${min} to ${max}`);

/** "Lagos in 2 to 4 working days, nationwide in 3 to 7." */
export const deliveryLine = (d: Delivery) =>
  `Lagos in ${dayRange(d.lagosMin, d.lagosMax)} working days, nationwide in ${dayRange(d.nationwideMin, d.nationwideMax)}`;

/**
 * What the assistant may do, in groups a shop owner would recognise, rather
 * than one switch per tool. Answering questions, searching the catalogue and
 * fetching a person are always on: an assistant that cannot hand over is worse
 * than none.
 */
export type Capability = 'orders' | 'orderStatus' | 'photos' | 'previews';

export const CAPABILITIES: { id: Capability; label: string; hint: string; tools: string[] }[] = [
  { id: 'orders', label: 'Take orders', hint: 'Fill a cart, quote it, and place the order once the customer says yes. Nothing is charged.', tools: ['show_cart', 'cart_add', 'cart_set', 'quote_cart', 'place_order'] },
  { id: 'orderStatus', label: 'Say where an order is', hint: 'Look up the customer\'s own orders by their number.', tools: ['my_orders', 'order_status'] },
  { id: 'photos', label: 'Read wall photos', hint: 'Look at a photograph of a wall and suggest sizes.', tools: ['size_from_photo'] },
  { id: 'previews', label: 'Send wall previews', hint: 'Send a picture of a piece hanging on a wall at its real size.', tools: ['preview_on_wall'] },
];

export type Assistant = {
  /** Off: every message waits for a person, and the assistant sends nothing. */
  enabled: boolean;
  can: Record<Capability, boolean>;
  /** The shop's own notes to the assistant. They never override its rules. */
  instructions: string;
};

export type Settings = { business: Business; zones: Zone[]; delivery: Delivery; assistant: Assistant; custom: CustomPricing; campaign: Campaign };

export const DEFAULT_SETTINGS: Settings = {
  campaign: DEFAULT_CAMPAIGN,
  delivery: { lagosMin: 2, lagosMax: 4, nationwideMin: 3, nationwideMax: 7, madeToOrderDays: 14 },
  business: {
    name: 'The Frame Shop',
    whatsapp: '2348168572880',
    address: '60 Shipeolu Street, Palmgrove, Lagos',
    hours: '',
    nairaPerDollar: 1550,
  },
  zones: [],
  assistant: {
    enabled: true,
    can: { orders: true, orderStatus: true, photos: true, previews: true },
    instructions: '',
  },
  custom: DEFAULT_CUSTOM,
};

/** Which tools the assistant has, given what the shop allowed. */
export function disabledTools(assistant: Assistant): Set<string> {
  return new Set(CAPABILITIES.filter((capability) => !assistant.can[capability.id]).flatMap((capability) => capability.tools));
}

const words = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/**
 * The delivery zone an area falls in, or null.
 *
 * Matched on whole words, so "Ikeja" matches "Ikeja GRA" but "VI" does not
 * match "Vine Street". The first zone that lists the
 * place wins, so a shop that puts its specific zones first gets the specific
 * price. No match is an honest null, and the shop quotes that one by hand.
 */
export function matchZone(area: string, zones: Zone[]): Zone | null {
  const haystack = words(area);
  if (!haystack.trim()) return null;
  for (const zone of zones) {
    const places = [zone.name, ...zone.places.split(',')].map((place) => words(place)).filter((place) => place.trim());
    if (places.some((place) => haystack.includes(place))) return zone;
  }
  return null;
}
