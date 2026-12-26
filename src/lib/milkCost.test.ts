import { describe, expect, it } from 'vitest'
import { last12Months, milkCost, milkCountedFrom, yearPeriod, type MilkMonth } from './milkCost'

const GALLON_G = 8.6 * 453.59237
const month = (month: string, gallons: number, first = month): MilkMonth => ({
  month,
  total_g: Math.round(gallons * GALLON_G),
  first_milked_on: first,
})
const expense = (occurred_on: string, category: string, dollars: number) => ({
  kind: 'expense' as const,
  category,
  occurred_on,
  amount_cents: dollars * 100,
})

const today = '2026-12-25'
const year = yearPeriod(2026, today)

describe('periods', () => {
  it('ends the current year today and an earlier year on its last day', () => {
    expect(year).toEqual({ from: '2026-01-01', to: '2026-12-25' })
    expect(yearPeriod(2025, today)).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })

  it('covers this month and the 11 before it', () => {
    expect(last12Months(today)).toEqual({ from: '2026-01-01', to: today })
    expect(last12Months('2027-03-31')).toEqual({ from: '2026-04-01', to: '2027-03-31' })
  })
})

describe('milkCountedFrom', () => {
  it('is the first whole month of records', () => {
    expect(milkCountedFrom([])).toBeNull()
    expect(milkCountedFrom([month('2026-11-01', 5), month('2026-10-01', 2, '2026-10-21')])).toBe('2026-11-01')
    expect(milkCountedFrom([month('2026-10-01', 5)])).toBe('2026-10-01')
  })
})

describe('milkCost', () => {
  it('adds up feed and running costs, and lists equipment and cheese and soap supplies apart', () => {
    const cost = milkCost(
      [
        expense('2026-02-01', 'feed', 300),
        expense('2026-02-10', 'minerals', 50),
        expense('2026-03-01', 'vet', 100),
        expense('2026-03-05', 'equipment', 2000),
        expense('2026-03-06', 'making_supplies', 80),
        { ...expense('2026-03-07', 'milk', 500), kind: 'income' as const },
        expense('2025-12-31', 'feed', 999),
      ],
      [month('2025-06-01', 40), month('2026-02-01', 60), month('2026-03-01', 40)],
      year,
      today,
    )!
    expect(cost.gallons).toBeCloseTo(100, 3)
    expect(cost).toMatchObject({ from: '2026-01-01', startedLate: false, feedCents: 35000, runningCents: 45000 })
    expect(cost.lines.map((l) => l.category)).toEqual(['feed', 'vet', 'minerals'])
    expect(cost.leftOut).toEqual([
      { category: 'equipment', cents: 200000 },
      { category: 'making_supplies', cents: 8000 },
    ])
  })

  it('counts from the first whole month of milk, leaving out earlier costs and milk', () => {
    const cost = milkCost(
      [expense('2026-03-01', 'feed', 5000), expense('2026-10-25', 'feed', 70), expense('2026-11-02', 'feed', 90)],
      [month('2026-10-01', 9, '2026-10-21'), month('2026-11-01', 20), month('2026-12-01', 10)],
      year,
      today,
    )!
    expect(cost).toMatchObject({ from: '2026-11-01', startedLate: true, runningCents: 9000 })
    expect(cost.gallons).toBeCloseTo(30, 3)
  })

  it('counts costs in later dry months', () => {
    const cost = milkCost(
      [expense('2026-01-15', 'feed', 200), expense('2026-06-15', 'feed', 100)],
      [month('2025-06-01', 40), month('2026-06-01', 50)],
      year,
      today,
    )!
    expect(cost.runningCents).toBe(30000)
  })

  it('has nothing to show without milk, without running costs, or in the first weeks of records', () => {
    const feed = [expense('2026-12-05', 'feed', 100)]
    expect(milkCost(feed, [], year, today)).toBeNull()
    expect(milkCost(feed, [month('2025-06-01', 40)], year, today)).toBeNull()
    expect(milkCost([], [month('2026-06-01', 40)], year, today)).toBeNull()
    expect(milkCost([expense('2026-07-01', 'equipment', 9)], [month('2026-06-01', 40)], year, today)).toBeNull()
    expect(milkCost(feed, [month('2026-12-01', 40)], year, today)).toBeNull()
    // A year that ended before the milk records began.
    expect(
      milkCost([expense('2025-05-01', 'feed', 9)], [month('2026-06-01', 40)], yearPeriod(2025, today), today),
    ).toBeNull()
  })
})
