// Importing a Money Manager export into Finances (docs/adr/0002): reading the
// file, and working out what an import would add, change, link and remove.
// Money Manager's Feed format is described in its docs/feed-format.md.
import { parseDate } from './dates'
import { CATEGORIES, type FinanceEntry, type FinanceKind } from './finances'

export interface SnapshotLine {
  category: string
  amount: string
}

export interface SnapshotTransaction {
  id: string
  date: string
  amount: string
  currency: string | null
  payee: string
  lines: SnapshotLine[]
}

export interface Snapshot {
  format: 1
  feed: string
  version: number
  changed_at: string
  since: string
  categories: { id: string; name: string }[]
  transactions: SnapshotTransaction[]
}

const FEED_ID = /^[A-Za-z0-9_-]{22}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const AMOUNT = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/
/** The most one entry can hold, as the database allows. */
const MAX_CENTS = 100_000_000

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isString = (v: unknown): v is string => typeof v === 'string'

/**
 * Reads an export file. Checks it against format 1's rules, ignoring fields it
 * doesn't know, and says what's wrong in words an owner can act on.
 */
export function parseSnapshot(text: string): { snapshot: Snapshot } | { error: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { error: "This isn't a Money Manager export: it isn't JSON." }
  }
  if (!isObject(data) || !('format' in data) || !('transactions' in data)) {
    return { error: "This isn't a Money Manager export." }
  }
  if (data.format !== 1) {
    return { error: 'This export is from a newer Money Manager. Update Milk Manager to import it.' }
  }
  const bad = (what: string) => ({ error: `This export is damaged: ${what}.` })
  const { feed, version, changed_at, since, categories, transactions } = data
  if (!isString(feed) || !FEED_ID.test(feed)) return bad('its feed id is missing')
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) return bad('its version is missing')
  if (!isString(changed_at) || Number.isNaN(Date.parse(changed_at))) return bad('its date is missing')
  if (!isString(since) || !DATE.test(since)) return bad('its start date is missing')
  if (!Array.isArray(categories) || !categories.length) return bad('it lists no Categories')
  for (const c of categories) {
    if (!isObject(c) || !isString(c.id) || !c.id || !isString(c.name) || !c.name) return bad('a Category is incomplete')
  }
  if (!Array.isArray(transactions)) return bad('it has no Transactions')
  for (const t of transactions) {
    if (
      !isObject(t) ||
      !isString(t.id) ||
      !t.id ||
      !isString(t.date) ||
      !DATE.test(t.date) ||
      !isString(t.amount) ||
      !AMOUNT.test(t.amount) ||
      !(t.currency === null || (isString(t.currency) && /^[A-Z]{3}$/.test(t.currency))) ||
      !isString(t.payee) ||
      !Array.isArray(t.lines) ||
      !t.lines.length
    ) {
      return bad(`a Transaction${isObject(t) && isString(t.id) ? ` (${t.id})` : ''} is incomplete`)
    }
    for (const l of t.lines) {
      if (!isObject(l) || !isString(l.category) || !l.category || !isString(l.amount) || !AMOUNT.test(l.amount)) {
        return bad(`a line of Transaction ${t.id} is incomplete`)
      }
    }
  }
  return {
    snapshot: {
      format: 1,
      feed,
      version,
      changed_at,
      since,
      categories: (categories as { id: string; name: string }[]).map(({ id, name }) => ({ id, name })),
      transactions: (transactions as SnapshotTransaction[]).map((t) => ({
        id: t.id,
        date: t.date,
        amount: t.amount,
        currency: t.currency,
        payee: t.payee,
        lines: t.lines.map(({ category, amount }) => ({ category, amount })),
      })),
    },
  }
}

/**
 * A two-decimal amount as signed cents, exactly, never through a float.
 * Null for any other number of decimals, which a dollar amount can't have.
 */
export function amountToCents(amount: string): number | null {
  const m = /^(-?)(0|[1-9][0-9]*)\.([0-9]{2})$/.exec(amount)
  if (!m) return null
  const cents = Number(m[2]) * 100 + Number(m[3])
  if (!Number.isSafeInteger(cents)) return null
  return m[1] && cents ? -cents : cents
}

/** Where a line goes when its Money Manager Category has no choice yet. */
export const defaultCategory = (kind: FinanceKind) => (kind === 'income' ? 'other_income' : 'other_expense')

/** The remembered choices, keyed by `${source category}|${kind}`. */
export type CategoryChoices = Map<string, string>
export const choiceKey = (sourceCategory: string, kind: FinanceKind) => `${sourceCategory}|${kind}`

export function chosenCategory(choices: CategoryChoices, sourceCategory: string, kind: FinanceKind): string {
  const c = choices.get(choiceKey(sourceCategory, kind))
  return c && c in CATEGORIES[kind] ? c : defaultCategory(kind)
}

/** One line of the export as it would be saved. */
export interface ImportLine {
  key: string
  transaction: string
  sourceCategory: string
  sourceName: string
  kind: FinanceKind
  occurred_on: string
  amount_cents: number
  party: string | null
}

export interface NewLine extends ImportLine {
  /** A hand-typed entry that's probably the same purchase. */
  match?: FinanceEntry
}

export interface ChangedLine extends ImportLine {
  entry: FinanceEntry
}

export interface SkippedLine {
  transaction: string
  payee: string
  date: string
  reason: string
}

export interface ImportPlan {
  snapshot: Snapshot
  added: NewLine[]
  changed: ChangedLine[]
  unchanged: number
  removed: FinanceEntry[]
  skipped: SkippedLine[]
  /** The same version as the last import of this feed: nothing should differ. */
  sameVersion: boolean
  /** The herd has imported a different feed before, which may mean everything is about to be added twice. */
  otherFeed: boolean
}

export const lineKey = (feed: string, transaction: string, sourceCategory: string) =>
  `${feed}|${transaction}|${sourceCategory}`

const DAY = 86_400_000
const daysApart = (a: string, b: string) => Math.abs(parseDate(a).getTime() - parseDate(b).getTime()) / DAY

/**
 * Works out what importing `snapshot` would do to `entries` (all of the herd's
 * finance entries). `lastVersions` is the highest version imported from each
 * feed. Returns an error when the export is older than the last one imported.
 */
export function planImport(
  snapshot: Snapshot,
  entries: FinanceEntry[],
  lastVersions: Map<string, number>,
): ImportPlan | { error: string } {
  const last = lastVersions.get(snapshot.feed)
  if (last !== undefined && snapshot.version < last) {
    return { error: 'This export is older than the one already imported. Export again from Money Manager.' }
  }

  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]))
  const imported = new Map(
    entries
      .filter((e) => e.source_feed === snapshot.feed)
      .map((e) => [lineKey(e.source_feed!, e.source_transaction!, e.source_category!), e]),
  )

  const lines: ImportLine[] = []
  const skipped: SkippedLine[] = []
  for (const t of snapshot.transactions) {
    const skip = (reason: string) => skipped.push({ transaction: t.id, payee: t.payee, date: t.date, reason })
    if (t.currency !== null && t.currency !== 'USD') {
      skip(`In ${t.currency}, not dollars`)
      continue
    }
    for (const l of t.lines) {
      // A line in a Category the export doesn't list isn't shared; leave it out.
      if (!names.has(l.category)) continue
      const cents = amountToCents(l.amount)
      if (cents === null) skip(`Amount ${l.amount} isn't in dollars and cents`)
      else if (cents === 0) skip('Zero amount')
      else if (Math.abs(cents) > MAX_CENTS) skip('Over $1,000,000')
      else {
        lines.push({
          key: lineKey(snapshot.feed, t.id, l.category),
          transaction: t.id,
          sourceCategory: l.category,
          sourceName: names.get(l.category)!,
          kind: cents < 0 ? 'expense' : 'income',
          occurred_on: t.date,
          amount_cents: Math.abs(cents),
          party: t.payee.trim().slice(0, 100) || null,
        })
      }
    }
  }

  const present = new Set(lines.map((l) => l.key))
  const added: NewLine[] = []
  const changed: ChangedLine[] = []
  let unchanged = 0
  for (const line of lines) {
    const entry = imported.get(line.key)
    if (!entry) added.push({ ...line })
    else if (
      entry.occurred_on !== line.occurred_on ||
      entry.amount_cents !== line.amount_cents ||
      entry.kind !== line.kind ||
      entry.party !== line.party
    )
      changed.push({ ...line, entry })
    else unchanged++
  }

  // Only a line that should still be there counts as removed: not one whose
  // Category stopped being exported, or that's now before the start date.
  const removed = [...imported.values()].filter(
    (e) =>
      !present.has(lineKey(e.source_feed!, e.source_transaction!, e.source_category!)) &&
      names.has(e.source_category!) &&
      e.occurred_on >= snapshot.since,
  )

  // Hand-typed entries that are probably the same purchase: same kind and
  // amount, within 3 days. Each is offered for one line at most, the closest.
  const handTyped = entries.filter((e) => !e.source_feed && !e.sale_id && !e.reservation_id)
  const claimed = new Set<string>()
  for (const line of added) {
    const match = handTyped
      .filter(
        (e) =>
          !claimed.has(e.id) &&
          e.kind === line.kind &&
          e.amount_cents === line.amount_cents &&
          daysApart(e.occurred_on, line.occurred_on) <= 3,
      )
      .sort((a, b) => daysApart(a.occurred_on, line.occurred_on) - daysApart(b.occurred_on, line.occurred_on))[0]
    if (match) {
      line.match = match
      claimed.add(match.id)
    }
  }

  return {
    snapshot,
    added,
    changed,
    unchanged,
    removed,
    skipped,
    sameVersion: last === snapshot.version,
    otherFeed: last === undefined && lastVersions.size > 0,
  }
}

export interface ImportRow {
  transaction: string
  source_category: string
  kind: FinanceKind
  category: string
  occurred_on: string
  amount_cents: number
  party: string | null
  link?: string
}

/**
 * What to send to import_finance_snapshot. `categoryOf` gives each new line's
 * category; `linkTo` the hand-typed entry a new line replaces, if the owner
 * accepted the match; `remove` the removed entries the owner left ticked.
 */
export function importPayload(
  plan: ImportPlan,
  categoryOf: (line: ImportLine) => string,
  linkTo: (line: NewLine) => string | undefined,
  remove: (entry: FinanceEntry) => boolean,
) {
  const row = (line: ImportLine): ImportRow => ({
    transaction: line.transaction,
    source_category: line.sourceCategory,
    kind: line.kind,
    category: categoryOf(line),
    occurred_on: line.occurred_on,
    amount_cents: line.amount_cents,
    party: line.party,
  })
  return {
    rows: [
      ...plan.added.map((l) => {
        const link = linkTo(l)
        return link ? { ...row(l), link } : row(l)
      }),
      ...plan.changed.map(row),
    ],
    remove: plan.removed.filter(remove).map((e) => e.id),
  }
}
