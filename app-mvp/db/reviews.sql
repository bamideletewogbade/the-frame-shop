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
