/**
 * The Neon connection.
 *
 * The Neon HTTP driver avoids holding a connection pool across serverless
 * requests. Each query is one HTTP round trip.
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
 * Lazy initialization allows builds and routes that do not use the database
 * to run without a configured connection string.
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
/** Tables added after first setup, and the script that adds each. */
const MIGRATIONS: Record<string, string> = {
  gallery_images: 'migrate-gallery.mjs',
  customer_addresses: 'migrate-customer-addresses.mjs',
  guest_order_claims: 'migrate-customer-addresses.mjs',
  reviews: 'migrate-reviews.mjs',
  review_invites: 'migrate-reviews.mjs',
};

export function dbError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (!process.env.DATABASE_URL) {
    return { status: 503 as const, message: 'The database is not configured yet.' };
  }
  // One missing table means a feature's migration has not been run on this
  // database, not that the database is empty. Name the table and its script;
  // sending someone to the full first-time setup would be the wrong fix.
  const missing = /relation "?([\w.]+)"? does not exist/i.exec(message)?.[1];
  if (missing) {
    const script = MIGRATIONS[missing.replace(/^public\./, '')];
    return {
      status: 503 as const,
      message: `This page needs a database table that has not been added yet (${missing}). `
        + (script ? `Your developer needs to run scripts/${script} on this database.` : 'Your developer needs to run the database update for this feature.'),
    };
  }
  return { status: 502 as const, message: 'The database could not be reached. Try again in a moment.' };
}
