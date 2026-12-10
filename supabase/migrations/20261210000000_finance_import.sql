-- Importing Money Manager exports into Finances (docs/adr/0002). Each line of
-- each exported Transaction becomes a finance entry, identified by the export's
-- feed, the Transaction's id and the line's Money Manager Category. Money
-- Manager owns an imported entry's date, amount, kind and payee; the app owns
-- its category, goat, description and notes.

alter table public.finance_entries
  add column source_feed text check (source_feed ~ '^[A-Za-z0-9_-]{22}$'),
  add column source_transaction text check (length(source_transaction) between 1 and 200),
  add column source_category text check (length(source_category) between 1 and 200),
  add constraint finance_entries_source_check check (
    (source_feed is null) = (source_transaction is null) and (source_feed is null) = (source_category is null)
  );

create unique index finance_entries_one_per_source_line_idx
on public.finance_entries (herd_id, source_feed, source_transaction, source_category)
where source_feed is not null;

-- One row per import, so a later export can be checked against the last one.
create table public.finance_imports (
  id uuid primary key default gen_random_uuid(),
  herd_id uuid not null references public.herds (id) on delete cascade,
  feed text not null check (feed ~ '^[A-Za-z0-9_-]{22}$'),
  version bigint not null check (version >= 1),
  -- When the data last changed in Money Manager (the export's changed_at).
  changed_at timestamptz not null,
  imported_at timestamptz not null default now(),
  imported_by uuid references auth.users (id) on delete set null default auth.uid(),
  added integer not null default 0,
  updated integer not null default 0,
  linked integer not null default 0,
  removed integer not null default 0
);

create index finance_imports_herd_feed_idx on public.finance_imports (herd_id, feed, version desc);

-- Which category each Money Manager Category's lines go to, remembered for next time.
create table public.finance_import_categories (
  herd_id uuid not null references public.herds (id) on delete cascade,
  feed text not null check (feed ~ '^[A-Za-z0-9_-]{22}$'),
  source_category text not null check (length(source_category) between 1 and 200),
  kind public.finance_kind not null,
  category text not null check (length(category) between 1 and 50),
  primary key (herd_id, feed, source_category, kind)
);

alter table public.finance_imports enable row level security;
alter table public.finance_import_categories enable row level security;

-- Imports are only read here; import_finance_snapshot writes them.
create policy "owners can read imports" on public.finance_imports
for select to authenticated using ((select public.is_herd_owner(herd_id)));
create policy "owners can add imports" on public.finance_imports
for insert to authenticated with check ((select public.is_herd_owner(herd_id)));

create policy "owners can read import categories" on public.finance_import_categories
for select to authenticated using ((select public.is_herd_owner(herd_id)));
create policy "owners can add import categories" on public.finance_import_categories
for insert to authenticated with check ((select public.is_herd_owner(herd_id)));
create policy "owners can change import categories" on public.finance_import_categories
for update to authenticated using ((select public.is_herd_owner(herd_id))) with check ((select public.is_herd_owner(herd_id)));

-- The import log is a record: nobody edits or removes a row of it.
revoke update, delete on public.finance_imports from authenticated;

-- Applies one import at once, so a half-finished import never happens.
--
-- p_rows: the lines to add or update, each
--   { transaction, source_category, kind, category, occurred_on, amount_cents, party, link }
-- where link, when given, is a hand-typed entry to attach the line to instead
-- of adding one. On update, category changes only when the kind flipped (its
-- old category wouldn't fit); otherwise the owner's choice stays.
-- p_remove: imported entries from this feed to delete.
-- p_categories: the category choices to remember, each { source_category, kind, category }.
create function public.import_finance_snapshot(
  p_herd_id uuid,
  p_feed text,
  p_version bigint,
  p_changed_at timestamptz,
  p_rows jsonb,
  p_remove uuid[],
  p_categories jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_last bigint;
  v_added integer;
  v_updated integer;
  v_linked integer;
  v_removed integer;
  v_id uuid;
begin
  if not public.is_herd_owner(p_herd_id) then
    raise exception 'Only owners can import finances' using errcode = '42501';
  end if;

  -- Two imports of the same feed at once would race on the version check.
  perform pg_advisory_xact_lock(hashtext('finance_import:' || p_herd_id || ':' || p_feed));

  select max(version) into v_last from public.finance_imports where herd_id = p_herd_id and feed = p_feed;
  if v_last is not null and p_version < v_last then
    raise exception 'This export is older than the one already imported (version % < %)', p_version, v_last
      using errcode = '22023';
  end if;

  with rows as (
    select * from jsonb_to_recordset(p_rows) as r(
      transaction text, source_category text, kind public.finance_kind, category text,
      occurred_on date, amount_cents integer, party text, link uuid
    )
  ),
  linked as (
    update public.finance_entries e
    set source_feed = p_feed, source_transaction = r.transaction, source_category = r.source_category,
        occurred_on = r.occurred_on, amount_cents = r.amount_cents, party = left(r.party, 100)
    from rows r
    where r.link is not null and e.id = r.link and e.herd_id = p_herd_id and e.source_feed is null and e.kind = r.kind
    returning e.id
  ),
  upserted as (
    insert into public.finance_entries (
      herd_id, kind, category, occurred_on, amount_cents, party, source_feed, source_transaction, source_category
    )
    select p_herd_id, r.kind, r.category, r.occurred_on, r.amount_cents, left(r.party, 100), p_feed, r.transaction, r.source_category
    from rows r
    where r.link is null
    on conflict (herd_id, source_feed, source_transaction, source_category) where source_feed is not null do update
      set occurred_on = excluded.occurred_on,
          amount_cents = excluded.amount_cents,
          party = excluded.party,
          category = case when public.finance_entries.kind = excluded.kind then public.finance_entries.category else excluded.category end,
          kind = excluded.kind
    returning (xmax = 0) as added
  )
  select
    (select count(*) filter (where added) from upserted),
    (select count(*) filter (where not added) from upserted),
    (select count(*) from linked)
  into v_added, v_updated, v_linked;

  if v_linked <> (select count(*) from jsonb_array_elements(p_rows) x where x ->> 'link' is not null) then
    raise exception 'An entry to link was changed or removed. Open the import again.' using errcode = '40001';
  end if;

  delete from public.finance_entries
  where herd_id = p_herd_id and source_feed = p_feed and id = any (coalesce(p_remove, '{}'));
  get diagnostics v_removed = row_count;

  insert into public.finance_import_categories (herd_id, feed, source_category, kind, category)
  select p_herd_id, p_feed, c.source_category, c.kind, c.category
  from jsonb_to_recordset(coalesce(p_categories, '[]')) as c(source_category text, kind public.finance_kind, category text)
  on conflict (herd_id, feed, source_category, kind) do update set category = excluded.category;

  insert into public.finance_imports (herd_id, feed, version, changed_at, added, updated, linked, removed)
  values (p_herd_id, p_feed, p_version, p_changed_at, v_added, v_updated, v_linked, v_removed)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.import_finance_snapshot(uuid, text, bigint, timestamptz, jsonb, uuid[], jsonb) from anon, public;
grant execute on function public.import_finance_snapshot(uuid, text, bigint, timestamptz, jsonb, uuid[], jsonb) to authenticated;
