-- Phase B4: payment provider (Stripe) webhook events already handled, so a repeated delivery changes nothing.
create table if not exists payment_events (
  id text primary key,
  type text not null,
  at bigint not null
);
