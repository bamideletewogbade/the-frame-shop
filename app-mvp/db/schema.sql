-- The Frame Shop, operational database.
--
-- WHAT IS IN HERE AND WHAT IS NOT.
--
-- This holds the things that change while the shop is running: orders, the
-- people who placed them, enquiries, and stock counts. The CATALOGUE is not
-- here. Products still live in data/catalogue.ts as typed data, on purpose:
--
--   1. The storefront then renders with no database call at all, so a Neon
--      outage costs the shop its back office for a few minutes and never its
--      shop window.
--   2. Ope's real catalogue is arriving as photographs and a price list, which
--      we transcribe once. Building a product editor before we have seen her
--      catalogue is building for a guess.
--
-- When she wants to add pieces herself, products becomes a table in here and
-- data/catalogue.ts becomes the reader. Nothing above it changes, which is the
-- same trick this file plays with orders.
--
-- MONEY IS ALWAYS KOBO, always an integer, never a float. bigint because naira
-- amounts in kobo get large quickly and the cost of the wider column is nothing.
--
-- Run with: npm run db:setup

create table if not exists customers (
  id            text primary key,
  name          text not null,
  phone         text not null,
  -- The national significant number: 08031234567, 2348031234567 and
  -- +234 803 123 4567 are one person, and only this column knows that.
  phone_key     text not null unique,
  area          text not null default '',
  note          text not null default '',
  created_at    timestamptz not null default now()
);

-- CUSTOMER ACCOUNTS, bolted onto the customer record that already existed.
--
-- A customer row is created the first time somebody orders, keyed on their
-- phone number, and that stays true. An account is something that MAY be
-- attached to one: a person who has ordered over WhatsApp for a year has a
-- customer record and no account, and signing up with the same phone number
-- should find them rather than create a stranger.
--
-- phone_key therefore has to become nullable, because an account created with
-- an email has no phone yet. It stays unique where present.
alter table customers add column if not exists email          text;
alter table customers add column if not exists password_hash  text;
alter table customers add column if not exists google_sub     text;
alter table customers add column if not exists email_verified boolean not null default false;
alter table customers add column if not exists last_seen_at   timestamptz;
alter table customers alter column phone_key drop not null;

-- Case insensitive, because people capitalise their email inconsistently and
-- two accounts for one person is a support problem forever.
create unique index if not exists customers_email_idx on customers (lower(email)) where email is not null;
create unique index if not exists customers_google_idx on customers (google_sub) where google_sub is not null;

-- SESSIONS IN THE DATABASE, not signed into the cookie.
--
-- The admin's cookie carries its own expiry and a signature, which is fine for
-- one shared passcode. Customer sessions need things a self contained token
-- cannot do: sign out on another device, see where you are signed in, and
-- revoke everything the moment a password changes.
--
-- Only the HASH of the token is stored. A leaked database then yields no usable
-- sessions, which is the same reason the password column holds a hash.
create table if not exists customer_sessions (
  token_hash  text primary key,
  customer_id text not null references customers(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  user_agent  text not null default ''
);

create index if not exists customer_sessions_customer_idx on customer_sessions (customer_id);
create index if not exists customer_sessions_expiry_idx on customer_sessions (expires_at);

-- PASSWORD RESETS, issued by the shop by hand.
--
-- There is no email sender and WhatsApp is not connected yet, so a customer
-- who forgets their password messages the shop, Ope checks the chat is coming
-- from the number on the account, and the back office gives her a link to
-- paste back. Single use, thirty minutes, and like sessions only the hash of
-- the token is stored.
create table if not exists password_resets (
  token_hash  text primary key,
  customer_id text not null references customers(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz
);

create index if not exists password_resets_customer_idx on password_resets (customer_id);

-- THE CART, for signed in customers.
--
-- WHY IT LEFT THE BROWSER. localStorage holds a cart in one browser on one
-- device. Nothing else can see it: not the same person on their laptop, not the
-- shop, and not the WhatsApp agent, which is the dependency that forced the
-- issue. An assistant that cannot see what you have already chosen is not the
-- same shop you were just using, and you have to say everything twice.
--
-- Anonymous browsing still uses localStorage, because a cart should not require
-- an account to exist. The two are merged when somebody signs in.
--
-- No `carts` table above this one. A cart IS its lines; a parent row holding
-- only an id and a timestamp would be a join for nothing, and "when was this
-- cart last touched", which abandoned cart recovery will want, is max(updated_at).
create table if not exists cart_items (
  customer_id  text not null references customers(id) on delete cascade,
  product_slug text not null,
  qty          integer not null check (qty > 0 and qty <= 99),
  updated_at   timestamptz not null default now(),
  primary key (customer_id, product_slug)
);

create index if not exists cart_items_updated_idx on cart_items (updated_at);

create table if not exists orders (
  id             text primary key,
  reference      text not null unique,
  customer_id    text references customers(id) on delete set null,
  -- Denormalised on purpose. The name and number on an order are what was true
  -- when it was placed; a customer later correcting their spelling must not
  -- silently rewrite the delivery note for an order already out with a driver.
  customer_name  text not null,
  phone          text not null default '',
  area           text not null default '',
  channel        text not null default 'shop'
                 check (channel in ('shop', 'whatsapp', 'instagram', 'walk_in')),
  delivery_minor bigint not null default 0 check (delivery_minor >= 0),
  status         text not null default 'new'
                 check (status in ('new', 'confirmed', 'in_production', 'ready',
                                   'out_for_delivery', 'delivered', 'cancelled')),
  payment        text not null default 'unpaid'
                 check (payment in ('unpaid', 'part_paid', 'paid')),
  paid_minor     bigint not null default 0 check (paid_minor >= 0),
  note           text not null default '',
  due_date       date not null,
  created_at     timestamptz not null default now()
);

create index if not exists orders_status_idx on orders (status);
create index if not exists orders_due_idx on orders (due_date);

-- A real table rather than a json blob on the order, because "what actually
-- sells" is the first question the Money screen has to answer and you cannot
-- ask it of a blob without reading every order in the shop.
create table if not exists order_items (
  id           bigint generated always as identity primary key,
  order_id     text not null references orders(id) on delete cascade,
  product_slug text not null,
  -- The piece as it was sold. If a price changes next month, an order placed
  -- today must still add up to what the customer was charged.
  name         text not null,
  size_label   text not null default '',
  finish       text not null default '',
  qty          integer not null default 1 check (qty > 0),
  unit_minor   bigint not null check (unit_minor >= 0)
);

create index if not exists order_items_order_idx on order_items (order_id);
create index if not exists order_items_slug_idx on order_items (product_slug);

create table if not exists enquiries (
  id                    text primary key,
  name                  text not null default '',
  phone                 text not null default '',
  phone_key             text,
  -- Which front door they came through. The same assistant answers on the
  -- website today and on WhatsApp and Instagram next, and "where did this
  -- person reach us" is the first thing Ope asks about a new name.
  channel               text not null default 'website'
                        check (channel in ('whatsapp', 'instagram', 'website')),
  message               text not null default '',
  stage                 text not null default 'new'
                        check (stage in ('new', 'answered', 'quoted', 'ordered', 'lost')),
  interest              text,
  transcript            text,
  captured_by_assistant boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

-- One row per person, not per message, so a customer who comes back three times
-- is one name in the inbox. Partial, because an enquiry typed in by hand may
-- have no number at all and those must not collide with each other.
create unique index if not exists enquiries_phone_key_idx
  on enquiries (phone_key) where phone_key is not null;

create index if not exists enquiries_stage_idx on enquiries (stage);

-- Money actually arriving, with a date on it.
--
-- WHY THIS EXISTS. `orders.paid_minor` is a running total and nothing else. It
-- answers "what is still owed on this order" and cannot answer "what did the
-- shop take in September", because there is no date anywhere on the money. The
-- owner's first question every month is the one the schema could not answer.
--
-- `orders.paid_minor` stays as the fast read for an order's balance. This table
-- is the history behind it, and the two are kept in step when a payment is
-- recorded.
--
-- Negative amounts are allowed on purpose: a refund is a payment in the other
-- direction, and recording it here rather than by editing a total means the
-- month it happened in still adds up.
create table if not exists payments (
  id           bigint generated always as identity primary key,
  order_id     text not null references orders(id) on delete cascade,
  amount_minor bigint not null check (amount_minor <> 0),
  method       text not null default 'transfer'
               check (method in ('transfer', 'cash', 'card', 'pos', 'other')),
  received_at  timestamptz not null default now(),
  note         text not null default ''
);

create index if not exists payments_order_idx on payments (order_id);
create index if not exists payments_received_idx on payments (received_at);

-- Money going out.
--
-- WHY A FIXED CATEGORY LIST. Free text would let "diesel", "Diesel" and "fuel"
-- become three categories, and a spend breakdown made of near duplicates tells
-- her nothing. The list below is the shape of a small Lagos shop that makes
-- things: materials, the workshop, getting it to the customer, keeping the
-- lights on, selling, and the bank's cut. It is a starting point to argue with,
-- not a specification. Adding one is a one line change here.
--
-- WHAT THIS IS NOT. This is money out, not cost of goods. It gives a cash
-- answer to "did I make money this month", which is what she actually asks. It
-- cannot say what a single Ashford costs to make, because that needs a cost
-- price on the product, which only she can give us.
create table if not exists expenses (
  id           bigint generated always as identity primary key,
  description  text not null,
  category     text not null default 'other'
               check (category in ('materials', 'workshop', 'delivery', 'rent',
                                   'power', 'data', 'ads', 'fees', 'other')),
  amount_minor bigint not null check (amount_minor > 0),
  spent_at     date not null default current_date,
  supplier     text not null default '',
  note         text not null default '',
  created_at   timestamptz not null default now()
);

create index if not exists expenses_spent_idx on expenses (spent_at);
create index if not exists expenses_category_idx on expenses (category);

-- CONVERSATIONS, one per person per channel.
--
-- The website holds conversation state in the browser. WhatsApp has no browser,
-- so it lives here, keyed on the normalised phone number, which is the same key
-- customers and enquiries already use.
--
-- `handled_by` is the handoff. While it says 'human' the agent stays silent and
-- a person answers. Without a flag like this, "hand off to a human" means the
-- agent says it is fetching someone and then keeps talking over them.
create table if not exists conversations (
  id          text primary key,
  channel     text not null default 'whatsapp'
              check (channel in ('whatsapp', 'instagram', 'website', 'console')),
  phone_key   text not null,
  customer_id text references customers(id) on delete set null,
  handled_by  text not null default 'agent' check (handled_by in ('agent', 'human')),
  -- Whatever the agent is in the middle of: a cart being confirmed, a size
  -- being asked about. Small, and a conversation is not a database.
  state       jsonb not null default '{}'::jsonb,
  last_at     timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (channel, phone_key)
);

create index if not exists conversations_last_idx on conversations (last_at desc);

create table if not exists conversation_messages (
  id              bigint generated always as identity primary key,
  conversation_id text not null references conversations(id) on delete cascade,
  direction       text not null check (direction in ('in', 'out')),
  body            text not null default '',
  -- The platform's own id for the message. UNIQUE, and that is the whole
  -- idempotency story: Meta redelivers a webhook when it does not get a fast
  -- 200, and a retried "place my order" that orders twice is the worst bug
  -- available here. The insert fails, and nothing downstream runs.
  external_id     text,
  created_at      timestamptz not null default now()
);

create unique index if not exists conversation_messages_external_idx
  on conversation_messages (external_id) where external_id is not null;

create index if not exists conversation_messages_convo_idx
  on conversation_messages (conversation_id, created_at);

create table if not exists stock (
  product_slug text primary key,
  qty          integer not null default 0 check (qty >= 0),
  updated_at   timestamptz not null default now()
);

-- THE CATALOGUE, now something the shop edits rather than something we deploy.
--
-- It lived in data/catalogue.ts, which meant every new piece or price change
-- was a code change and a deploy. That file now only seeds this table once.
--
-- THE SLUG NEVER CHANGES after a piece is created. It is the product's address
-- (/shop/<slug>), and stock, carts and order lines all refer to it by that name,
-- so renaming it would orphan every one of them. The display name is free to
-- change; the slug is not.
--
-- ORDERS DO NOT READ FROM HERE. order_items already copies the name, size,
-- finish and price at the moment of sale, so editing or hiding a piece can
-- never rewrite what somebody bought.
--
-- `status`: live is on the shop, draft is being prepared and not public,
-- hidden has been taken down but is kept because it was sold or may return.
create table if not exists products (
  id               text primary key,
  brand_id         text not null default 'tfs',
  category_id      text not null,
  slug             text not null unique,
  name             text not null,
  price_minor      bigint not null check (price_minor >= 0),
  size_label       text not null default '',
  dims             jsonb not null,
  finish           text not null default '',
  image            text not null default '',
  blurb            text not null default '',
  made_to_order    boolean not null default false,
  lead_time_days   integer check (lead_time_days is null or lead_time_days between 0 and 365),
  featured         boolean not null default false,
  previewable      boolean not null default false,
  status           text not null default 'live' check (status in ('live', 'draft', 'hidden')),
  sort             integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists products_status_idx on products (status, sort);

-- Every price a piece has had, newest last. Written by the app on every change,
-- so "when did the Ashford go up" has an answer, and so does "what did we
-- charge before the naira moved".
create table if not exists product_prices (
  id          bigserial primary key,
  product_id  text not null references products(id) on delete cascade,
  price_minor bigint not null,
  changed_at  timestamptz not null default now()
);

create index if not exists product_prices_product_idx on product_prices (product_id, changed_at);

-- PHOTOGRAPHS UPLOADED FROM THE BACK OFFICE.
--
-- In the database rather than the site's own files because a deployed Worker
-- cannot write to its assets, and rather than a bucket because this is a shop
-- with dozens of pieces, not thousands: the browser shrinks each photograph to
-- about 300KB before it is sent, and one table works identically in development
-- and in production with nothing extra to configure. Served by /api/images/<id>
-- with a year long cache, because an id is never reused for different bytes.
create table if not exists product_images (
  id          text primary key,
  mime        text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  bytes       bytea not null,
  width       integer,
  height      integer,
  created_at  timestamptz not null default now()
);

-- QUOTES, the step between "how much?" and an order.
--
-- An enquiry could be marked "quoted" before this existed, but there was no
-- quote behind the word: the price lived in a WhatsApp message, the customer
-- had nothing to say yes to, and a yes still had to be typed in as an order by
-- hand. A quote is now a thing with a link. The customer opens it, accepts it,
-- and the order is written from the quote, never from the request.
--
-- PRICES ON A QUOTE ARE THE SHOP'S. Unlike the orders endpoint, a quote line
-- may carry a price that is not the catalogue's, because pricing a custom job
-- or a hotel's forty rooms IS the shop deciding a price. The customer can only
-- accept what was written, and the assistant has no tool that writes here.
--
-- `rooms` is the project multiplier: one room's specification, priced once,
-- times the number of rooms. On acceptance every line's quantity is multiplied
-- by it, so the order says 44 frames rather than "2 frames x 22".
--
-- EXPIRED IS NOT A STATUS. It is a draft or sent quote whose valid_until has
-- passed, worked out when it is read, so nothing has to run at midnight.
--
-- The token is the customer's link and is stored as it is, unlike a password
-- reset. The shop has to be able to send the same link again, and the worst a
-- stolen link can do is accept a quote into an unpaid order that the shop then
-- confirms by hand before anything is made.
create table if not exists quotes (
  id              text primary key,
  reference       text not null unique,
  token           text not null unique,
  enquiry_id      text references enquiries(id) on delete set null,
  customer_name   text not null,
  phone           text not null default '',
  area            text not null default '',
  channel         text not null default 'whatsapp'
                  check (channel in ('shop', 'whatsapp', 'instagram', 'walk_in')),
  title           text not null default '',
  rooms           integer not null default 1 check (rooms between 1 and 999),
  delivery_minor  bigint not null default 0 check (delivery_minor >= 0),
  deposit_pct     integer not null default 50 check (deposit_pct between 0 and 100),
  lead_days       integer not null default 7 check (lead_days between 0 and 365),
  valid_until     date not null,
  note            text not null default '',
  status          text not null default 'draft'
                  check (status in ('draft', 'sent', 'accepted', 'declined')),
  sent_at         timestamptz,
  accepted_at     timestamptz,
  order_id        text references orders(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists quotes_status_idx on quotes (status, created_at desc);

-- product_slug is 'custom' for a line that is not in the catalogue, such as
-- framing a customer's own artwork, and 'service' for installation, hanging
-- or anything else that is labour rather than a piece.
create table if not exists quote_items (
  id           bigint generated always as identity primary key,
  quote_id     text not null references quotes(id) on delete cascade,
  product_slug text not null default 'custom',
  name         text not null,
  size_label   text not null default '',
  finish       text not null default '',
  qty          integer not null default 1 check (qty between 1 and 999),
  unit_minor   bigint not null check (unit_minor >= 0)
);

create index if not exists quote_items_quote_idx on quote_items (quote_id);

-- PRODUCTION, one job card per order line that has to be made.
--
-- A line gets a card when its piece is made to order or is a custom job.
-- Ready made stock does not: a card that says "cut, mount, frame" for a piece
-- already hanging in the shop is noise on the one screen the workshop reads.
-- The shop can still send any line to the workshop by hand.
--
-- The name, size and finish are read from order_items, not copied, because a
-- job is always about exactly the line it points at.
--
-- The stages are a fixed list for now, in the order a frame is made. Adding
-- one is a change here and in data/admin-store.ts.
create table if not exists production_jobs (
  id          bigint generated always as identity primary key,
  order_id    text not null references orders(id) on delete cascade,
  item_id     bigint not null references order_items(id) on delete cascade,
  stage       text not null default 'waiting'
              check (stage in ('waiting', 'print', 'cut', 'frame', 'check', 'done')),
  assignee    text not null default '',
  note        text not null default '',
  started_at  timestamptz,
  done_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index if not exists production_jobs_item_idx on production_jobs (item_id);
create index if not exists production_jobs_order_idx on production_jobs (order_id);

-- DELIVERY, on the order it belongs to.
--
-- An order only ever has one delivery, so these are columns rather than a
-- table. `area` already existed and is what deliveries are grouped by, so one
-- trip can cover several drops. `address` is the part the driver needs.
alter table orders add column if not exists fulfilment   text not null default 'delivery'
  check (fulfilment in ('delivery', 'collection'));
alter table orders add column if not exists address      text not null default '';
alter table orders add column if not exists install      boolean not null default false;
alter table orders add column if not exists delivery_on  date;
alter table orders add column if not exists driver       text not null default '';
alter table orders add column if not exists delivered_at timestamptz;

-- WHAT A PIECE COSTS TO MAKE, so the shop can see what it earns and not only
-- what it takes in.
--
-- Nullable on purpose: "not entered yet" is different from "costs nothing",
-- and a margin worked out from a zero cost would be a lie that looks like
-- good news. Lines with no cost are left out of the margin and counted, so the
-- screen can say how much of the picture is missing.
--
-- Copied onto the order line at the moment of sale, like the price, so a
-- moulding price rise next month does not rewrite what last month earned.
--
-- NEVER SENT TO A CUSTOMER. The storefront reads products through
-- lib/products.ts, which does not select this column into the Product it
-- hands to the browser.
alter table products    add column if not exists cost_minor bigint check (cost_minor is null or cost_minor >= 0);
alter table order_items add column if not exists cost_minor bigint check (cost_minor is null or cost_minor >= 0);
alter table quote_items add column if not exists cost_minor bigint check (cost_minor is null or cost_minor >= 0);

-- SALE PRICES. price_minor stays the regular price; while sale_price_minor is
-- set, lower, and sale_ends_on has not passed, the shop charges the sale price
-- and shows the regular one struck through. See db/sale-prices.sql.
alter table products add column if not exists sale_price_minor bigint check (sale_price_minor is null or sale_price_minor > 0);
alter table products add column if not exists sale_ends_on date;

-- SETTINGS, the things that were written into the code: the shop's details,
-- where it delivers and for how much, and what the assistant may do.
--
-- Key and value rather than a column per setting, because each group is read
-- and written whole by one screen, and a new setting should not need a
-- migration. The shape of each value is checked in lib/settings.ts, which is
-- the only thing that reads or writes this table.
create table if not exists shop_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- EVERY CALL TO A LANGUAGE MODEL, one row each.
--
-- The AI is a running cost now, like data or diesel, and a cost nobody can see
-- is one nobody can decide about. This answers what it spent, on what, which
-- model actually served it, and how often it failed.
--
-- No customer text is stored here, only which feature asked. The conversation
-- itself is already in conversation_messages, where it belongs.
create table if not exists ai_calls (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  feature      text not null,
  model        text not null default '',
  ok           boolean not null,
  cost_micros  bigint not null default 0,
  latency_ms   integer not null default 0,
  error        text not null default ''
);

create index if not exists ai_calls_at_idx on ai_calls (at desc);

-- FOLLOWING UP A QUOTE that has gone quiet.
--
-- `followup` is Jev's last reading of what the customer wrote, with the hash
-- of the text it read. It is asked again only when that text changes, so
-- opening the Quotes screen twenty times a day costs one call, not twenty.
--
-- `followup_note` is what the customer last said, pasted in by the shop.
-- WhatsApp is not connected to this system yet, so for most quotes the only
-- way Jev can see the reply is somebody copying it across.
alter table quotes add column if not exists last_chased_at timestamptz;
alter table quotes add column if not exists chase_count    integer not null default 0;
alter table quotes add column if not exists followup       jsonb;
alter table quotes add column if not exists followup_note  text not null default '';
alter table quotes add column if not exists snoozed_until  timestamptz;

-- Private room photographs and revision history.
create table if not exists wall_images (
 id text primary key, mime text not null check (mime in ('image/jpeg', 'image/png')),
 bytes bytea not null check (octet_length(bytes) <= 2097152), created_at timestamptz not null default now()
);
alter table quotes add column if not exists design jsonb;
alter table quotes add column if not exists revision integer not null default 1;
alter table quotes add column if not exists mutation_id text;
alter table orders alter column due_date drop not null;
alter table orders add column if not exists approved_design jsonb;
create table if not exists quote_revisions (
 quote_id text not null references quotes(id) on delete cascade, revision integer not null,
 snapshot jsonb not null, created_at timestamptz not null default now(), primary key (quote_id, revision)
);
create sequence if not exists quote_reference_seq start 1001;
select setval('quote_reference_seq', greatest((select last_value from quote_reference_seq),
 coalesce((select max(substring(reference from '^Q-([0-9]+)$')::bigint) from quotes), 1000)));
-- Order numbers restarted at TFS-1001 on 2026-12-07, when the test orders were
-- cleared for handover. The fallback is 1000 so re-running this on an empty
-- orders table does not push the first real order back up to TFS-1043.
create sequence if not exists order_reference_seq start 1001;
select setval('order_reference_seq', greatest((select last_value from order_reference_seq),
 coalesce((select max(substring(reference from '^TFS-([0-9]+)$')::bigint) from orders), 1000)));

-- Stock that follows orders (2026-11).
-- A stock row means the piece is counted; no row means it is not tracked and
-- never shows as sold out. `stock_taken` records whether this order took its
-- pieces out of stock, so cancelling puts them back exactly once.
alter table orders add column if not exists stock_taken boolean not null default false;

-- Online payments (Paystack, 2026-11). The provider's reference, unique, so a
-- payment confirmed by both the return page and the webhook is recorded once.
alter table payments add column if not exists provider_ref text;
create unique index if not exists payments_provider_ref_key on payments (provider_ref) where provider_ref is not null;

-- Customer self-service addresses and single-use guest claims.
create table if not exists customer_addresses (
 id text primary key, customer_id text not null references customers(id) on delete cascade,
 label text not null, recipient text not null, phone text not null, area text not null,
 address text not null, created_at timestamptz not null default now()
);
create index if not exists customer_addresses_owner on customer_addresses(customer_id);
create table if not exists guest_order_claims (token text primary key, order_id text not null references orders(id) on delete cascade, expires_at timestamptz not null default now()+interval '30 days');

-- Image collection (2026-11). Additive: one new table, nothing seeded or removed.
--
-- Pictures the shop sells as prints, framed or on canvas. The print-quality
-- original lives in a private Vercel Blob store (original_url, read only by the
-- admin and the workshop); a web-sized copy lives here as preview, so the shop
-- page never needs the original. width_px and height_px are the original's, and
-- decide which sizes print sharply (data/gallery.ts).
create table if not exists gallery_images (
  id text primary key,
  title text not null check (char_length(title) between 1 and 80),
  category text not null default '' check (char_length(category) <= 40),
  original_url text not null,
  original_bytes bigint not null default 0 check (original_bytes >= 0),
  width_px integer not null check (width_px > 0),
  height_px integer not null check (height_px > 0),
  preview bytea not null check (octet_length(preview) <= 2097152),
  published boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists gallery_images_shelf on gallery_images (published, sort, created_at);

-- Customer reviews. One review per order, written from a private link the shop
-- sends after delivery, and shown on the site only once Ope approves it.
-- Safe to run again.

-- The private link. One per order; sending it twice sends the same link.
create table if not exists review_invites (
  token      text primary key,
  order_id   text not null unique references orders(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists reviews (
  id              text primary key,
  order_id        text not null unique references orders(id) on delete cascade,
  -- As shown on the site, for example "Tolu, Lekki".
  name            text not null check (char_length(name) between 1 and 60),
  rating          smallint not null check (rating between 1 and 5),
  -- The three quick questions. Optional, so null means "not answered".
  product_rating  smallint check (product_rating between 1 and 5),
  delivery_rating smallint check (delivery_rating between 1 and 5),
  service_rating  smallint check (service_rating between 1 and 5),
  body            text not null default '' check (char_length(body) <= 1500),
  photo           bytea check (octet_length(photo) <= 2097152),
  photo_mime      text check (photo_mime in ('image/jpeg', 'image/png')),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  created_at      timestamptz not null default now(),
  approved_at     timestamptz
);

create index if not exists reviews_status_created on reviews (status, created_at desc);
