import { describe, expect, it } from 'vitest'
import type { FinanceEntry } from './finances'
import {
  amountToCents,
  chosenCategory,
  choiceKey,
  importPayload,
  parseSnapshot,
  planImport,
  type ImportPlan,
  type Snapshot,
} from './financeImport'

const FEED = 'pX2mQw8LkT0aR4vN1cY7bA'

const snapshot = (over: Partial<Snapshot> = {}): Snapshot => ({
  format: 1,
  feed: FEED,
  version: 10,
  changed_at: '2026-12-02T14:05:11Z',
  since: '2026-01-01',
  categories: [
    { id: '12', name: 'Farm' },
    { id: '31', name: 'Farm Equipment' },
  ],
  transactions: [
    {
      id: 't1',
      date: '2026-11-28',
      amount: '-349.99',
      currency: 'USD',
      payee: 'Tractor Supply',
      lines: [
        { category: '12', amount: '-300.00' },
        { category: '31', amount: '-49.99' },
      ],
    },
    {
      id: 't2',
      date: '2026-11-29',
      amount: '12.50',
      currency: null,
      payee: 'Refund',
      lines: [{ category: '12', amount: '12.50' }],
    },
  ],
  ...over,
})

const entry = (over: Partial<FinanceEntry>): FinanceEntry => ({
  id: crypto.randomUUID(),
  herd_id: 'h',
  kind: 'expense',
  category: 'feed',
  occurred_on: '2026-11-28',
  amount_cents: 30000,
  description: null,
  party: 'Tractor Supply',
  reservation_id: null,
  sale_id: null,
  goat_id: null,
  breeding_id: null,
  notes: null,
  created_by: null,
  created_at: '',
  source_feed: null,
  source_transaction: null,
  source_category: null,
  ...over,
})

const imported = (transaction: string, category: string, over: Partial<FinanceEntry> = {}) =>
  entry({ source_feed: FEED, source_transaction: transaction, source_category: category, ...over })

const plan = (s: Snapshot, entries: FinanceEntry[] = [], last = new Map<string, number>()) => {
  const p = planImport(s, entries, last)
  if ('error' in p) throw new Error(p.error)
  return p
}

describe('reading an export', () => {
  it('reads a format 1 export and drops fields it does not know', () => {
    const s = snapshot()
    const text = JSON.stringify({ ...s, extra: true, transactions: [{ ...s.transactions[0], account: 'Joint' }] })
    const read = parseSnapshot(text)
    expect('snapshot' in read && read.snapshot.transactions[0]).toEqual(s.transactions[0])
  })

  it('refuses what it cannot trust', () => {
    expect(parseSnapshot('not json')).toEqual({ error: "This isn't a Money Manager export: it isn't JSON." })
    expect(parseSnapshot('{"hello": 1}')).toEqual({ error: "This isn't a Money Manager export." })
    expect(parseSnapshot(JSON.stringify({ ...snapshot(), format: 2 }))).toEqual({
      error: 'This export is from a newer Money Manager. Update Milk Manager to import it.',
    })
    expect(parseSnapshot(JSON.stringify({ ...snapshot(), feed: 'short' }))).toHaveProperty('error')
    expect(parseSnapshot(JSON.stringify({ ...snapshot(), categories: [] }))).toHaveProperty('error')
    const noLines = snapshot({ transactions: [{ ...snapshot().transactions[0]!, lines: [] }] })
    expect(parseSnapshot(JSON.stringify(noLines))).toEqual({
      error: 'This export is damaged: a Transaction (t1) is incomplete.',
    })
    const badAmount = snapshot({ transactions: [{ ...snapshot().transactions[0]!, amount: '1e5' }] })
    expect(parseSnapshot(JSON.stringify(badAmount))).toHaveProperty('error')
  })
})

describe('amounts', () => {
  it('turns two-decimal strings into signed cents exactly', () => {
    expect(amountToCents('-300.00')).toBe(-30000)
    expect(amountToCents('0.29')).toBe(29)
    expect(amountToCents('1234567.89')).toBe(123456789)
    expect(amountToCents('0.00')).toBe(0)
    expect(amountToCents('-0.00')).toBe(0)
  })

  it('refuses anything that is not dollars and cents', () => {
    expect(amountToCents('300')).toBeNull()
    expect(amountToCents('300.5')).toBeNull()
    expect(amountToCents('300.505')).toBeNull()
  })
})

describe('planning an import', () => {
  it('adds one entry per line, with the sign as the kind', () => {
    const p = plan(snapshot())
    expect(p.added.map((l) => [l.transaction, l.sourceName, l.kind, l.amount_cents, l.party])).toEqual([
      ['t1', 'Farm', 'expense', 30000, 'Tractor Supply'],
      ['t1', 'Farm Equipment', 'expense', 4999, 'Tractor Supply'],
      ['t2', 'Farm', 'income', 1250, 'Refund'],
    ])
    expect(p.changed).toEqual([])
    expect(p.removed).toEqual([])
  })

  it('skips zero lines, other currencies and amounts too big for an entry', () => {
    const s = snapshot({
      transactions: [
        {
          id: 'z',
          date: '2026-11-01',
          amount: '0.00',
          currency: 'USD',
          payee: 'Void',
          lines: [{ category: '12', amount: '0.00' }],
        },
        {
          id: 'c',
          date: '2026-11-02',
          amount: '-10.00',
          currency: 'CAD',
          payee: 'Border',
          lines: [{ category: '12', amount: '-10.00' }],
        },
        {
          id: 'b',
          date: '2026-11-03',
          amount: '-1000000.01',
          currency: 'USD',
          payee: 'Barn',
          lines: [{ category: '12', amount: '-1000000.01' }],
        },
      ],
    })
    expect(plan(s).skipped.map((l) => [l.transaction, l.reason])).toEqual([
      ['z', 'Zero amount'],
      ['c', 'In CAD, not dollars'],
      ['b', 'Over $1,000,000'],
    ])
    expect(plan(s).added).toEqual([])
  })

  it('updates lines whose date, amount, sign or payee changed, and counts the rest as unchanged', () => {
    const p = plan(snapshot(), [
      imported('t1', '12', { amount_cents: 29000 }),
      imported('t1', '31', { amount_cents: 4999, category: 'equipment' }),
      imported('t2', '12', { kind: 'expense', amount_cents: 1250, party: 'Refund', occurred_on: '2026-11-29' }),
    ])
    expect(p.changed.map((l) => [l.transaction, l.sourceCategory, l.amount_cents, l.kind])).toEqual([
      ['t1', '12', 30000, 'expense'],
      ['t2', '12', 1250, 'income'],
    ])
    expect(p.unchanged).toBe(1)
    expect(p.added).toEqual([])
  })

  it('removes only lines that should still be there', () => {
    const gone = imported('t9', '12', { occurred_on: '2026-06-01' })
    const unshared = imported('t8', '99', { occurred_on: '2026-06-01' })
    const beforeStart = imported('t7', '12', { occurred_on: '2025-12-31' })
    const otherFeed = entry({ source_feed: 'AAAAAAAAAAAAAAAAAAAAAA', source_transaction: 't6', source_category: '12' })
    expect(plan(snapshot(), [gone, unshared, beforeStart, otherFeed]).removed).toEqual([gone])
  })

  it('offers the closest hand-typed entry of the same kind and amount within 3 days, once', () => {
    const near = entry({ occurred_on: '2026-11-27', party: 'Co-op' })
    const nearer = entry({ occurred_on: '2026-11-28', party: 'TSC' })
    const far = entry({ occurred_on: '2026-11-20' })
    const sale = entry({ occurred_on: '2026-11-28', sale_id: 's' })
    const p = plan(snapshot(), [near, nearer, far, sale])
    expect(p.added[0]!.match).toBe(nearer)
    expect(p.added.filter((l) => l.match)).toHaveLength(1)
  })

  it('refuses an older export, and notices the same one or a different feed', () => {
    expect(planImport(snapshot(), [], new Map([[FEED, 11]]))).toHaveProperty('error')
    expect(plan(snapshot(), [], new Map([[FEED, 10]])).sameVersion).toBe(true)
    expect(plan(snapshot(), [], new Map([['AAAAAAAAAAAAAAAAAAAAAA', 3]])).otherFeed).toBe(true)
    expect(plan(snapshot(), [], new Map([[FEED, 9]])).otherFeed).toBe(false)
  })
})

describe('categories', () => {
  it('uses a remembered choice that still exists, else Other', () => {
    const choices = new Map([
      [choiceKey('12', 'expense'), 'feed'],
      [choiceKey('31', 'expense'), 'gone_category'],
    ])
    expect(chosenCategory(choices, '12', 'expense')).toBe('feed')
    expect(chosenCategory(choices, '31', 'expense')).toBe('other_expense')
    expect(chosenCategory(choices, '12', 'income')).toBe('other_income')
  })
})

describe('the payload', () => {
  it('sends new and changed lines, links accepted matches and removes only what stays ticked', () => {
    const typed = entry({ occurred_on: '2026-11-28' })
    const gone = imported('t9', '12', { occurred_on: '2026-06-01' })
    const kept = imported('t5', '12', { occurred_on: '2026-06-02' })
    const p: ImportPlan = plan(snapshot(), [
      typed,
      gone,
      kept,
      imported('t2', '12', { kind: 'expense', amount_cents: 1250 }),
    ])
    const payload = importPayload(
      p,
      (l) => (l.kind === 'income' ? 'other_income' : 'feed'),
      (l) => l.match?.id,
      (e) => e !== kept,
    )
    expect(payload.rows).toEqual([
      {
        transaction: 't1',
        source_category: '12',
        kind: 'expense',
        category: 'feed',
        occurred_on: '2026-11-28',
        amount_cents: 30000,
        party: 'Tractor Supply',
        link: typed.id,
      },
      {
        transaction: 't1',
        source_category: '31',
        kind: 'expense',
        category: 'feed',
        occurred_on: '2026-11-28',
        amount_cents: 4999,
        party: 'Tractor Supply',
      },
      {
        transaction: 't2',
        source_category: '12',
        kind: 'income',
        category: 'other_income',
        occurred_on: '2026-11-29',
        amount_cents: 1250,
        party: 'Refund',
      },
    ])
    expect(payload.remove).toEqual([gone.id])
  })
})
