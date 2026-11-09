import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) throw new Error('Load the intended environment before running this migration.');
const sql = neon(process.env.DATABASE_URL);
const section = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')
  .split('-- Private room photographs and revision history.')[1];
if (!section) throw new Error('Wall-design migration marker missing.');
const statements = section.replace(/^\s*--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);
await sql.transaction(statements.map((statement) => sql.query(statement)));
console.log(`Applied ${statements.length} wall-design migration statements. No seed or reset.`);
