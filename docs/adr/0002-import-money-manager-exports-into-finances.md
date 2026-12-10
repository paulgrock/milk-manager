# Farm Transactions come in from a Money Manager export, and Money Manager stays their source

Status: proposed (2026-12-09).

The farm's bank Transactions live in Money Manager, under its Farm Categories. An owner exports them there as a JSON file in Money Manager's Feed format (`format: 1`, the decrypted snapshot described in Money Manager's `docs/feed-format.md`) and imports it on the Finances page. Each line of each Transaction becomes an ordinary finance entry, so the yearly totals, the category and month cards and the CSV export count it like any other. Money Manager stays the source of a Transaction's date, amount and payee. Milk Manager owns what only it knows: the category, the goat, the description and the notes.

## How it works

- **Owners only, online only.** Import is a button beside CSV, Income and Expense. It reads the file in the browser and shows a preview. Nothing is saved until the owner confirms.
- **One entry per line.** A Transaction with lines in Farm and Farm Equipment becomes two entries, so each can have its own category. An entry is identified by the export's `feed`, the Transaction's `id` and the line's Category id.
- **Sign, amount and payee.** A negative line is an expense and a positive one is income. A zero line is skipped, since an entry's amount must be at least a cent. Amounts go from the decimal string straight to cents, never through a float. Only `USD` or a `null` currency is imported; any other currency is listed as skipped. The payee goes in Paid to / from. `account` is ignored.
- **Categories.** For each Money Manager Category, the owner picks the expense category and the income category its lines go to. Those choices are remembered for the next import, and any single row can be changed in the preview.
- **Importing again.** Each export is a complete snapshot, so importing a newer one brings Finances in line with it:
  - A new line is added.
  - A line whose date, amount or sign changed is updated. Its category, goat, description and notes stay as the owner left them.
  - A line missing from the new file is listed as removed in Money Manager, ticked for deletion by default. That applies only when its Category is still in `categories` and its date is on or after `since`. A line missing because its Category stopped being exported, or because `since` moved later, is left alone.
  - A file whose `version` is lower than the last one imported from that `feed` is refused, and so is a file whose `format` isn't `1`.
- **Duplicates of manual entries.** For each new line, the preview looks for an entry typed in by hand of the same kind and amount, dated within 3 days. If there is one, it offers "Same as …". Accepting links that entry to the Transaction instead of adding another.
- **Imported entries are locked where Money Manager owns them**, as entries from Adoptions are. Date, amount and kind are read-only, with "From Money Manager; change it there", and there's no Delete. Category, goat, description and notes can be edited.
- **The whole import is applied at once** by one database function. It checks that the caller owns the herd and that the version went up, so a half-finished import never happens. Each import is logged with its `feed`, `version` and `changed_at`. The page shows the last one: "Last imported from Money Manager Dec 8 · data as of Dec 2".

## Considered options

- **A live Feed, encrypted and read from Money Manager's server** (Money Manager's ADR 0011). Dropped for now. It needs pairing, a public endpoint, CORS and a security review on Money Manager's side. A file uses the same format, so a Feed can replace the file later without changing how Milk Manager imports.
- **One entry per Transaction.** Rejected. A Transaction split between Farm and Farm Equipment would get one Milk Manager category, and a re-split in Money Manager would be harder to follow.
- **A separate table of bank Transactions, matched to entries by hand.** Rejected. Every Transaction would have to be dealt with twice, and the totals would have to read two tables.
- **Import only new Transactions, never update or remove.** Rejected. A Transaction re-split, corrected or moved out of Farm in Money Manager would stay wrong in Milk Manager.
- **Let owners delete or re-amount imported entries.** Rejected. The next import would bring them back. The fix belongs in Money Manager.

## Consequences

- **Money Manager's export must keep the same `feed` for the same export, and its `version` must only go up.** If each export had a new `feed`, every import would add everything again.
- **Finances are only as current as the last import.** Nothing arrives on its own.
- **Bank data now sits in Supabase.** Payees, dates and amounts of the farm's Transactions are stored there, readable by the herd's owners, as typed-in entries already are.
- **Entries from both sources share the totals.** A purchase typed in by hand and then imported is counted twice unless the owner accepts the "Same as …" match.
