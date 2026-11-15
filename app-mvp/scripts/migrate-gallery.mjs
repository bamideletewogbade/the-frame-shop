// Adds the image collection table to an existing database. Safe to run again.
//   node --env-file=.env scripts/migrate-gallery.mjs
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
const sql = neon(process.env.DATABASE_URL);
const statements = readFileSync(new URL('../db/gallery.sql', import.meta.url), 'utf8')
  .replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);
await sql.transaction(statements.map((s) => sql.query(s)));
console.log('Image collection table ready; no records seeded or removed.');
