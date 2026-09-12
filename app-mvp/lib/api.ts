/**
 * The shape every JSON route shares.
 *
 * WHY THIS EXISTS. Each route was repeating the same four things: parse the
 * body and survive bad JSON, return a consistently shaped error, turn a
 * database failure into something a person can act on, and check who is asking.
 * Repeated by hand they drift, and the first sign of drift is one endpoint
 * returning `{error}` and another returning `{message}` while the client
 * handles only one of them.
 *
 * Adding a route is now: write the handler, wrap it if it needs a customer.
 */

import { dbError } from '@/lib/db';
import { currentCustomer, type Customer } from '@/lib/customer-auth';

export const json = (data: unknown, init?: ResponseInit) =>
  Response.json(data, { ...init, headers: { 'cache-control': 'no-store', ...(init?.headers ?? {}) } });

export const fail = (error: string, status = 400) => json({ error }, { status });

/** Reads a JSON body without letting malformed input become a 500. */
export async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json();
    return (parsed ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/**
 * Anything unexpected becomes a sensible status and a sentence, and the detail
 * goes to the logs rather than to the customer. A stack trace in a response is
 * both useless to them and a gift to anyone probing.
 */
export function caught(where: string, error: unknown) {
  console.error(`[${where}]`, error instanceof Error ? error.message : error);
  const { status, message } = dbError(error);
  return json({ error: message }, { status });
}

/**
 * Wraps a handler that needs a signed in customer.
 *
 * The handler receives the customer, so it can never forget to check, and there
 * is exactly one place that decides what "signed in" means. Swapping sessions
 * for something else later is a change to customer-auth.ts and nothing above it.
 */
export function withCustomer(
  where: string,
  handler: (request: Request, customer: Customer) => Promise<Response>,
) {
  return async (request: Request) => {
    try {
      const customer = await currentCustomer(request);
      if (!customer) return fail('Sign in to continue.', 401);
      return await handler(request, customer);
    } catch (error) {
      return caught(where, error);
    }
  };
}

/** Same, for routes that work signed in or out and simply behave differently. */
export function withMaybeCustomer(
  where: string,
  handler: (request: Request, customer: Customer | null) => Promise<Response>,
) {
  return async (request: Request) => {
    try {
      return await handler(request, await currentCustomer(request));
    } catch (error) {
      return caught(where, error);
    }
  };
}
