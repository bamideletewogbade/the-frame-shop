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
