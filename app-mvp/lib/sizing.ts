/**
 * What size fits a wall.
 *
 * THIS IS THE SHOP'S ONE REAL DIFFERENTIATOR, and until now the agent could not
 * do it. Asked "my sitting room wall is about three metres wide, what should I
 * get", it searched the catalogue for the word "wall" and guessed. The website
 * answers this properly through /api/fit and the wall preview; WhatsApp had
 * nothing.
 *
 * THE RULE. Framed work should span roughly two thirds of the wall or the
 * furniture it hangs over. It is the standard hanging guideline and it is what
 * makes a room look finished rather than apologetic: the commonest mistake by
 * far is hanging something far too small, which is exactly the mistake this
 * shop exists to stop people making.
 *
 * The FOOTPRINT is what matters, not the size of one frame. A six piece set of
 * 20 x 28 pieces is not twenty inches wide, it is three columns plus the gaps
 * between them. lib/stage.ts already computes that for the compositor, so the
 * same function answers it here and the number the agent quotes is the number
 * the preview draws.
 */

import { money } from '@/data/catalogue';
import { liveProducts } from '@/lib/products';
import { blockSize } from '@/lib/stage';

const CM_PER_INCH = 2.54;

/** Art should cover this much of the wall. Two thirds, give or take. */
const TARGET_LOW = 0.55;
const TARGET_HIGH = 0.75;

export type WallFit = {
  wallInches: number;
  idealLowInches: number;
  idealHighInches: number;
  matches: Array<{
    slug: string;
    name: string;
    sizeLabel: string;
    finish: string;
    price: string;
    /** The whole arrangement, gaps included. */
    footprintInches: number;
    coverage: number;
  }>;
};

/**
 * Reads a wall width out of whatever somebody typed.
 *
 * People say "3 metres", "about 3m", "120cm", "4 feet" and "roughly 8 foot"
 * and mean a measurement. Returning null rather than guessing matters: a wrong
 * wall width produces a confidently wrong recommendation, which is worse than
 * asking again.
 */
export function parseWallWidth(text: string): number | null {
  const cleaned = text.toLowerCase().replace(/,/g, '');

  const metres = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:m\b|metres?|meters?)/);
  if (metres) return (Number(metres[1]) * 100) / CM_PER_INCH;

  const cm = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:cm\b|centimet)/);
  if (cm) return Number(cm[1]) / CM_PER_INCH;

  const feet = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:ft\b|foot|feet|')/);
  if (feet) return Number(feet[1]) * 12;

  const inches = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:in\b|inch|inches|")/);
  if (inches) return Number(inches[1]);

  return null;
}

/**
 * Pieces that suit a wall of this width, best fit first.
 *
 * Everything in the catalogue is scored on how close its footprint is to the
 * middle of the ideal band, so a set that is slightly too wide loses to one
 * that lands well rather than being excluded outright. People buy what looks
 * right, not what passes a threshold.
 */
export async function fitWall(wallInches: number): Promise<WallFit> {
  const idealLow = wallInches * TARGET_LOW;
  const idealHigh = wallInches * TARGET_HIGH;
  const middle = (idealLow + idealHigh) / 2;

  const scored = (await liveProducts()).flatMap((product) => {
    const block = blockSize(product.dims);
    if (!block) return [];

    const footprint = block.blockWidth;

    // Anything wider than the wall itself is not a recommendation, it is a
    // problem, so it is dropped rather than ranked badly.
    if (footprint > wallInches * 0.95) return [];

    return [{
      slug: product.slug,
      name: product.name,
      sizeLabel: product.sizeLabel,
      finish: product.finish,
      price: money(product.priceMinor),
      footprintInches: Math.round(footprint),
      coverage: footprint / wallInches,
      distance: Math.abs(footprint - middle),
    }];
  });

  scored.sort((a, b) => a.distance - b.distance);

  return {
    wallInches: Math.round(wallInches),
    idealLowInches: Math.round(idealLow),
    idealHighInches: Math.round(idealHigh),
    matches: scored.slice(0, 4).map(({ distance, ...rest }) => {
      void distance;
      return rest;
    }),
  };
}

/** Inches read as a foreign unit to most people here. Metres and feet do not. */
export function describeWidth(inches: number) {
  const metres = (inches * CM_PER_INCH) / 100;
  const feet = inches / 12;
  return `${Math.round(inches)} inches, about ${metres.toFixed(1)} metres or ${feet.toFixed(1)} feet`;
}
