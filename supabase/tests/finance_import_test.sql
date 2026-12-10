begin;
select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'helper@example.com');

create function pg_temp.act_as(uid text, email text) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'email', email, 'role', 'authenticated')::text, true);
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a', 'owner@example.com');
select public.create_herd('Farm A');
select set_config('test.herd_id', (select id::text from herds limit 1), true);
insert into herd_invites (herd_id, email) select id, 'helper@example.com' from herds;

-- A hand-typed feed purchase that the export will also contain.
insert into finance_entries (id, herd_id, kind, category, occurred_on, amount_cents, party, notes)
values ('30000000-0000-0000-0000-000000000001', current_setting('test.herd_id')::uuid, 'expense', 'feed', '2026-11-27', 4500, 'Co-op', 'typed by hand');

-- First import: two lines of one Transaction, one refund, and a link to the hand-typed entry.
select lives_ok($$
  select import_finance_snapshot(
    current_setting('test.herd_id')::uuid, 'pX2mQw8LkT0aR4vN1cY7bA', 10, '2026-12-02T14:05:11Z',
    '[
      {"transaction": "t1", "source_category": "12", "kind": "expense", "category": "feed", "occurred_on": "2026-11-28", "amount_cents": 30000, "party": "Tractor Supply"},
      {"transaction": "t1", "source_category": "31", "kind": "expense", "category": "equipment", "occurred_on": "2026-11-28", "amount_cents": 4999, "party": "Tractor Supply"},
      {"transaction": "t2", "source_category": "12", "kind": "income", "category": "other_income", "occurred_on": "2026-11-29", "amount_cents": 1250, "party": "Refund"},
      {"transaction": "t3", "source_category": "12", "kind": "expense", "category": "feed", "occurred_on": "2026-11-28", "amount_cents": 4500, "party": "CO-OP FEED", "link": "30000000-0000-0000-0000-000000000001"}
    ]'::jsonb,
    '{}',
    '[{"source_category": "12", "kind": "expense", "category": "feed"}, {"source_category": "31", "kind": "expense", "category": "equipment"}]'::jsonb
  )
$$, 'an owner imports an export');

select results_eq(
  $$ select source_transaction, source_category, kind::text, category, amount_cents from finance_entries where source_feed is not null order by source_transaction, source_category $$,
  $$ values ('t1', '12', 'expense', 'feed', 30000), ('t1', '31', 'expense', 'equipment', 4999), ('t2', '12', 'income', 'other_income', 1250), ('t3', '12', 'expense', 'feed', 4500) $$,
  'each line becomes an entry');
select is((select count(*)::int from finance_entries), 4, 'the linked entry is not added again');
select results_eq(
  $$ select occurred_on, party, notes from finance_entries where id = '30000000-0000-0000-0000-000000000001' $$,
  $$ values ('2026-11-28'::date, 'CO-OP FEED', 'typed by hand') $$,
  'linking takes the bank date and payee, and keeps the notes');
select results_eq(
  $$ select added, updated, linked, removed from finance_imports $$,
  $$ values (3, 0, 1, 0) $$,
  'the import is logged with its counts');
select is((select category from finance_import_categories where source_category = '31' and kind = 'expense'), 'equipment',
  'category choices are remembered');

-- The owner recategorises an imported entry and ties it to nothing else.
update finance_entries set category = 'minerals', notes = 'salt licks' where source_transaction = 't1' and source_category = '12';

-- Second import: t1 Farm amount changed, t2 flipped to an expense, t1 Farm Equipment removed.
select lives_ok($$
  select import_finance_snapshot(
    current_setting('test.herd_id')::uuid, 'pX2mQw8LkT0aR4vN1cY7bA', 12, '2026-12-05T09:00:00Z',
    '[
      {"transaction": "t1", "source_category": "12", "kind": "expense", "category": "feed", "occurred_on": "2026-11-28", "amount_cents": 31000, "party": "Tractor Supply"},
      {"transaction": "t2", "source_category": "12", "kind": "expense", "category": "feed", "occurred_on": "2026-11-29", "amount_cents": 1250, "party": "Refund"}
    ]'::jsonb,
    array[(select id from finance_entries where source_transaction = 't1' and source_category = '31')],
    '[]'::jsonb
  )
$$, 'a newer export imports');
select results_eq(
  $$ select amount_cents, category, notes from finance_entries where source_transaction = 't1' and source_category = '12' $$,
  $$ values (31000, 'minerals', 'salt licks') $$,
  'a changed amount updates, and the owner''s category and notes stay');
select results_eq(
  $$ select kind::text, category from finance_entries where source_transaction = 't2' $$,
  $$ values ('expense', 'feed') $$,
  'a line whose sign flipped takes the new kind''s category');
select is((select count(*)::int from finance_entries where source_category = '31'), 0, 'a removed line is deleted');
select results_eq(
  $$ select added, updated, removed from finance_imports where version = 12 $$,
  $$ values (0, 2, 1) $$,
  'the second import is logged');

select throws_ok($$
  select import_finance_snapshot(current_setting('test.herd_id')::uuid, 'pX2mQw8LkT0aR4vN1cY7bA', 11, now(), '[]'::jsonb, '{}', '[]'::jsonb)
$$, '22023', null, 'an older export is refused');
select lives_ok($$
  select import_finance_snapshot(current_setting('test.herd_id')::uuid, 'pX2mQw8LkT0aR4vN1cY7bA', 12, now(), '[]'::jsonb, '{}', '[]'::jsonb)
$$, 'the same export can be imported again');

select throws_ok($$
  update finance_imports set version = 1
$$, '42501', null, 'the import log cannot be changed');

-- Helper ------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', 'helper@example.com');
select public.accept_invite((select id from public.pending_invites() limit 1));
select throws_ok($$
  select import_finance_snapshot(current_setting('test.herd_id')::uuid, 'pX2mQw8LkT0aR4vN1cY7bA', 20, now(), '[]'::jsonb, '{}', '[]'::jsonb)
$$, '42501', null, 'helpers cannot import');
select is_empty($$ select 1 from finance_imports $$, 'helpers cannot see imports');

select * from finish();
rollback;
