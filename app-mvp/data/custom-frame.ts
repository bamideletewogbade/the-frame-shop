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

const FINISH_COLORS: Record<string, string> = { black: '#1C1A17', white: '#F4F1EA', walnut: '#5A3B25', gold: '#B38B45', ornate: '#A67C2E' };
export const finishColor = (finish: Pick<CustomFinish, 'id' | 'color'>) =>
  finish.color && /^#[0-9a-f]{6}$/i.test(finish.color) ? finish.color : FINISH_COLORS[finish.id] ?? '#1C1A17';

export type CustomPricing = {
  /** Off: the page still shows, but sends people to WhatsApp instead of pricing. */
  enabled: boolean;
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
 * Starting rates, worked back from her own catalogue: a 24 x 36 in printed
 * portrait in black sells for about ₦45,000, which is roughly ₦52 a square
 * inch all in. She changes these in Settings.
 */
export const DEFAULT_CUSTOM: CustomPricing = {
  enabled: true,
  studioTitle: "The framing studio",
  studioIntro: "Make it yours. Bring your artwork, choose a size and finish, and watch your frame take shape.",
  allowSpacePreview: true,
  finishes: [
    { id: 'black', name: 'Slim black', rateMinor: 3_200 },
    { id: 'white', name: 'Slim white', rateMinor: 3_200 },
    { id: 'walnut', name: 'Walnut', rateMinor: 3_800 },
    { id: 'gold', name: 'Brushed gold', rateMinor: 4_400 },
    { id: 'ornate', name: 'Ornate gold', rateMinor: 5_600 },
  ],
  printRateMinor: 2_000,
  minimumMinor: 1_500_000,
  leadDays: 7,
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
  finishId: string;
  /** True when the shop prints the photo; false when the customer brings the artwork. */
  print: boolean;
  qty: number;
};

export type CustomPrice =
  | { ok: true; unitMinor: number; totalMinor: number; finish: CustomFinish; areaSqIn: number; atMinimum: boolean }
  | { ok: false; error: string };

const ROUND_TO = 50_000; // ₦500

export function priceCustom(pricing: CustomPricing, choice: CustomChoice): CustomPrice {
  const finish = pricing.finishes.find((entry) => entry.id === choice.finishId);
  if (!finish) return { ok: false, error: 'Choose a finish.' };
  const { width, height } = choice;
  if (!Number.isFinite(width) || !Number.isFinite(height) || !width || !height) return { ok: false, error: 'Enter the width and height.' };
  if (width < pricing.minInches || height < pricing.minInches) return { ok: false, error: `The smallest we make is ${pricing.minInches} inches a side.` };
  if (width > pricing.maxInches || height > pricing.maxInches) return { ok: false, error: `For anything over ${pricing.maxInches} inches, message us and we will quote it.` };

  const areaSqIn = Math.round(width * height);
  const raw = areaSqIn * (finish.rateMinor + (choice.print ? pricing.printRateMinor : 0));
  const atMinimum = raw < pricing.minimumMinor;
  const unitMinor = Math.ceil(Math.max(raw, pricing.minimumMinor) / ROUND_TO) * ROUND_TO;
  const qty = Math.min(20, Math.max(1, Math.round(choice.qty) || 1));
  return { ok: true, unitMinor, totalMinor: unitMinor * qty, finish, areaSqIn, atMinimum };
}

/** How a custom line reads on an order, a receipt and in the workshop. */
export function customLabel(choice: Pick<CustomChoice, 'width' | 'height' | 'print'>) {
  return `${trim(choice.width)} x ${trim(choice.height)} in, ${choice.print ? 'we print your photo' : 'your own artwork'}`;
}

const trim = (n: number) => String(Math.round(n * 4) / 4);
