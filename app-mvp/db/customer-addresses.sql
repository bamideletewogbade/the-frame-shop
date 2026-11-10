create table if not exists customer_addresses (
 id text primary key, customer_id text not null references customers(id) on delete cascade,
 label text not null, recipient text not null, phone text not null, area text not null,
 address text not null, created_at timestamptz not null default now()
);
create index if not exists customer_addresses_owner on customer_addresses(customer_id);
create table if not exists guest_order_claims (token text primary key, order_id text not null references orders(id) on delete cascade, expires_at timestamptz not null default now()+interval '30 days');
