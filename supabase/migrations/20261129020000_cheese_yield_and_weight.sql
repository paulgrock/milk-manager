-- Cheese weight: each type's usual yield, as a percent of the milk's weight,
-- estimates a make's weight from the milk used; a make's own weight, once
-- weighed, replaces the estimate.

alter table public.cheese_types
  add column yield_pct numeric(4, 1) check (yield_pct between 1 and 60);

alter table public.cheese_makes
  add column weight_oz numeric(7, 1) check (weight_oz > 0 and weight_oz <= 16000);

-- Rough goat-milk yields for the cheeses every herd starts with; owners adjust them.
update public.cheese_types t
set yield_pct = d.yield_pct
from (values ('Chèvre', 16.0), ('Mozzarella', 11.0), ('Valençay', 12.0), ('Feta', 14.0), ('Tomme', 10.0), ('Cheddar', 10.0))
  d (name, yield_pct)
where t.name = d.name and t.yield_pct is null;

create or replace function public.add_default_cheese_types()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.cheese_types (herd_id, name, aging_days, yield_pct, sort_order) values
    (new.id, 'Chèvre', 0, 16.0, 1),
    (new.id, 'Mozzarella', 0, 11.0, 2),
    (new.id, 'Valençay', 30, 12.0, 3),
    (new.id, 'Feta', 60, 14.0, 4),
    (new.id, 'Tomme', 120, 10.0, 5),
    (new.id, 'Cheddar', 180, 10.0, 6);
  return new;
end;
$$;
