/**
 * OpenRouter client.
 *
 * The model chain, reasoning budget and provider block are lifted from the
 * AI 360 Lab, where each setting was arrived at by watching the live API
 * misbehave. The comments explain why, because these look like knobs you could
 * safely turn and they are not.
 */

import { recordSpend } from '@/lib/guard';
import { logCall, type Feature } from '@/lib/ai-log';

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

// Cheap and fast leads; this is a shop assistant, not a reasoning workload.
const PRIMARY = 'openai/gpt-5.6-luna';
const FALLBACK = 'google/gemini-3.5-flash-lite';
const MULTIMODAL = 'google/gemini-3.6-flash';

export const MODEL_CHAIN = [PRIMARY, FALLBACK, MULTIMODAL];
export const PRIMARY_MODEL = PRIMARY;

/**
 * Some models reason by default and cannot be told not to. Uncapped, the
 * reasoning eats `max_tokens` and the reply finishes before any answer is
 * written, so you get an empty string back. `exclude` matters just as much:
 * without it some models ignore the cap and narrate their plan as ordinary
 * content, and the customer receives the working instead of the answer.
 */
const REASONING = { max_tokens: 256, exclude: true } as const;

/**
 * Deliberately no `sort: 'price'`. It silently overrides the order of `models`,
 * so OpenRouter serves whichever model in the chain is cheapest rather than the
 * one asked for. The chain is already ordered primary first and the primary is
 * the cheap option, so leaving it out costs nothing and keeps routing honest.
 * `max_price` stays as the hard ceiling.
 *
 * None of this can be combined with server-side tools: with tools attached,
 * `require_parameters` matches no provider at all. We attach no tools, so the
 * full block is safe here.
 */
const PROVIDER = {
  allow_fallbacks: true,
  require_parameters: true,
  max_price: { prompt: 4, completion: 18 },
} as const;

/**
 * All three models in the chain accept images, checked against the live model
 * list rather than assumed, so a photograph goes down the same cheap-first
 * chain as everything else instead of needing a second client.
 */
export type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export type Content = string | Part[];
export type Message = { role: 'system' | 'user' | 'assistant'; content: Content };

/** Flattens a message to plain text, for the checks below that only read words. */
function textOf(content: Content) {
  return typeof content === 'string'
    ? content
    : content.map((part) => (part.type === 'text' ? part.text : '')).join(' ');
}

export type Completion = {
  content: string;
  /** The model OpenRouter actually served, which may not be the primary. */
  model: string;
  costMicros?: number;
};

export function configured() {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

/**
 * Deliberately no `temperature`.
 *
 * The primary model does not accept one, and `require_parameters: true` means
 * "only route to a provider that supports every parameter I sent", so including
 * it silently excludes the primary and the call is served by the fallback
 * instead. Asking for the primary on its own with a temperature returns a hard
 * 404: no endpoint can handle the request. Verified against the live API.
 */
/**
 * Every call is timed and written to ai_calls, success or failure, by the
 * wrapper below. `feature` says what asked, so the back office can say where
 * the money went.
 */
export async function complete(options: {
  messages: Message[];
  maxTokens?: number;
  json?: boolean;
  timeoutMs?: number;
  feature?: Feature;
}): Promise<Completion> {
  const started = Date.now();
  const feature = options.feature ?? 'other';
  try {
    const result = await request(options);
    await logCall({ feature, model: result.model, ok: true, costMicros: result.costMicros, latencyMs: Date.now() - started });
    return result;
  } catch (error) {
    const failure = error as Error & { model?: string; costMicros?: number };
    await logCall({
      feature,
      model: failure.model ?? '',
      ok: false,
      costMicros: failure.costMicros,
      latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

async function request(options: {
  messages: Message[];
  maxTokens?: number;
  json?: boolean;
  timeoutMs?: number;
}): Promise<Completion> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set.');

  const { messages, maxTokens = 700, json = false, timeoutMs = 30_000 } = options;

  // OpenAI models reject json mode outright unless the lowercase word "json"
  // appears somewhere in the messages, and OpenRouter answers that rejection by
  // quietly falling through to the next model in the chain. That fallback costs
  // about 27 times more per call and nothing in the response says it happened,
  // so this has to fail loudly rather than get billed.
  if (json && !messages.some((message) => textOf(message.content).includes('json'))) {
    throw new Error('json mode needs the lowercase word "json" in a message, or the primary model is skipped.');
  }

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.OPENROUTER_SITE_URL || 'https://theframeshop.com.ng',
      'X-Title': process.env.OPENROUTER_SITE_NAME || 'The Frame Shop',
    },
    body: JSON.stringify({
      model: PRIMARY,
      models: MODEL_CHAIN,
      provider: PROVIDER,
      reasoning: REASONING,
      max_tokens: maxTokens,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
      messages,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`OpenRouter ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`);
  }

  const data = await response.json() as {
    choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
    model?: string;
    usage?: { cost?: number };
  };

  const costMicros = typeof data.usage?.cost === 'number' ? Math.round(data.usage.cost * 1_000_000) : undefined;

  // Metered here rather than at each call site, because a route that forgets to
  // report its spend is a route the daily ceiling cannot see. Billed whether or
  // not the content came back usable, since a failed call still costs money.
  recordSpend(costMicros);

  const content = data.choices?.[0]?.message?.content ?? '';
  if (!content.trim()) {
    // Almost always the reasoning budget: the model thought until it ran out.
    // The model and the cost ride along on the error, because an empty reply
    // is still billed and the log should say what it cost and who served it.
    throw Object.assign(
      new Error(`Empty reply (finish_reason: ${data.choices?.[0]?.finish_reason ?? 'unknown'})`),
      { model: data.model || PRIMARY, costMicros },
    );
  }

  return { content, model: data.model || PRIMARY, costMicros };
}

/** Models sometimes wrap JSON in a fence even when asked not to. */
export function parseJson<T>(raw: string): T {
  return JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '').trim()) as T;
}
