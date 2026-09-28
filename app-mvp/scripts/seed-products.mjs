/**
 * Moves the catalogue out of data/catalogue.ts and into the products table.
 *
 *   node --env-file=.env scripts/seed-products.mjs
 *
 * Run once. Safe to run again: it creates only the three catalogue tables, if
 * they are missing, and inserts a seed product only when no row has that slug
 * already. It never overwrites a piece, so a price Ope has changed in the back
 * office survives a second run. It does not run the rest of db/schema.sql.
 *
 * Needs Node 22.18+ or 24, which load the TypeScript catalogue directly.
 */

import { neon } from '@neondatabase/serverless';
import { SEED_PRODUCTS } from '../data/catalogue.ts';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set.'); process.exit(1); }
const sql = neon(url);

await sql.query(`create table if not exists products (
  id text primary key, brand_id text not null default 'tfs', category_id text not null,
  slug text not null unique, name text not null, price_minor bigint not null check (price_minor >= 0),
  size_label text not null default '', dims jsonb not null, finish text not null default '',
  image text not null default '', blurb text not null default '',
  made_to_order boolean not null default false,
  lead_time_days integer check (lead_time_days is null or lead_time_days between 0 and 365),
  featured boolean not null default false, previewable boolean not null default false,
  status text not null default 'live' check (status in ('live', 'draft', 'hidden')),
  sort integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now())`);
await sql.query('create index if not exists products_status_idx on products (status, sort)');
await sql.query(`create table if not exists product_prices (
  id bigserial primary key, product_id text not null references products(id) on delete cascade,
  price_minor bigint not null, changed_at timestamptz not null default now())`);
await sql.query('create index if not exists product_prices_product_idx on product_prices (product_id, changed_at)');
await sql.query(`create table if not exists product_images (
  id text primary key, mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  bytes bytea not null, width integer, height integer, created_at timestamptz not null default now())`);

let added = 0;
for (const [index, product] of SEED_PRODUCTS.entries()) {
  const inserted = await sql`
    insert into products (id, brand_id, category_id, slug, name, price_minor, size_label, dims, finish, image, blurb,
                          made_to_order, featured, previewable, status, sort)
    values (${product.id}, ${product.brandId}, ${product.categoryId}, ${product.slug}, ${product.name},
            ${product.priceMinor}, ${product.sizeLabel}, ${JSON.stringify(product.dims)}::jsonb, ${product.finish},
            ${product.image}, ${product.blurb}, ${product.madeToOrder}, ${product.featured},
            ${Boolean(product.previewable)}, 'live', ${(index + 1) * 10})
    on conflict (slug) do nothing
    returning id`;
  if (inserted.length) {
    await sql`insert into product_prices (product_id, price_minor) values (${product.id}, ${product.priceMinor})`;
    added += 1;
  }
}

const [{ n }] = await sql`select count(*)::int as n from products`;
console.log(`catalogue tables ready; ${added} piece(s) added, ${n} in the table`);
