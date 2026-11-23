// Adds the customer review tables to an existing database. Safe to run again.
//   node --env-file=.env scripts/migrate-reviews.mjs
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
const sql = neon(process.env.DATABASE_URL);
const statements = readFileSync(new URL('../db/reviews.sql', import.meta.url), 'utf8')
  .replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);
await sql.transaction(statements.map((s) => sql.query(s)));
console.log('Review tables added; no records seeded or removed.');
