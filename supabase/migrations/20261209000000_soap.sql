-- Soap made on the farm (docs/feature-plan.md section 15). A soap recipe is to
-- soap what a cheese type is to cheese; a soap make is one recipe made on one
-- day. The soaper types the lye; the app only checks it against the oils'
-- SAP values (docs/adr/0002-soap-lye-is-checked-not-calculated.md).

-- How much of the farm's lye is sodium hydroxide. Bramble Berry assumes 97%.
alter table public.herds
  add column lye_purity_pct numeric(4, 1) not null default 97 check (lye_purity_pct between 50 and 100);

-- Ingredients are kept as a list on the recipe and on each make:
--   [{ "oil_id": uuid or null, "name": text, "grams": number }, ...]
-- An ingredient with an oil_id is an oil and takes lye; the rest (milk,
-- fragrance, colorants, additives) take none. The name is kept with the oil so
-- a make still reads right if the oil is renamed later.
create function public.soap_ingredients_valid(items jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(items) = 'array'
    and jsonb_array_length(items) <= 40
    and not exists (
      select 1 from jsonb_array_elements(items) i
      where jsonb_typeof(i) <> 'object'
        or jsonb_typeof(i -> 'name') is distinct from 'string'
        or length(trim(i ->> 'name')) not between 1 and 60
        or case when jsonb_typeof(i -> 'grams') = 'number'
             then (i ->> 'grams')::numeric <= 0 or (i ->> 'grams')::numeric > 100000
             else true end
        or (i ? 'oil_id' and jsonb_typeof(i -> 'oil_id') not in ('string', 'null'))
        or (jsonb_typeof(i -> 'oil_id') = 'string'
            and (i ->> 'oil_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    )
$$;

create table public.soap_oils (
  id uuid primary key default gen_random_uuid(),
  herd_id uuid not null references public.herds (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  -- Grams of pure sodium hydroxide per gram of oil, matched to Bramble Berry.
  -- Blank until an owner enters it; a recipe using it can't be fully checked.
  sap_naoh numeric(5, 4) check (sap_naoh > 0 and sap_naoh < 1),
  -- Where the SAP value came from.
  sap_source text check (length(sap_source) <= 200),
  -- Oils the farm no longer uses stay for old recipes but leave the picker.
  hidden boolean not null default false,
  sort_order smallint not null default 0,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create unique index soap_oils_herd_name_idx on public.soap_oils (herd_id, lower(name));

create table public.soap_recipes (
  id uuid primary key default gen_random_uuid(),
  herd_id uuid not null references public.herds (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  ingredients jsonb not null default '[]' check (public.soap_ingredients_valid(ingredients)),
  -- Typed by the soaper from their own lye calculator.
  lye_grams numeric(7, 1) not null check (lye_grams > 0 and lye_grams <= 100000),
  superfat_pct numeric(4, 1) not null default 5 check (superfat_pct between 0 and 30),
  cure_days smallint not null default 42 check (cure_days between 0 and 365),
  bars_per_batch smallint check (bars_per_batch between 1 and 1000),
  price_per_bar_cents integer check (price_per_bar_cents between 1 and 100000),
  steps text check (length(steps) <= 10000),
  hidden boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint soap_recipes_id_herd_key unique (id, herd_id)
);

create unique index soap_recipes_herd_name_idx on public.soap_recipes (herd_id, lower(name));

create table public.soap_makes (
  id uuid primary key default gen_random_uuid(),
  herd_id uuid not null,
  soap_recipe_id uuid not null,
  made_on date not null,
  ready_on date not null,
  -- Ingredients as made: copied from the recipe and scaled to the batch.
  -- The batch size is the oils' total weight.
  ingredients jsonb not null default '[]' check (public.soap_ingredients_valid(ingredients)),
  lye_grams numeric(7, 1) not null check (lye_grams > 0 and lye_grams <= 100000),
  superfat_pct numeric(4, 1) not null check (superfat_pct between 0 and 30),
  -- Grams of the herd's milk in place of water; blank for soap without milk.
  milk_grams numeric(7, 1) check (milk_grams > 0 and milk_grams <= 100000),
  -- Estimated from the recipe's bars per batch when made; bars once they're cut.
  bars_estimate smallint check (bars_estimate between 1 and 10000),
  bars smallint check (bars between 0 and 10000),
  price_per_bar_cents integer check (price_per_bar_cents between 1 and 100000),
  notes text check (length(notes) <= 10000),
  -- All used, sold or given away.
  finished_on date,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (herd_id) references public.herds (id) on delete cascade,
  -- A recipe with makes can't be deleted, only hidden.
  foreign key (soap_recipe_id, herd_id) references public.soap_recipes (id, herd_id),
  check (ready_on >= made_on),
  check (finished_on is null or finished_on >= made_on)
);

create index soap_makes_herd_made_idx on public.soap_makes (herd_id, made_on desc);
create index soap_makes_recipe_idx on public.soap_makes (soap_recipe_id);

create trigger soap_oils_keep_herd_id before update of herd_id on public.soap_oils
for each row execute function public.keep_herd_id();
create trigger soap_recipes_keep_herd_id before update of herd_id on public.soap_recipes
for each row execute function public.keep_herd_id();
create trigger soap_makes_keep_herd_id before update of herd_id on public.soap_makes
for each row execute function public.keep_herd_id();

-- Every herd starts with the oils Bird's Eye Farm uses (docs/soap-oils.md).
create function public.add_default_soap_oils()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.soap_oils (herd_id, name, sap_naoh, sap_source, sort_order)
  select new.id, o.name, o.sap, 'Bramble Berry lye calculator, 2026-12-09', o.sort_order
  from (values
    ('Pomace olive oil', 0.1300, 1), ('Coconut oil', 0.1727, 2), ('Virgin coconut oil', 0.1892, 3),
    ('Castor oil', 0.1310, 4), ('Babassu oil', 0.1698, 5), ('Shea butter', 0.1290, 6),
    ('Cocoa butter', 0.1329, 7), ('Coffee oil', 0.1348, 8), ('Beeswax', 0.0679, 9), ('Mango butter', 0.1329, 10)
  ) o (name, sap, sort_order);
  return new;
end;
$$;

create trigger herds_add_default_soap_oils after insert on public.herds
for each row execute function public.add_default_soap_oils();

insert into public.soap_oils (herd_id, name, sap_naoh, sap_source, sort_order)
select h.id, o.name, o.sap, 'Bramble Berry lye calculator, 2026-12-09', o.sort_order
from public.herds h,
  (values
    ('Pomace olive oil', 0.1300, 1), ('Coconut oil', 0.1727, 2), ('Virgin coconut oil', 0.1892, 3),
    ('Castor oil', 0.1310, 4), ('Babassu oil', 0.1698, 5), ('Shea butter', 0.1290, 6),
    ('Cocoa butter', 0.1329, 7), ('Coffee oil', 0.1348, 8), ('Beeswax', 0.0679, 9), ('Mango butter', 0.1329, 10)
  ) o (name, sap, sort_order)
on conflict do nothing;

alter table public.soap_oils enable row level security;
alter table public.soap_recipes enable row level security;
alter table public.soap_makes enable row level security;

-- Anyone in the herd can add an oil, but only owners set or change a SAP value:
-- a wrong one would pass a recipe with the wrong lye.
create policy "members can read soap oils" on public.soap_oils
for select to authenticated using ((select public.is_herd_member(herd_id)));
create policy "members can add soap oils" on public.soap_oils
for insert to authenticated with check (
  (select public.is_herd_member(herd_id))
  and ((select public.is_herd_owner(herd_id)) or (sap_naoh is null and sap_source is null))
);
create policy "owners can edit soap oils" on public.soap_oils
for update to authenticated using ((select public.is_herd_owner(herd_id))) with check ((select public.is_herd_owner(herd_id)));

-- Only owners create, edit, hide or delete recipes.
create policy "members can read soap recipes" on public.soap_recipes
for select to authenticated using ((select public.is_herd_member(herd_id)));
create policy "owners can add soap recipes" on public.soap_recipes
for insert to authenticated with check ((select public.is_herd_owner(herd_id)));
create policy "owners can edit soap recipes" on public.soap_recipes
for update to authenticated using ((select public.is_herd_owner(herd_id))) with check ((select public.is_herd_owner(herd_id)));
create policy "owners can delete soap recipes" on public.soap_recipes
for delete to authenticated using ((select public.is_herd_owner(herd_id)));

create policy "members can read soap makes" on public.soap_makes
for select to authenticated using ((select public.is_herd_member(herd_id)));
create policy "members can add soap makes" on public.soap_makes
for insert to authenticated with check ((select public.is_herd_member(herd_id)));
create policy "members can edit soap makes" on public.soap_makes
for update to authenticated using ((select public.is_herd_member(herd_id))) with check ((select public.is_herd_member(herd_id)));
create policy "members can delete soap makes" on public.soap_makes
for delete to authenticated using ((select public.is_herd_member(herd_id)));
