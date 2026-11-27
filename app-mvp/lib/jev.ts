/**
 * Jev, through OpenRouter's Decisions API.
 *
 * SERVER ONLY.
 *
 * Jev answers typed questions (yes/no, one-of) with calibrated probabilities
 * and writes no prose. That makes it right for the places this shop has to
 * DECIDE something from what a customer wrote, cheaply, and wrong as rarely
 * as possible. It is the wrong tool for anything that has to write, which is
 * why the follow-up messages are templates and not generated.
 *
 * Ported from Kanea's client (Kanea/lib/decisions/jev.ts), where the two
 * expensive facts were found:
 *
 *   https://openrouter.ai/api/alpha/decisions   correct
 *   https://openrouter.ai/api/v1/decisions      404, and reads like a model error
 *
 * and it needs prepaid credit (402 on a trial balance).
 *
 * Every call is logged to ai_calls as feature 'followup', like every other
 * model call in this app.
 */

import { logCall, type Feature } from '@/lib/ai-log';

const DECISIONS_URL = 'https://openrouter.ai/api/alpha/decisions';
const TIMEOUT_MS = 8_000;

/** Pinned so a model update never silently changes what a gate decides. */
export const JEV_MODEL = 'typesafe/jev-1.13';

export type Question = { type: 'noul'; instructions: string; criteria: { true: string; false: string } };

export type JevAnswer = { type: 'noul'; noul?: number; confidence?: number };

export class JevError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'JevError';
    this.status = status;
  }
}

export async function askJev(input: {
  state: Record<string, unknown>;
  questions: Record<string, Question>;
  feature: Feature;
}): Promise<Record<string, JevAnswer>> {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) throw new JevError(503, 'OPENROUTER_API_KEY is not set.');

  const model = process.env.JEV_MODEL?.trim() || JEV_MODEL;
  const started = Date.now();
  let cost = 0;

  try {
    const response = await fetch(DECISIONS_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        'HTTP-Referer': process.env.OPENROUTER_SITE_URL || 'https://theframeshop.com.ng',
        'X-Title': process.env.OPENROUTER_SITE_NAME || 'The Frame Shop',
      },
      body: JSON.stringify({ model, state: input.state, questions: input.questions }),
    });
    if (response.status === 402) throw new JevError(402, 'No prepaid credit on the OpenRouter account.');
    if (!response.ok) throw new JevError(502, `Jev returned ${response.status}.`);

    const body = await response.json() as {
      error?: { message?: string };
      answers?: Record<string, JevAnswer>;
      usage?: { cost?: number };
      model?: string;
    };
    cost = typeof body.usage?.cost === 'number' ? Math.round(body.usage.cost * 1_000_000) : 0;
    if (body.error) throw new JevError(502, body.error.message ?? 'Jev returned an error.');
    if (!body.answers) throw new JevError(502, 'Jev returned no answers.');

    await logCall({ feature: input.feature, model: body.model ?? model, ok: true, costMicros: cost, latencyMs: Date.now() - started });
    return body.answers;
  } catch (error) {
    const failure = error instanceof JevError
      ? error
      : error instanceof Error && error.name === 'TimeoutError'
        ? new JevError(504, 'Jev took too long.')
        : new JevError(502, 'Jev could not be reached.');
    await logCall({ feature: input.feature, model, ok: false, costMicros: cost, latencyMs: Date.now() - started, error: failure.message });
    throw failure;
  }
}

/**
 * A yes/no answer, read with the hedge band.
 *
 * 0.35 to 0.65 is "unsure", and unsure goes to a person rather than being
 * rounded to whichever side it leans. That band is the whole point of asking
 * a calibrated model instead of a chatty one.
 */
export type YesNo = { kind: 'sure'; value: boolean; p: number } | { kind: 'unsure'; p: number } | { kind: 'missing' };

export function readYesNo(answer: JevAnswer | undefined): YesNo {
  const p = answer?.noul;
  if (typeof p !== 'number' || !Number.isFinite(p)) return { kind: 'missing' };
  if (p >= 0.65) return { kind: 'sure', value: true, p };
  if (p <= 0.35) return { kind: 'sure', value: false, p };
  return { kind: 'unsure', p };
}
