-- What a gallon of milk costs, on Finances.

-- Supplies for making cheese and soap get their own expense category, so they
-- aren't counted as a cost of the milk itself.
alter table public.finance_entries drop constraint finance_entries_category_check;
alter table public.finance_entries add constraint finance_entries_category_check check (
  (kind = 'income' and category in ('milk', 'cheese_sale', 'soap_sale', 'kid_sale', 'goat_sale', 'stud_service', 'other_income'))
  or (kind = 'expense' and category in ('feed', 'vet', 'minerals', 'registration', 'equipment', 'stud_fee', 'making_supplies', 'other_expense'))
);

-- One row per herd per month, so Finances doesn't load every doe's daily weights.
create view public.milk_month_totals
with (security_invoker = true)
as
select
  herd_id,
  date_trunc('month', milked_on)::date as month,
  sum(weight_g)::bigint as total_g,
  min(milked_on) as first_milked_on
from public.milk_weights
group by herd_id, date_trunc('month', milked_on)::date;
