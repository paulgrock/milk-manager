-- Soap sales get their own income category, like cheese.
alter table public.finance_entries drop constraint finance_entries_category_check;
alter table public.finance_entries add constraint finance_entries_category_check check (
  (kind = 'income' and category in ('milk', 'cheese_sale', 'soap_sale', 'kid_sale', 'goat_sale', 'stud_service', 'other_income'))
  or (kind = 'expense' and category in ('feed', 'vet', 'minerals', 'registration', 'equipment', 'stud_fee', 'other_expense'))
);
