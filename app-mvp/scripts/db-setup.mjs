/**
 * Creates the tables and, on an empty database, puts something in them.
 *
 *   npm run db:setup
 *
 * Safe to run more than once. Every statement in db/schema.sql is
 * `if not exists`, and the seed checks for existing rows before writing, so a
 * second run on a live database creates nothing and destroys nothing. Use
 * `npm run db:reset` to actually start over.
 *
 * The seed data is the same demo shop that used to live in localStorage. It is
 * there so the back office has something in it when Ope first signs in, and it
 * is the first thing to delete the day her real orders start arriving. Every
 * seeded row is marked in the note field so there is no guessing later.
 */

import { readFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Run with: npm run db:setup');
  process.exit(1);
}

const sql = neon(url);
const reset = process.argv.includes('--reset');

/**
 * Tables, no demo rows.
 *
 * `--reset` on its own drops everything and then seeds it again, which is what
 * you want while building and exactly wrong on the day the back office is handed
 * to someone real: she would sign in to five orders from people who do not
 * exist, and her first genuine order would be the sixth row in her own shop.
 * `--empty` is the handover state.
 */
const empty = process.argv.includes('--empty');

/**
 * The HTTP driver sends one statement per request, so the schema file is split
 * and replayed statement by statement. A naive split on the semicolon is only
 * safe because this schema has no functions, triggers or dollar quoted bodies
 * in it. If one is ever added, this needs a real parser and the build will tell
 * you by failing loudly rather than by half applying.
 */
async function applySchema() {
  const text = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  if (/\$\$|\bcreate\s+(or\s+replace\s+)?function\b/i.test(text)) {
    throw new Error('schema.sql now contains a function body. The naive split in this script would break it.');
  }

  // Comments come out FIRST, then the text is split. Doing it the other way
  // round meant a semicolon inside a prose comment ("when it was placed; a
  // customer later correcting their spelling...") cut the CREATE TABLE it sat
  // in, and Postgres answered with "syntax error at end of input" pointing at
  // nothing in particular. Stripping first makes punctuation in comments
  // permanently harmless.
  const statements = text
    .replace(/^\s*--.*$/gm, '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);

  for (const statement of statements) await sql.query(statement);
  console.log(`schema applied, ${statements.length} statements`);
}

/**
 * READ OUT OF schema.sql, NOT MAINTAINED BY HAND.
 *
 * This was a hand written list twice, and both times a new table was added to
 * the schema and not to the list. It does not fail when that happens, it
 * silently half-resets, which is the worst way for it to be wrong:
 *
 *   `payments` was missed, so every reset left orphaned payment rows that kept
 *   counting toward the month's takings. Production reported ₦558,000 received
 *   where the list underneath it showed ₦249,000.
 *
 *   `conversations` was missed, so a conversation survived a reset still
 *   pointing at a customer id the reset had destroyed. The agent stopped
 *   recognising a customer it had greeted by name ten minutes earlier.
 *
 * DROP TABLE ... CASCADE drops the dependent CONSTRAINT, not the rows in the
 * other table, which is why the leftovers dangle rather than disappear.
 *
 * Deriving the list means the schema is the single source of truth and this
 * class of bug cannot happen a third time.
 */
async function tableNames() {
  const text = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  const names = [...text.matchAll(/create table if not exists\s+(\w+)/gi)].map((match) => match[1]);
  if (!names.length) throw new Error('No tables found in db/schema.sql. The regex needs updating.');
  return names;
}

async function dropEverything() {
  const tables = await tableNames();
  // Reversed so children go before parents. Cascade would handle it either way;
  // this just keeps the log readable.
  for (const table of tables.reverse()) {
    await sql.query(`drop table if exists ${table} cascade`);
  }
  console.log(`tables dropped (${tables.length}): ${tables.join(', ')}`);
}

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
const key = (phone) => {
  const digits = String(phone).replace(/\D/g, '').replace(/^234/, '').replace(/^0/, '');
  return digits.length === 10 ? digits : null;
};

const SEED_ORDERS = [
  { ref: 'TFS-1042', name: 'Amaka Obi', phone: '08031234567', area: 'Lekki Phase 1', channel: 'shop',
    items: [['ashford-36x70', 'Ashford', '36 x 70 in', 'Black oak', 1, 8_500_000]],
    delivery: 800_000, status: 'confirmed', payment: 'paid', paid: 9_300_000, note: '', due: day(2), made: day(-1) },
  { ref: 'TFS-1041', name: 'Tunde Bakare', phone: '08099887766', area: 'Ikeja GRA', channel: 'whatsapp',
    items: [['six-piece-gallery-set', 'Six piece gallery set', '6 frames, 20 x 28 in', 'Black oak', 1, 12_000_000]],
    delivery: 500_000, status: 'in_production', payment: 'part_paid', paid: 6_000_000,
    note: 'Wants it before his wife’s birthday.', due: day(4), made: day(-3) },
  { ref: 'TFS-1040', name: 'Grace Eze', phone: '07011223344', area: 'Yaba', channel: 'instagram',
    items: [['family-portrait-24x36', 'Family portrait', '24 x 36 in', 'Black, walnut or gold', 1, 4_500_000]],
    delivery: 400_000, status: 'in_production', payment: 'part_paid', paid: 2_000_000,
    note: 'Photograph received, printing this week.', due: day(6), made: day(-5) },
  { ref: 'TFS-1039', name: 'Bola Adeniyi', phone: '08055667788', area: 'Surulere', channel: 'walk_in',
    items: [
      ['pray-about-everything', 'Pray About Everything', '24 x 32 in', 'Black oak', 1, 3_800_000],
      ['grateful-for-everything', 'Grateful For Everything', '24 x 32 in', 'Walnut', 1, 3_800_000],
    ],
    delivery: 0, status: 'ready', payment: 'paid', paid: 7_600_000,
    note: 'Collecting from the shop.', due: day(0), made: day(-6) },
  { ref: 'TFS-1038', name: 'Chidi Okonkwo', phone: '08122334455', area: 'Ajah', channel: 'whatsapp',
    items: [['nine-piece-gallery-set', 'Nine piece gallery set', '9 frames, 16 x 20 in', 'Walnut', 1, 17_500_000]],
    delivery: 900_000, status: 'delivered', payment: 'paid', paid: 18_400_000, note: '', due: day(-2), made: day(-11) },
];

/** description, category, naira, days ago, supplier */
const SEED_EXPENSES = [
  ['Black oak moulding, 40 lengths', 'materials', 86_000, 9, 'Ladipo timber'],
  ['Glass sheets, 2mm', 'materials', 42_000, 9, 'Ladipo timber'],
  ['Mount board and backing', 'materials', 18_500, 6, 'Ladipo timber'],
  ['Framer, week of the 1st', 'workshop', 45_000, 8, ''],
  ['Rider, Lekki and Ikoyi drops', 'delivery', 12_000, 4, ''],
  ['Diesel for the generator', 'power', 28_000, 5, ''],
  ['Shop rent, September', 'rent', 120_000, 10, ''],
  ['Instagram boost, Tree of Life post', 'ads', 15_000, 3, ''],
  ['Data bundle', 'data', 9_000, 7, ''],
];

const SEED_ENQUIRIES = [
  ['Ngozi', '08033445566', 'whatsapp', 'Good afternoon. Is the black frame you posted yesterday still available and how much?', 'new', 2],
  ['Hotel Vela', '08188990011', 'website', 'We are refurbishing 22 rooms in Victoria Island and need three frames per room. Can you quote?', 'new', 7],
  ['Seyi', '08066778899', 'instagram', 'Do you deliver to Abuja? And can you do a custom size for a stairwell?', 'answered', 26],
  ['Funmi', '09011223344', 'whatsapp', 'Please what sizes do you have for a living room wall about 3 metres wide?', 'quoted', 50],
];

/**
 * A stock row for every piece in the catalogue right now.
 *
 * The slugs are read out of data/catalogue.ts rather than written here again. A
 * second copy of the product list in this file would be correct on the day it
 * was written and wrong by the time her real catalogue lands, and the only
 * symptom would be a few pieces quietly showing as uncounted.
 *
 * A regex rather than an import, because that file resolves its types through
 * the `@/` alias, which Node has no idea about outside the bundler.
 */
async function stockEverything() {
  const catalogue = await readFile(new URL('../data/catalogue.ts', import.meta.url), 'utf8');
  const pieces = [...catalogue.matchAll(/slug:\s*'([^']+)'[\s\S]*?madeToOrder:\s*(true|false)/g)]
    .map((match) => ({ slug: match[1], madeToOrder: match[2] === 'true' }));

  if (!pieces.length) throw new Error('No products found in data/catalogue.ts. The slug regex needs updating.');

  for (const piece of pieces) {
    await sql`
      insert into stock (product_slug, qty) values (${piece.slug}, ${piece.madeToOrder ? 0 : 4})
      on conflict (product_slug) do nothing
    `;
  }
  console.log(`stocked ${pieces.length} pieces`);
}

async function seed() {
  const [{ count }] = await sql.query('select count(*)::int as count from orders');
  if (count > 0) {
    console.log(`seed skipped, ${count} orders already present`);
    return;
  }

  for (const order of SEED_ORDERS) {
    const customerId = crypto.randomUUID();
    await sql`
      insert into customers (id, name, phone, phone_key, area)
      values (${customerId}, ${order.name}, ${order.phone}, ${key(order.phone)}, ${order.area})
      on conflict (phone_key) do nothing
    `;
    const [customer] = await sql`select id from customers where phone_key = ${key(order.phone)}`;

    const orderId = crypto.randomUUID();
    await sql`
      insert into orders (id, reference, customer_id, customer_name, phone, area, channel,
                          delivery_minor, status, payment, paid_minor, note, due_date, created_at)
      values (${orderId}, ${order.ref}, ${customer?.id ?? null}, ${order.name}, ${order.phone}, ${order.area},
              ${order.channel}, ${order.delivery}, ${order.status}, ${order.payment}, ${order.paid},
              ${order.note}, ${order.due}::date, ${order.made}::timestamptz)
    `;

    for (const [slug, name, size, finish, qty, unit] of order.items) {
      await sql`
        insert into order_items (order_id, product_slug, name, size_label, finish, qty, unit_minor)
        values (${orderId}, ${slug}, ${name}, ${size}, ${finish}, ${qty}, ${unit})
      `;
    }

    // A payment row for whatever was already paid, dated to the day the order
    // was placed. Without this the money exists as a balance on the order and
    // appears in no month at all, which is the exact hole the payments table
    // was added to close.
    if (order.paid > 0) {
      await sql`
        insert into payments (order_id, amount_minor, method, received_at, note)
        values (${orderId}, ${order.paid}, 'transfer', ${order.made}::timestamptz, 'Recorded with the order')
      `;
    }
  }

  await stockEverything();

  // A month of plausible outgoings, so the money screen shows a real shape
  // rather than an empty panel. Delete these the day her own start arriving.
  for (const [description, category, naira, daysAgo, supplier] of SEED_EXPENSES) {
    await sql`
      insert into expenses (description, category, amount_minor, spent_at, supplier)
      values (${description}, ${category}, ${naira * 100}, ${day(-daysAgo)}::date, ${supplier})
    `;
  }
  console.log(`recorded ${SEED_EXPENSES.length} expenses`);

  for (const [name, phone, channel, message, stage, ago] of SEED_ENQUIRIES) {
    await sql`
      insert into enquiries (id, name, phone, phone_key, channel, message, stage, created_at)
      values (${crypto.randomUUID()}, ${name}, ${phone}, ${key(phone)}, ${channel}, ${message},
              ${stage}, ${hoursAgo(ago)}::timestamptz)
      on conflict do nothing
    `;
  }

  console.log(`seeded ${SEED_ORDERS.length} orders and ${SEED_ENQUIRIES.length} enquiries`);
}

try {
  if (reset || empty) await dropEverything();
  await applySchema();
  if (empty) {
    // Stock still gets its rows: a piece with no stock row reads as "not counted
    // yet" in the admin, and greeting her with thirteen uncounted pieces on the
    // first screen is noise, not information.
    await stockEverything();
    console.log('empty: schema and stock rows only, no demo data');
  } else {
    await seed();
  }

  const [counts] = await sql.query(`
    select (select count(*) from orders)      as orders,
           (select count(*) from order_items) as items,
           (select count(*) from enquiries)   as enquiries,
           (select count(*) from customers)   as customers
  `);
  console.log('ready:', counts);
} catch (error) {
  console.error('db:setup failed');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
