-- The recipe editor now works out the lye and the goat milk. The milk follows
-- the lye at the recipe's lye concentration: lye ÷ (lye + milk). Bramble Berry
-- uses about 31% and doesn't let you change it, so recipes start there.
-- Ingredients may also carry "parts" (the share typed in the editor) and
-- "liquid": true on the goat milk the editor worked out.
alter table public.soap_recipes
  add column lye_concentration_pct numeric(4, 1) not null default 31
    check (lye_concentration_pct between 20 and 50);
