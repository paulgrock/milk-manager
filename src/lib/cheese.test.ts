import { describe, expect, it } from 'vitest'
import {
  averageYield,
  cheeseValueSummary,
  type CheeseMake,
  type CheeseType,
  estimatedWeightOz,
  makeWeight,
  parseOunces,
  weightLabel,
  agingLabel,
  isReadySoon,
  milkLabel,
  makeStatus,
  monthlyTotals,
  parseGallons,
  readyDate,
  readyLabel,
} from './cheese'

describe('readyDate', () => {
  it('adds the aging time in days', () => {
    expect(readyDate('2026-10-30', 21)).toBe('2026-11-20')
    expect(readyDate('2026-10-30', 60)).toBe('2026-12-29')
  })
  it('fresh cheese is ready the day it is made', () => {
    expect(readyDate('2026-10-30', 0)).toBe('2026-10-30')
  })
})

describe('agingLabel', () => {
  it('reads as fresh or a number of days', () => {
    expect(agingLabel(0)).toBe('fresh')
    expect(agingLabel(1)).toBe('1 day')
    expect(agingLabel(45)).toBe('45 days')
  })
})

describe('makeStatus', () => {
  const today = '2026-10-30'
  it('is aging until the ready date, then ready', () => {
    expect(makeStatus({ made_on: '2026-10-01', ready_on: '2026-12-30', finished_on: null }, today)).toBe('aging')
    expect(makeStatus({ made_on: '2026-10-01', ready_on: today, finished_on: null }, today)).toBe('ready')
    expect(makeStatus({ made_on: '2026-07-01', ready_on: '2026-09-01', finished_on: null }, today)).toBe('ready')
  })
  it('cheese ready the day it is made is fresh, not ready', () => {
    expect(makeStatus({ made_on: today, ready_on: today, finished_on: null }, today)).toBe('fresh')
    expect(makeStatus({ made_on: '2026-10-20', ready_on: '2026-10-20', finished_on: null }, today)).toBe('fresh')
  })
  it('a finished make stays finished, ready or not', () => {
    expect(makeStatus({ made_on: '2026-10-01', ready_on: '2026-12-30', finished_on: '2026-10-30' }, today)).toBe(
      'finished',
    )
    expect(makeStatus({ made_on: today, ready_on: today, finished_on: today }, today)).toBe('finished')
  })
})

describe('monthlyTotals', () => {
  it('adds up each month, newest first, with a rough pounds of milk', () => {
    const totals = monthlyTotals([
      { made_on: '2026-09-12', milk_gallons: 2 },
      { made_on: '2026-10-02', milk_gallons: 3 },
      { made_on: '2026-10-20', milk_gallons: 2.5 },
      { made_on: '2026-10-25', milk_gallons: null },
    ])
    expect(totals.map((t) => t.month)).toEqual(['2026-10', '2026-09'])
    expect(totals[0]).toMatchObject({ makes: 3, gallons: 5.5 })
    expect(totals[0]!.milkLb).toBeCloseTo(47.3, 1)
  })
})

describe('parseGallons', () => {
  it('reads gallons, blank as none', () => {
    expect(parseGallons('2.5')).toEqual({ ok: true, value: 2.5 })
    expect(parseGallons('2,5')).toEqual({ ok: true, value: 2.5 })
    expect(parseGallons('  ')).toEqual({ ok: true, value: null })
  })
  it('rejects anything else', () => {
    expect(parseGallons('two').ok).toBe(false)
    expect(parseGallons('0').ok).toBe(false)
  })
})

describe('isReadySoon', () => {
  const today = '2026-11-09'
  const make = (made_on: string, ready_on: string, finished_on: string | null = null) => ({
    made_on,
    ready_on,
    finished_on,
  })
  it('is coming ready today or in the next week', () => {
    expect(isReadySoon(make('2026-08-01', today), today)).toBe(true)
    expect(isReadySoon(make('2026-08-01', '2026-11-16'), today)).toBe(true)
    expect(isReadySoon(make('2026-08-01', '2026-11-17'), today)).toBe(false)
  })
  it('leaves out makes already ready, and ones just made that are a long way off', () => {
    expect(isReadySoon(make('2026-08-01', '2026-11-08'), today)).toBe(false)
    expect(isReadySoon(make('2026-11-08', '2027-03-01'), today)).toBe(false)
  })
  it('never lists fresh cheese', () => {
    expect(isReadySoon(make(today, today), today)).toBe(false)
  })
  it('never lists a finished make', () => {
    expect(isReadySoon(make('2026-08-01', '2026-11-10', '2026-11-09'), today)).toBe(false)
  })
})

describe('readyLabel', () => {
  const today = '2026-11-09'
  const made_on = '2026-09-01'
  it('counts down, then says since when', () => {
    expect(readyLabel({ made_on, ready_on: '2026-11-12', finished_on: null }, today)).toBe('Ready in 3 days')
    expect(readyLabel({ made_on, ready_on: today, finished_on: null }, today)).toBe('Ready today')
    expect(readyLabel({ made_on, ready_on: '2026-11-01', finished_on: null }, today)).toMatch(/^Ready since /)
    expect(readyLabel({ made_on, ready_on: '2026-11-01', finished_on: '2026-11-05' }, today)).toMatch(/^Finished /)
  })
  it('fresh cheese just says fresh', () => {
    expect(readyLabel({ made_on: today, ready_on: today, finished_on: null }, today)).toBe('Fresh')
  })
})

describe('milkLabel', () => {
  it('gives the gallons, with raw or pasteurized when noted', () => {
    expect(milkLabel({ milk_gallons: 4, milk_treatment: 'raw' })).toBe('4 gal (raw)')
    expect(milkLabel({ milk_gallons: 2.5, milk_treatment: 'pasteurized' })).toBe('2.5 gal (pasteurized)')
    expect(milkLabel({ milk_gallons: 4, milk_treatment: null })).toBe('4 gal')
    expect(milkLabel({ milk_gallons: null, milk_treatment: 'raw' })).toBe('raw milk')
    expect(milkLabel({ milk_gallons: null, milk_treatment: null })).toBe('')
  })
})

describe('cheese weight', () => {
  it('estimates ounces from gallons and yield', () => {
    // 4 gal × 8.6 lb × 16 oz × 16% = 88.064
    expect(estimatedWeightOz(4, 16)).toBe(88)
    expect(estimatedWeightOz(null, 16)).toBe(null)
    expect(estimatedWeightOz(4, null)).toBe(null)
  })

  it('labels ounces, with pounds from a pound up', () => {
    expect(weightLabel(12)).toBe('12 oz')
    expect(weightLabel(88)).toBe('88 oz (5.5 lb)')
    expect(weightLabel(12.5)).toBe('12.5 oz')
  })

  it('uses a make’s own weight, else the estimate', () => {
    expect(makeWeight({ weight_oz: 70, milk_gallons: 4 }, { yield_pct: 16 })).toEqual({ oz: 70, estimated: false })
    expect(makeWeight({ weight_oz: null, milk_gallons: 4 }, { yield_pct: 16 })).toEqual({ oz: 88, estimated: true })
    expect(makeWeight({ weight_oz: null, milk_gallons: null }, { yield_pct: 16 })).toBe(null)
    expect(makeWeight({ weight_oz: null, milk_gallons: 4 }, { yield_pct: null })).toBe(null)
  })

  it('averages the yield of weighed makes with milk noted, by total weight', () => {
    expect(
      averageYield([
        { weight_oz: 66, milk_gallons: 4 }, // 66 of 550.4 oz
        { weight_oz: 33, milk_gallons: 2 }, // 33 of 275.2 oz
        { weight_oz: 50, milk_gallons: null },
        { weight_oz: null, milk_gallons: 3 },
      ]),
    ).toEqual({ pct: 12, count: 2 })
    expect(averageYield([{ weight_oz: null, milk_gallons: 3 }])).toBe(null)
  })

  it('reads a weight in ounces', () => {
    expect(parseOunces('')).toEqual({ ok: true, value: null })
    expect(parseOunces('12,5')).toEqual({ ok: true, value: 12.5 })
    expect(parseOunces('lots').ok).toBe(false)
    expect(parseOunces('0').ok).toBe(false)
  })
})

describe('cheeseValueSummary', () => {
  const type = (id: string, name: string, yield_pct: number | null = null) =>
    ({ id, name, yield_pct, price_per_oz_cents: null }) as CheeseType
  const make = (over: Partial<CheeseMake>) =>
    ({
      id: Math.random().toString(),
      cheese_type_id: 'feta',
      made_on: '2026-10-01',
      finished_on: null,
      weight_oz: null,
      milk_gallons: null,
      price_per_oz_cents: null,
      ...over,
    }) as CheeseMake
  const types = [type('feta', 'Feta', 10), type('chevre', 'Chèvre')]

  it('values weighed and estimated makes, and counts what it could not value', () => {
    const s = cheeseValueSummary(
      types,
      [
        // Weighed: 20 oz at $2.00.
        make({ cheese_type_id: 'chevre', weight_oz: 20, price_per_oz_cents: 200, made_on: '2026-09-05' }),
        // Estimated: 2 gal × 8.6 lb × 16 oz × 10% = 28 oz at $3.00, finished.
        make({ milk_gallons: 2, price_per_oz_cents: 300, finished_on: '2026-10-20' }),
        // Weighed but no price.
        make({ weight_oz: 12 }),
        // No weight at all: chèvre has no yield.
        make({ cheese_type_id: 'chevre', milk_gallons: 1, price_per_oz_cents: 200 }),
        // Last year, still on hand: 10 oz at $1.00.
        make({ made_on: '2025-12-01', weight_oz: 10, price_per_oz_cents: 100 }),
      ],
      2026,
    )
    expect(s.made).toEqual({
      cents: 4000 + 8400,
      oz: 60,
      makes: 4,
      estimated: 1,
      valueEstimated: true,
      unpriced: 1,
      unweighed: 1,
    })
    expect(s.onHand).toEqual({
      cents: 4000 + 1000,
      oz: 42,
      makes: 4,
      estimated: 0,
      valueEstimated: false,
      unpriced: 1,
      unweighed: 1,
    })
    expect(s.byType.map((t) => [t.type.name, t.cents, t.oz, t.makes])).toEqual([
      ['Feta', 8400, 40, 2],
      ['Chèvre', 4000, 20, 2],
    ])
    expect(s.byMonth.map((m) => [m.month, m.cents, m.makes])).toEqual([
      [10, 8400, 3],
      [9, 4000, 1],
    ])
  })

  it('marks a value as estimated only when an estimated weight went into it', () => {
    const s = cheeseValueSummary(
      types,
      [make({ weight_oz: 10, price_per_oz_cents: 100 }), make({ milk_gallons: 2 })],
      2026,
    )
    expect(s.made).toMatchObject({ cents: 1000, estimated: 1, valueEstimated: false })
  })

  it('is empty for a year with no makes', () => {
    const s = cheeseValueSummary(
      types,
      [make({ made_on: '2025-03-01', weight_oz: 5, finished_on: '2025-04-01' })],
      2026,
    )
    expect(s.made.makes).toBe(0)
    expect(s.onHand.makes).toBe(0)
    expect(s.byType).toEqual([])
    expect(s.byMonth).toEqual([])
  })
})
