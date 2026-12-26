// What a gallon of the herd's milk costs to produce: expenses ÷ milk weights.
import type { Database } from './database.types'
import { LB_PER_GALLON } from './cheese'
import { addMonths, toISODate } from './dates'
import type { FinanceEntry } from './finances'
import { fromGrams } from './milk'

type MonthRow = Database['public']['Views']['milk_month_totals']['Row']
/** The herd's milk in one month; `month` is its first day. */
export type MilkMonth = { [K in 'month' | 'total_g' | 'first_milked_on']: NonNullable<MonthRow[K]> }

const FEED_CATEGORIES = ['feed', 'minerals']
/** Not running costs of the milk: one-off purchases, and what goes into cheese and soap. */
const LEFT_OUT = ['equipment', 'making_supplies']

export interface CostLine {
  category: string
  cents: number
}

export interface MilkCost {
  /** First day counted. */
  from: string
  /** The period began before the herd's milk records did, so counting starts later. */
  startedLate: boolean
  gallons: number
  feedCents: number
  runningCents: number
  /** Running costs, largest first. */
  lines: CostLine[]
  /** Expenses in the period that aren't in the running cost. */
  leftOut: CostLine[]
}

const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`

/**
 * The first whole month of milk records. Expenses from before it are left
 * out: they'd be spread over milk nobody wrote down.
 */
export function milkCountedFrom(months: MilkMonth[]): string | null {
  if (!months.length) return null
  const first = months.map((m) => m.first_milked_on).sort()[0]!
  return first === monthStart(first) ? first : addMonths(monthStart(first), 1)
}

/** This month and the 11 before it: milk is totaled by whole months. */
export function last12Months(today: string): { from: string; to: string } {
  return { from: addMonths(monthStart(today), -11), to: today }
}

export function yearPeriod(year: number, today: string): { from: string; to: string } {
  const end = toISODate(new Date(year, 11, 31))
  return { from: `${year}-01-01`, to: end < today ? end : today }
}

/**
 * Null when there's nothing fair to show: no milk or no costs in the period,
 * or the herd's first whole month of milk records isn't over yet.
 */
export function milkCost(
  entries: Pick<FinanceEntry, 'kind' | 'category' | 'occurred_on' | 'amount_cents'>[],
  months: MilkMonth[],
  period: { from: string; to: string },
  today: string,
): MilkCost | null {
  const countedFrom = milkCountedFrom(months)
  if (!countedFrom || addMonths(countedFrom, 1) > today) return null
  const startedLate = countedFrom > period.from
  const from = startedLate ? countedFrom : period.from

  const grams = months.filter((m) => m.month >= from && m.month <= period.to).reduce((sum, m) => sum + m.total_g, 0)
  const byCategory = new Map<string, number>()
  for (const e of entries) {
    if (e.kind !== 'expense' || e.occurred_on < from || e.occurred_on > period.to) continue
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount_cents)
  }
  const all = [...byCategory].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents)
  const lines = all.filter((l) => !LEFT_OUT.includes(l.category))
  if (!grams || !lines.length) return null

  const sum = (list: CostLine[]) => list.reduce((total, l) => total + l.cents, 0)
  return {
    from,
    startedLate,
    gallons: fromGrams(grams, 'lb') / LB_PER_GALLON,
    feedCents: sum(lines.filter((l) => FEED_CATEGORIES.includes(l.category))),
    runningCents: sum(lines),
    lines,
    leftOut: all.filter((l) => LEFT_OUT.includes(l.category)),
  }
}
