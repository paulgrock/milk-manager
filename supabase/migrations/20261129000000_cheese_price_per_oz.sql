-- What a cheese type is worth per ounce, in cents; blank until an owner sets it.
alter table public.cheese_types
  add column price_per_oz_cents integer check (price_per_oz_cents between 1 and 100000);
