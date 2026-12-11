-- Each oil can carry the most of a batch it should be, a note on why, and what
-- it costs per ounce. A recipe with an oil over its limit gets a warning, never a
-- block. The farm's own limits fill in for the oils every herd starts with.

alter table public.soap_oils
  -- Percent of the batch's oils, by weight; blank for no limit.
  add column max_pct numeric(4, 1) check (max_pct > 0 and max_pct <= 100),
  -- Shown with the warning, such as "More can crack the bars".
  add column limit_note text check (length(limit_note) <= 120),
  add column price_per_oz_cents integer check (price_per_oz_cents between 1 and 100000);

create or replace function public.add_default_soap_oils()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.soap_oils (herd_id, name, sap_naoh, sap_source, sort_order, max_pct, limit_note)
  select new.id, o.name, o.sap, 'Bramble Berry lye calculator, 2026-12-09', o.sort_order, o.max_pct, o.note
  from (values
    ('Pomace olive oil', 0.1300, 1, 100, null),
    ('Coconut oil', 0.1727, 2, 15, 'More dries the skin'),
    ('Virgin coconut oil', 0.1892, 3, 15, 'More dries the skin'),
    ('Castor oil', 0.1310, 4, 5, '2–5% is usual; more than 10% makes bars soft and sticky'),
    ('Babassu oil', 0.1698, 5, 30, 'A palm oil substitute'),
    ('Shea butter', 0.1290, 6, 15, null),
    ('Cocoa butter', 0.1329, 7, 15, 'More can crack the bars'),
    ('Coffee oil', 0.1348, 8, 10, null),
    ('Beeswax', 0.0679, 9, 7, null),
    ('Mango butter', 0.1329, 10, 15, null)
  ) o (name, sap, sort_order, max_pct, note);
  return new;
end;
$$;

-- Herds that already have these oils get the same limits, unless one is set.
update public.soap_oils s
set max_pct = o.max_pct, limit_note = o.note
from (values
  ('Pomace olive oil', 100, null),
  ('Coconut oil', 15, 'More dries the skin'),
  ('Virgin coconut oil', 15, 'More dries the skin'),
  ('Castor oil', 5, '2–5% is usual; more than 10% makes bars soft and sticky'),
  ('Babassu oil', 30, 'A palm oil substitute'),
  ('Shea butter', 15, null),
  ('Cocoa butter', 15, 'More can crack the bars'),
  ('Coffee oil', 10, null),
  ('Beeswax', 7, null),
  ('Mango butter', 15, null)
) o (name, max_pct, note)
where s.name = o.name and s.max_pct is null;
