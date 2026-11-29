-- A make's price per ounce, in cents. A new make starts with its cheese
-- type's price, which can be changed for that make or left blank.
alter table public.cheese_makes
  add column price_per_oz_cents integer check (price_per_oz_cents between 1 and 100000);
