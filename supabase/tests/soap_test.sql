begin;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'helper@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'stranger@example.com');

create function pg_temp.act_as(uid text, email text) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'email', email, 'role', 'authenticated')::text, true);
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a', 'owner@example.com');
select public.create_herd('Farm A');
insert into herd_invites (herd_id, email) select id, 'helper@example.com' from herds;

select results_eq(
  $$ select name, sap_naoh from soap_oils order by sort_order $$,
  $$ values ('Pomace olive oil', 0.1300), ('Coconut oil', 0.1727), ('Virgin coconut oil', 0.1892), ('Castor oil', 0.1310),
       ('Babassu oil', 0.1698), ('Shea butter', 0.1290), ('Cocoa butter', 0.1329), ('Coffee oil', 0.1348),
       ('Beeswax', 0.0679), ('Mango butter', 0.1329) $$,
  'a new herd starts with the farm''s oils, matched to Bramble Berry'
);
select is((select lye_purity_pct from herds), 97.0, 'lye purity starts at 97%, like Bramble Berry');

select lives_ok($$
  insert into soap_recipes (herd_id, name, ingredients, lye_grams)
  select h.id, 'Goat milk bar',
    jsonb_build_array(
      jsonb_build_object('oil_id', o.id, 'name', o.name, 'grams', 600),
      jsonb_build_object('oil_id', null, 'name', 'Goat milk', 'grams', 322)),
    144
  from herds h join soap_oils o on o.herd_id = h.id and o.name = 'Pomace olive oil'
$$, 'an owner writes a recipe');
select is((select (superfat_pct, cure_days)::text from soap_recipes), '(5.0,42)', 'a recipe starts at 5% superfat and 42 days'' cure');
select throws_ok($$
  insert into soap_recipes (herd_id, name, ingredients, lye_grams)
  select id, 'Bad', '[{"name": "Olive", "grams": 0}]', 100 from herds
$$, '23514', null, 'every ingredient weighs something');
select throws_ok($$
  insert into soap_recipes (herd_id, name, ingredients, lye_grams)
  select id, 'Bad', '[{"name": "Olive", "grams": "lots"}]', 100 from herds
$$, '23514', null, 'grams are a number');
select throws_ok($$
  insert into soap_recipes (herd_id, name, ingredients, lye_grams)
  select id, 'Bad', '[{"oil_id": "olive", "name": "Olive", "grams": 5}]', 100 from herds
$$, '23514', null, 'an oil is linked by its id');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', 'helper@example.com');
select public.accept_invite((select id from public.pending_invites() limit 1));

select throws_ok($$
  insert into soap_recipes (herd_id, name, lye_grams) select id, 'Helper bar', 100 from herds
$$, '42501', null, 'only owners write recipes');
select lives_ok($$
  insert into soap_makes (herd_id, soap_recipe_id, made_on, ready_on, ingredients, lye_grams, superfat_pct)
  select herd_id, id, '2026-12-09', '2027-01-20', ingredients, lye_grams, superfat_pct from soap_recipes
$$, 'a helper records a make');
select lives_ok($$ insert into soap_oils (herd_id, name) select id, 'Lard' from herds $$, 'a helper adds an oil');
select throws_ok($$
  insert into soap_oils (herd_id, name, sap_naoh) select id, 'Tallow', 0.14 from herds
$$, '42501', null, 'a helper can''t give an oil a SAP value');
update soap_oils set sap_naoh = 0.5 where name = 'Coconut oil';
select is((select sap_naoh from soap_oils where name = 'Coconut oil'), 0.1727, 'only owners change a SAP value');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a', 'owner@example.com');
select throws_ok($$ delete from soap_recipes $$, '23503', null, 'a recipe with makes can''t be deleted, only hidden');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c', 'stranger@example.com');
select is_empty($$ select 1 from soap_makes union all select 1 from soap_recipes union all select 1 from soap_oils $$,
  'a stranger sees no soap');

select * from finish();
rollback;
