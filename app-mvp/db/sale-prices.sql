-- Sale prices (2026-11). Additive: two nullable columns, nothing seeded or removed.
--
-- price_minor stays the regular price. A piece is on sale while sale_price_minor
-- is set, lower than price_minor, and sale_ends_on (Lagos date) has not passed.
-- lib/products.ts works that out on every read, so a sale ends by itself.
alter table products add column if not exists sale_price_minor bigint
  check (sale_price_minor is null or sale_price_minor > 0);
alter table products add column if not exists sale_ends_on date;
