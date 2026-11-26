/**
 * Custom framing: the rates Ope sets, and the one rule that turns a size and a
 * finish into a price.
 *
 * Inert, so the browser (for the live price) and the server (for the order)
 * run exactly the same arithmetic. The server never trusts a price sent from
 * the browser; it recomputes it here from the stored rates.
 *
 * THE MODEL IS DELIBERATELY SIMPLE ENOUGH TO EXPLAIN ON THE PHONE:
 *
 *   price = area in square inches x (finish rate + print rate if we print it)
 *   never less than the minimum, rounded up to the nearest ₦500
 *
 * A frame shop prices by size and moulding, and area is the number customers
 * already understand. Edge cases (odd shapes, very large work, mounting a
 * jersey) go to WhatsApp, which the page says.
 */

export type CustomFinish = {
  id: string;
  name: string;
  /** Approximate colour used in the customer preview. */
  color?: string;
  /** Kobo per square inch of the finished frame, for the frame and glazing. */
  rateMinor: number;
};

const FINISH_COLORS: Record<string, string> = { black: '#1C1A17', white: '#F4F1EA', walnut: '#5A3B25', brown: '#5A3B25', gold: '#B38B45', ornate: '#A67C2E' };
export const finishColor = (finish: Pick<CustomFinish, 'id' | 'color'>) =>
  finish.color && /^#[0-9a-f]{6}$/i.test(finish.color) ? finish.color : FINISH_COLORS[finish.id] ?? '#1C1A17';

/** How a size leaves the studio. Bike sizes fit a dispatch rider; van sizes do not. */
export type SizeCarrier = string;

/** Delivery methods are editable; legacy settings gain the starting methods on read. */
export type CustomDeliveryMethod = { id: string; name: string; extraMinor: number; useVanRates?: boolean };
export const DEFAULT_DELIVERY_METHODS: CustomDeliveryMethod[] = [
  { id: 'bike', name: 'Bike', extraMinor: 0 },
  { id: 'van', name: 'Van', extraMinor: 0, useVanRates: true },
  { id: 'car', name: 'Car', extraMinor: 0 },
];
export function framingDeliveryMethods(pricing: Pick<CustomPricing, 'deliveryMethods' | 'deliveryMethodsManaged'>) {
  if (pricing.deliveryMethodsManaged) return pricing.deliveryMethods ?? [];
  const added = pricing.deliveryMethods ?? [];
  // Avoid adding a second Car if an admin already created one.
  return [...DEFAULT_DELIVERY_METHODS.filter(method => !added.some(entry => entry.id === method.id || entry.name.trim().toLowerCase() === method.name.toLowerCase())), ...added];
}
export function framingDeliveryFee(zone: { feeMinor: number; vanExtraMinor: number } | null, carrier: string, pricing: Pick<CustomPricing, 'deliveryMethods' | 'deliveryMethodsManaged'>) {
  const method = framingDeliveryMethods(pricing).find(entry => entry.id === carrier);
  if (!method) throw new Error('This size has an unavailable delivery method. Please contact the shop.');
  return zone ? zone.feeMinor + (method.useVanRates ? zone.vanExtraMinor : 0) + method.extraMinor : 0;
}

export function defaultFramingCarrier(pricing: Pick<CustomPricing, 'deliveryMethods' | 'deliveryMethodsManaged'>, large: boolean) {
  const methods = framingDeliveryMethods(pricing);
  return methods.find(method => method.id === (large ? 'van' : 'bike'))?.id ?? methods[0]?.id ?? '';
}

/** Validate writes before cleaning, so invalid methods never silently become bike delivery. */
export function deliveryMethodsProblem(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return '';
  const input = raw as { deliveryMethods?: unknown; deliveryMethodsManaged?: unknown; sizes?: unknown };
  const managed = input.deliveryMethodsManaged === true;
  const methods = input.deliveryMethods ?? [];
  if (!Array.isArray(methods) || methods.length > 23 || (managed && methods.length === 0)) return 'Keep between 1 and 23 delivery methods.';
  const ids = new Set<string>(managed ? [] : ['bike', 'van']);
  const names = new Set<string>(managed ? [] : ['bike', 'van']);
  for (const method of methods) {
    if (!method || typeof method !== 'object') return 'Give each delivery method a name and a valid extra charge.';
    const { id, name, extraMinor, useVanRates } = method;
    if (useVanRates !== undefined && typeof useVanRates !== 'boolean') return 'Choose whether to use the area van rates.';
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id) || ids.has(id)) return 'Each delivery method needs a unique ID.';
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 40 || names.has(name.trim().toLowerCase())) return 'Give each delivery method a different name (up to 40 characters).';
    if (!Number.isSafeInteger(extraMinor) || extraMinor < 0 || extraMinor > 100_000_000) return 'Extra delivery charges must be between ₦0 and ₦1,000,000.';
    ids.add(id); names.add(name.trim().toLowerCase());
  }
  if (Array.isArray(input.sizes) && input.sizes.some(size => size?.carrier && !ids.has(size.carrier))) return 'A size uses a delivery method that is missing. Reassign that size before removing the method.';
  return '';
}

/**
 * One line of the shop's price list. Stored short side first, so 16 x 20 and
 * 20 x 16 are the same row and the customer's orientation never changes the price.
 */
export type CustomSize = {
  id: string;
  width: number;
  height: number;
  /** Print & frame price per finish id, in kobo. Zero or missing: that finish is not made at this size. */
  framedMinor: Record<string, number>;
  /** Canvas print only, in kobo. Zero: not offered at this size. */
  canvasMinor: number;
  carrier: SizeCarrier;
};

export type CustomPricing = {
  /** Off: the page still shows, but sends people to WhatsApp instead of pricing. */
  enabled: boolean;
  /**
   * 'table': each size has its own price, as on the shop's printed price list.
   * 'area': size x finish rate, the original formula. Kept as the fallback.
   */
  mode: 'table' | 'area';
  sizes: CustomSize[];
  deliveryMethods?: CustomDeliveryMethod[];
  deliveryMethodsManaged?: boolean;
  /** Percent off the list price when the customer brings their own artwork (we frame, we do not print). */
  ownArtworkOffPct: number;
  studioTitle?: string;
  studioIntro?: string;
  allowSpacePreview?: boolean;
  finishes: CustomFinish[];
  /** Kobo per square inch, added when the shop prints the customer's photo. */
  printRateMinor: number;
  /** Kobo. The smallest job worth taking. */
  minimumMinor: number;
  /** Working days to make, shown to the customer and used as the order due date. */
  leadDays: number;
  minInches: number;
  maxInches: number;
};

/**
 * The shop's printed price list of 15 November 2026: width, height, naira.
 * One price per size, whatever the frame colour (black, white, gold, brown).
 * 5 x 7 is no longer on the list; that size is bulk orders only, on WhatsApp.
 *
 * This is the starting point and the "Load the shop price list" button in
 * the Framing studio. What the site charges is whatever is saved there.
 */
export const SHOP_PRICE_LIST: Array<[number, number, number]> = [
  [12, 16, 12_000], [16, 20, 15_000], [18, 24, 20_000], [20, 30, 30_000], [24, 36, 40_000],
  [24, 40, 45_000], [24, 48, 50_000], [30, 40, 50_000], [30, 48, 65_000], [36, 48, 70_000],
  [30, 60, 70_000], [36, 60, 80_000], [36, 70, 90_000], [36, 84, 110_000], [42, 50, 80_000],
  [42, 60, 85_000], [42, 70, 95_000], [42, 84, 120_000], [42, 90, 140_000],
  // Other sizes
  [16, 16, 15_000], [20, 20, 20_000], [24, 24, 30_000], [24, 30, 40_000], [20, 40, 40_000],
  [24, 60, 65_000], [24, 70, 80_000], [30, 70, 85_000],
];

/**
 * PLACEHOLDER print-only prices: half the framed price, rounded up to ₦500.
 * The shop has not given its print-only prices yet; these exist only so the
 * "Print only" option can be tested. Replace them with the real ones in
 * Admin, Framing studio (the canvas price column), or here.
 */
export const placeholderPrintOnly = (framedNaira: number) => Math.ceil(framedNaira / 2 / 500) * 500;

/** The printed price list as rows, the same price for each of the given finishes. */
export function shopPriceList(finishIds: string[]): CustomSize[] {
  return SHOP_PRICE_LIST.map(([width, height, naira]) => ({
    id: `s${width}x${height}`,
    width,
    height,
    framedMinor: Object.fromEntries(finishIds.map((id) => [id, naira * 100])),
    canvasMinor: placeholderPrintOnly(naira) * 100,
    carrier: Math.max(width, height) >= 40 ? 'van' as const : 'bike' as const,
  }));
}

/**
 * How the studio starts: the printed price list, in the four frame colours
 * on it. The per-square-inch rates are only used if she switches to pricing
 * by area. She changes all of it in the Framing studio.
 */
export const DEFAULT_CUSTOM: CustomPricing = {
  enabled: true,
  mode: 'table',
  sizes: shopPriceList(['black', 'white', 'gold', 'brown']),
  ownArtworkOffPct: 0,
  studioTitle: "The framing studio",
  studioIntro: "Make it yours. Pick one of our pictures, choose a size, and see the price straight away.",
  allowSpacePreview: true,
  finishes: [
    { id: 'black', name: 'Black', rateMinor: 3_200 },
    { id: 'white', name: 'White', rateMinor: 3_200 },
    { id: 'gold', name: 'Gold', rateMinor: 4_400 },
    { id: 'brown', name: 'Brown', rateMinor: 3_800 },
  ],
  printRateMinor: 2_000,
  minimumMinor: 1_500_000,
  // Production takes 2 working days (the shop, 17 Nov 2026).
  leadDays: 2,
  minInches: 8,
  maxInches: 72,
};

/** Sizes people actually ask for, in inches, portrait way up. */
export const CUSTOM_SIZES: Array<[number, number]> = [
  [12, 16], [16, 20], [20, 24], [24, 36], [30, 40], [36, 48],
];

export type CustomChoice = {
  width: number;
  height: number;
  /** Left out on the website, where the customer does not choose a frame colour. */
  finishId?: string;
  /** True when the shop prints the photo; false when the customer brings the artwork. */
  print: boolean;
  /** Canvas print only: we print on canvas, the customer frames it. No finish, no mount. */
  canvas?: boolean;
  qty: number;
};

export type CustomPrice =
  | {
    ok: true; unitMinor: number; totalMinor: number; finish: CustomFinish; areaSqIn: number; atMinimum: boolean;
    /** The price-list row used, when pricing from the table. */
    size: CustomSize | null;
    /** True when a typed size was priced as the next list size up. */
    upsized: boolean;
  }
  | { ok: false; error: string };

const ROUND_TO = 50_000; // ₦500
const roundUp = (minor: number) => Math.ceil(minor / ROUND_TO) * ROUND_TO;

/** True when the price list is in charge: table mode with at least one usable row. */
export const usesTable = (pricing: CustomPricing) => pricing.mode === 'table' && pricing.sizes.length > 0;

/** "16 x 20", short side first, quarter inches at most. */
export const sizeName = (size: Pick<CustomSize, 'width' | 'height'>) => `${trim(size.width)} x ${trim(size.height)}`;

/**
 * The list row for a size, either way up. An exact match wins; otherwise the
 * smallest row the piece fits inside, because a frame can be cut down but
 * never stretched. Null when it is bigger than anything on the list.
 */
export function sizeFor(sizes: CustomSize[], width: number, height: number): { size: CustomSize; exact: boolean } | null {
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  const exact = sizes.find((size) => size.width === short && size.height === long);
  if (exact) return { size: exact, exact: true };
  const fits = sizes
    .filter((size) => size.width >= short && size.height >= long)
    .sort((a, b) => a.width * a.height - b.width * b.height);
  return fits[0] ? { size: fits[0], exact: false } : null;
}

/** The finish a canvas-only line carries on an order, so every line still names what was made. */
export const CANVAS_FINISH: CustomFinish = { id: 'canvas', name: 'Canvas print', rateMinor: 0 };

/** Price-list rows sold as canvas prints. */
export const canvasSizes = (pricing: CustomPricing) => (usesTable(pricing) ? pricing.sizes.filter((size) => size.canvasMinor > 0) : []);

/** True when the shop sells canvas prints on their own at one size or more. */
export const sellsCanvas = (pricing: CustomPricing) => canvasSizes(pricing).length > 0;

/** The sizes a customer can tap: the price list when it is in charge, the usual sizes otherwise. */
export function offeredSizes(pricing: CustomPricing, canvas = false): Array<[number, number]> {
  if (canvas) return [...canvasSizes(pricing)].sort((a, b) => a.width * a.height - b.width * b.height).map((size) => [size.width, size.height]);
  return usesTable(pricing)
    ? [...pricing.sizes].sort((a, b) => a.width * a.height - b.width * b.height).map((size) => [size.width, size.height])
    : CUSTOM_SIZES;
}

export function priceCustom(pricing: CustomPricing, choice: CustomChoice): CustomPrice {
  const { width, height } = choice;
  if (!Number.isFinite(width) || !Number.isFinite(height) || !width || !height) return { ok: false, error: 'Enter the width and height.' };
  if (width < pricing.minInches || height < pricing.minInches) return { ok: false, error: `The smallest we make is ${pricing.minInches} inches a side.` };
  const qty = Math.min(20, Math.max(1, Math.round(choice.qty) || 1));
  const areaSqIn = Math.round(width * height);

  // Canvas print only: priced from the canvas column, at the smallest canvas
  // size the piece fits. No finish, no own-artwork discount: we always print.
  if (choice.canvas) {
    const sizes = canvasSizes(pricing);
    if (!sizes.length) return { ok: false, error: 'Canvas prints are ordered on WhatsApp at the moment.' };
    const found = sizeFor(sizes, width, height);
    if (!found) {
      const largest = [...sizes].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return { ok: false, error: `Our largest canvas print is ${sizeName(largest)} in. Message us and we will quote yours.` };
    }
    const unitMinor = found.size.canvasMinor;
    return { ok: true, unitMinor, totalMinor: unitMinor * qty, finish: CANVAS_FINISH, areaSqIn, atMinimum: false, size: found.size, upsized: !found.exact };
  }

  // The customer no longer picks a frame colour online. With no finish named,
  // the price is the first finish on the list (the first one made at that size).
  const named = pricing.finishes.find((entry) => entry.id === choice.finishId);
  if (choice.finishId && !named) return { ok: false, error: 'Choose a finish.' };

  if (usesTable(pricing)) {
    const found = sizeFor(pricing.sizes, width, height);
    if (!found) {
      const largest = [...pricing.sizes].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return { ok: false, error: `Our largest listed size is ${sizeName(largest)} in. Message us and we will quote yours.` };
    }
    const finish = named ?? pricing.finishes.find((entry) => (found.size.framedMinor[entry.id] ?? 0) > 0);
    if (!finish) return { ok: false, error: `${sizeName(found.size)} in is not priced yet. Message us and we will quote yours.` };
    const listMinor = found.size.framedMinor[finish.id] ?? 0;
    if (listMinor <= 0) return { ok: false, error: `${finish.name} is not made at ${sizeName(found.size)} in. Choose another finish.` };
    const off = Math.min(90, Math.max(0, pricing.ownArtworkOffPct || 0));
    const unitMinor = choice.print || !off ? listMinor : roundUp(listMinor * (100 - off) / 100);
    return { ok: true, unitMinor, totalMinor: unitMinor * qty, finish, areaSqIn, atMinimum: false, size: found.size, upsized: !found.exact };
  }

  const finish = named ?? pricing.finishes[0];
  if (!finish) return { ok: false, error: 'Choose a finish.' };
  if (width > pricing.maxInches || height > pricing.maxInches) return { ok: false, error: `For anything over ${pricing.maxInches} inches, message us and we will quote it.` };
  const raw = areaSqIn * (finish.rateMinor + (choice.print ? pricing.printRateMinor : 0));
  const atMinimum = raw < pricing.minimumMinor;
  const unitMinor = roundUp(Math.max(raw, pricing.minimumMinor));
  return { ok: true, unitMinor, totalMinor: unitMinor * qty, finish, areaSqIn, atMinimum, size: null, upsized: false };
}

/**
 * A starting price list worked out from the per-square-inch rates, so
 * switching to the table changes no price until the shop edits it. The two
 * biggest usual sizes start as van sizes.
 */
export function tableFromRates(pricing: CustomPricing): CustomSize[] {
  return CUSTOM_SIZES.map(([width, height]) => ({
    id: `s${width}x${height}`,
    width,
    height,
    framedMinor: Object.fromEntries(pricing.finishes.map((finish) => {
      const price = priceCustom({ ...pricing, mode: 'area' }, { width, height, finishId: finish.id, print: true, qty: 1 });
      return [finish.id, price.ok ? price.unitMinor : 0];
    })),
    canvasMinor: 0,
    carrier: Math.max(width, height) >= 40 ? 'van' : 'bike',
  }));
}

export type PastedRow = { width: number; height: number; prices: number[]; line: string };

/**
 * Reads a price list pasted from WhatsApp or a document, one size a line:
 *
 *   12x16 - ₦15,000
 *   16 by 20 = 25k, canvas 12k
 *   A2 (16.5 x 23.4)  N 30000
 *
 * Returns naira amounts in the order they appear after the size. Lines with
 * no size are ignored, so headings and greetings can be pasted along with it.
 */
export function parsePriceList(text: string): PastedRow[] {
  const rows: PastedRow[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const size = /(\d{1,3}(?:\.\d+)?)\s*(?:"|in(?:ches)?)?\s*(?:x|×|\*|by)\s*(\d{1,3}(?:\.\d+)?)/i.exec(line);
    if (!size) continue;
    const width = Number(size[1]);
    const height = Number(size[2]);
    if (!width || !height) continue;
    const rest = line.slice(size.index + size[0].length);
    const prices: number[] = [];
    for (const match of rest.matchAll(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k\b)?/gi)) {
      const amount = Number(match[1].replace(/,/g, '')) * (match[2] ? 1000 : 1);
      // Anything under ₦500 is a stray number (a quantity, an inch), not a price.
      if (amount >= 500 && amount <= 100_000_000) prices.push(Math.round(amount));
    }
    if (prices.length) rows.push({ width: Math.min(width, height), height: Math.max(width, height), prices, line });
  }
  return rows;
}

/** How a custom line reads on an order, a receipt and in the workshop. */
export function customLabel(choice: Pick<CustomChoice, 'width' | 'height' | 'print' | 'canvas'>) {
  const what = choice.canvas ? 'canvas print only, unframed' : choice.print ? 'we print your photo' : 'your own artwork';
  return `${trim(choice.width)} x ${trim(choice.height)} in, ${what}`;
}

const trim = (n: number) => String(Math.round(n * 4) / 4);
