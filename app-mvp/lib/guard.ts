/**
 * Two limits doing two different jobs.
 *
 * The per address limit stops one person, or one script, from sitting on the
 * endpoint. The spend ceiling is the commercially important one: /api/concierge
 * is public and unauthenticated by design, because customers have to be able to
 * use it, and every call spends real money. Without a ceiling the worst case is
 * open ended, and the recurring fee quoted to the client assumes it is not.
 *
 * BOTH LIVE IN MEMORY, WHICH ON WORKERS MEANS PER ISOLATE. Cloudflare runs many
 * isolates and recycles them freely, so a determined attacker spread across
 * enough connections gets more than the numbers below suggest. Treat these as a
 * blast radius limiter, not an exact quota. Making them exact needs Durable
 * Objects or KV, which is the right move on the day this is hosted and a
 * pointless dependency before then.
 */

export type Verdict =
  | { ok: true }
  | { ok: false; status: number; message: string; retryAfter?: number };

type Window = { hits: number[]; };

const buckets = new Map<string, Map<string, Window>>();

/**
 * Cloudflare sets CF-Connecting-IP itself and it cannot be spoofed by the
 * client. X-Forwarded-For can be, so it is only a development convenience.
 * With neither, everyone shares one bucket, which fails towards limiting too
 * much rather than too little.
 */
export function clientAddress(request: Request) {
  return request.headers.get('cf-connecting-ip')
    || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown';
}

function windowFor(bucket: string, address: string) {
  let addresses = buckets.get(bucket);
  if (!addresses) {
    addresses = new Map();
    buckets.set(bucket, addresses);
  }
  let window = addresses.get(address);
  if (!window) {
    window = { hits: [] };
    addresses.set(address, window);
  }
  return { addresses, window };
}

/**
 * Prunes on write rather than on a timer, because a Worker isolate has no
 * timers worth relying on and the map only grows while requests are arriving.
 */
function rateLimit(bucket: string, address: string, limit: number, windowMs: number): Verdict {
  const now = Date.now();
  const { addresses, window } = windowFor(bucket, address);

  window.hits = window.hits.filter((at) => now - at < windowMs);

  if (addresses.size > 5_000) {
    for (const [key, value] of addresses) {
      if (value.hits.every((at) => now - at >= windowMs)) addresses.delete(key);
    }
  }

  if (window.hits.length >= limit) {
    const oldest = window.hits[0];
    return {
      ok: false,
      status: 429,
      message: 'That is a lot of questions at once. Give it a moment and try again.',
      retryAfter: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
    };
  }

  window.hits.push(now);
  return { ok: true };
}

/**
 * The spend ceiling.
 *
 * Counted in microdollars because that is what OpenRouter reports back on each
 * response, so the figure is what was actually billed rather than an estimate
 * from a token count.
 */
let spendDay = '';
let spendMicros = 0;

function today() {
  return new Date().toISOString().slice(0, 10);
}

function dailyBudgetMicros() {
  const configured = Number(process.env.AI_DAILY_BUDGET_USD);
  const usd = Number.isFinite(configured) && configured > 0 ? configured : 2;
  return Math.round(usd * 1_000_000);
}

/** Call after every completion, with the cost OpenRouter reported. */
export function recordSpend(micros: number | undefined) {
  if (!micros || micros <= 0) return;
  const day = today();
  if (day !== spendDay) {
    spendDay = day;
    spendMicros = 0;
  }
  spendMicros += micros;
}

export function spentToday() {
  return spendDay === today() ? spendMicros : 0;
}

/**
 * One call to make before spending anything.
 *
 * `bucket` separates the counters so the customer agent and the staff tools do
 * not compete for the same allowance.
 *
 * `spends` says whether this route actually costs money. Signing in does not,
 * and it must keep working on a day the AI budget is exhausted: being locked
 * out of your own orders because the chat widget had a busy morning would be an
 * absurd way to fail.
 */
export function guard(
  request: Request,
  options: { bucket: string; limit: number; windowMs: number; spends?: boolean },
): Verdict {
  if (options.spends !== false && spentToday() >= dailyBudgetMicros()) {
    return {
      ok: false,
      status: 503,
      message: 'The assistant has reached its spending limit for today. Message the shop on WhatsApp and a person will help you.',
    };
  }
  return rateLimit(options.bucket, clientAddress(request), options.limit, options.windowMs);
}

export function tooMany(verdict: Extract<Verdict, { ok: false }>, body: Record<string, unknown> = {}) {
  return Response.json(
    { ...body, error: verdict.message },
    {
      status: verdict.status,
      headers: verdict.retryAfter ? { 'Retry-After': String(verdict.retryAfter) } : undefined,
    },
  );
}
