/**
 * The Neon connection.
 *
 * WHY THE HTTP DRIVER. Cloudflare Workers cannot open a raw TCP socket to
 * Postgres, and there is no connection pool to hold open between requests
 * because there is no long lived process. `neon()` speaks to Neon's HTTP
 * endpoint instead: one request, one round trip, no pool to exhaust. That is
 * also why there is no `Pool` or `Client` anywhere in this codebase.
 *
 * The cost of that choice is that each `sql` call is its own round trip, so a
 * screen that needs four tables should ask for them in parallel rather than one
 * after another. lib/repo.ts does.
 *
 * SERVER ONLY. Nothing in here may be imported from a client component. The
 * connection string is a credential with write access to every order in the
 * shop, and a single import from a 'use client' file would bundle it into
 * JavaScript the browser downloads.
 */

import { neon } from '@neondatabase/serverless';

export function dbConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

let cached: ReturnType<typeof neon> | null = null;

/**
 * Built on first use rather than at module load.
 *
 * At module load `process.env` is not populated yet in the Workers runtime, so
 * a top level `neon(process.env.DATABASE_URL!)` reads undefined and every query
 * in the process fails with a connection string error that points nowhere near
 * the real problem. Asking for it lazily means the first query is the first
 * time the variable is read, by which point the runtime has provided it.
 */
export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Copy .env.example to .env and paste the Neon connection string.',
    );
  }
  if (!cached) cached = neon(url);
  return cached;
}

/**
 * Turns a database failure into something a person can act on.
 *
 * Neon's own errors name the driver and the socket, which tells Ope nothing and
 * tells us nothing we did not already know. What matters on the other end of a
 * failed request is whether the shop is misconfigured or merely unreachable.
 */
export function dbError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (!process.env.DATABASE_URL) {
    return { status: 503 as const, message: 'The database is not configured yet.' };
  }
  if (/relation .* does not exist/i.test(message)) {
    return { status: 503 as const, message: 'The database has no tables yet. Run npm run db:setup.' };
  }
  return { status: 502 as const, message: 'The database could not be reached. Try again in a moment.' };
}
