-- Soap is weighed in ounces, not grams. Every soap weight already stored is
-- converted (1 oz = 28.349523125 g) and rounded to a hundredth of an ounce
-- (never below 0.01 oz).
-- SAP values are a ratio (weight of lye per weight of oil), so they don't change.

alter table public.soap_recipes
  drop constraint soap_recipes_ingredients_check,
  drop constraint soap_recipes_lye_grams_check;
alter table public.soap_makes
  drop constraint soap_makes_ingredients_check,
  drop constraint soap_makes_lye_grams_check,
  drop constraint soap_makes_milk_grams_check;

-- [{ "oil_id", "name", "grams" }] becomes [{ "oil_id", "name", "oz" }].
create function public.soap_ingredients_to_oz(items jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    (i - 'grams') || jsonb_build_object('oz', greatest(round((i ->> 'grams')::numeric / 28.349523125, 2), 0.01))
    order by n), '[]'::jsonb)
  from jsonb_array_elements(items) with ordinality as e (i, n)
$$;

update public.soap_recipes set ingredients = public.soap_ingredients_to_oz(ingredients);
update public.soap_makes set ingredients = public.soap_ingredients_to_oz(ingredients);
drop function public.soap_ingredients_to_oz(jsonb);

alter table public.soap_recipes rename column lye_grams to lye_oz;
alter table public.soap_recipes
  alter column lye_oz type numeric(7, 2) using greatest(round(lye_oz / 28.349523125, 2), 0.01);

alter table public.soap_makes rename column lye_grams to lye_oz;
alter table public.soap_makes
  alter column lye_oz type numeric(7, 2) using greatest(round(lye_oz / 28.349523125, 2), 0.01);
alter table public.soap_makes rename column milk_grams to milk_oz;
alter table public.soap_makes
  alter column milk_oz type numeric(7, 2) using greatest(round(milk_oz / 28.349523125, 2), 0.01);

-- Ingredients are now [{ "oil_id": uuid or null, "name": text, "oz": number }, ...].
create or replace function public.soap_ingredients_valid(items jsonb)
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
        or case when jsonb_typeof(i -> 'oz') = 'number'
             then (i ->> 'oz')::numeric <= 0 or (i ->> 'oz')::numeric > 4000
             else true end
        or (i ? 'oil_id' and jsonb_typeof(i -> 'oil_id') not in ('string', 'null'))
        or (jsonb_typeof(i -> 'oil_id') = 'string'
            and (i ->> 'oil_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    )
$$;

alter table public.soap_recipes
  add constraint soap_recipes_ingredients_check check (public.soap_ingredients_valid(ingredients)),
  add constraint soap_recipes_lye_oz_check check (lye_oz > 0 and lye_oz <= 4000);
alter table public.soap_makes
  add constraint soap_makes_ingredients_check check (public.soap_ingredients_valid(ingredients)),
  add constraint soap_makes_lye_oz_check check (lye_oz > 0 and lye_oz <= 4000),
  add constraint soap_makes_milk_oz_check check (milk_oz > 0 and milk_oz <= 4000);
