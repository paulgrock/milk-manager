// Cheese makes: ready dates, status and monthly totals.
import type { Database } from './database.types'
import { addDays, daysBetween } from './breeding'
import { formatDate, relativeDays } from './dates'
import { formatMoney } from './finances'

type Tables = Database['public']['Tables']
export type CheeseType = Tables['cheese_types']['Row']
export type CheeseMake = Tables['cheese_makes']['Row']

export type MilkTreatment = 'raw' | 'pasteurized'
export const MILK_TREATMENT_LABELS: Record<MilkTreatment, string> = { raw: 'Raw', pasteurized: 'Pasteurized' }

/** "4 gal (raw)", "4 gal", "raw milk", or '' when neither was noted. */
export function milkLabel(make: Pick<CheeseMake, 'milk_gallons' | 'milk_treatment'>): string {
  const treatment = make.milk_treatment ? MILK_TREATMENT_LABELS[make.milk_treatment as MilkTreatment].toLowerCase() : ''
  if (make.milk_gallons == null) return treatment ? `${treatment} milk` : ''
  return `${Number(make.milk_gallons)} gal${treatment ? ` (${treatment})` : ''}`
}

/** Goat milk weighs about this much per US gallon. */
export const LB_PER_GALLON = 8.6

/** The made date plus the type's aging time; fresh cheese (0 days) is ready the same day. */
export function readyDate(madeOn: string, agingDays: number): string {
  return addDays(madeOn, agingDays)
}

/** "fresh", "1 day", "45 days". */
export function agingLabel(days: number): string {
  if (!days) return 'fresh'
  return days === 1 ? '1 day' : `${days} days`
}

/** "$1.50/oz", or '' when no price is set. */
export function pricePerOzLabel(cents: number | null): string {
  return cents ? `${formatMoney(cents)}/oz` : ''
}

/** Ounces of cheese from this much milk at a yield (percent of the milk's weight), to the nearest ounce. */
export function estimatedWeightOz(gallons: number | null, yieldPct: number | null): number | null {
  if (!gallons || !yieldPct) return null
  return Math.round(gallons * LB_PER_GALLON * 16 * (yieldPct / 100))
}

/** "12 oz", "88 oz (5.5 lb)". */
export function weightLabel(oz: number): string {
  const n = +oz.toFixed(1)
  return oz < 16 ? `${n} oz` : `${n} oz (${+(oz / 16).toFixed(1)} lb)`
}

/** A make's weight: as weighed, else estimated from its milk and its cheese's yield; null when neither. */
export function makeWeight(
  make: Pick<CheeseMake, 'weight_oz' | 'milk_gallons'>,
  type: Pick<CheeseType, 'yield_pct'> | undefined,
): { oz: number; estimated: boolean } | null {
  if (make.weight_oz != null) return { oz: Number(make.weight_oz), estimated: false }
  const oz = estimatedWeightOz(Number(make.milk_gallons ?? 0), type?.yield_pct != null ? Number(type.yield_pct) : null)
  return oz ? { oz, estimated: true } : null
}

/** The yield the weighed makes actually got, to one decimal, or null when none was weighed with its milk noted. */
export function averageYield(
  makes: Pick<CheeseMake, 'weight_oz' | 'milk_gallons'>[],
): { pct: number; count: number } | null {
  const weighed = makes.filter((m) => m.weight_oz != null && m.milk_gallons != null)
  if (!weighed.length) return null
  const cheeseOz = weighed.reduce((sum, m) => sum + Number(m.weight_oz), 0)
  const milkOz = weighed.reduce((sum, m) => sum + Number(m.milk_gallons) * LB_PER_GALLON * 16, 0)
  return { pct: Math.round((cheeseOz / milkOz) * 1000) / 10, count: weighed.length }
}

/** Reads a weight box in ounces: blank is none; "88", "12.5" or "12,5". */
export function parseOunces(text: string): { ok: true; value: number | null } | { ok: false; message: string } {
  const t = text.trim().replace(',', '.')
  if (!t) return { ok: true, value: null }
  const value = Number(t)
  if (!/^\d*\.?\d+$/.test(t) || !(value > 0) || value > 16000)
    return { ok: false, message: 'Weight must be a number of ounces above 0' }
  return { ok: true, value: Math.round(value * 10) / 10 }
}

export type MakeStatus = 'fresh' | 'aging' | 'ready' | 'finished'

/** Fresh cheese is ready the day it's made, so it never waits to come ready. */
export function isFresh(make: Pick<CheeseMake, 'made_on' | 'ready_on'>): boolean {
  return make.ready_on <= make.made_on
}

export function makeStatus(make: Pick<CheeseMake, 'made_on' | 'ready_on' | 'finished_on'>, today: string): MakeStatus {
  if (make.finished_on) return 'finished'
  if (isFresh(make)) return 'fresh'
  return make.ready_on <= today ? 'ready' : 'aging'
}

/** How many days ahead counts as ready soon, for the main cheese page. */
export const READY_SOON_DAYS = 7

/**
 * On the main cheese page: not finished, and coming ready today or within the next week.
 * Fresh cheese is ready the day it's made, so it never waits to come ready and isn't listed.
 * Everything else is only on its cheese type's page.
 */
export function isReadySoon(make: Pick<CheeseMake, 'made_on' | 'ready_on' | 'finished_on'>, today: string): boolean {
  if (make.finished_on || isFresh(make)) return false
  return make.ready_on >= today && make.ready_on <= addDays(today, READY_SOON_DAYS)
}

/** "Ready in 3 days", "Ready today", "Ready since Oct 2", "Fresh", "Finished Nov 1". */
export function readyLabel(make: Pick<CheeseMake, 'made_on' | 'ready_on' | 'finished_on'>, today: string): string {
  if (make.finished_on) return `Finished ${formatDate(make.finished_on)}`
  if (isFresh(make)) return 'Fresh'
  const days = daysBetween(today, make.ready_on)
  if (days > 0) return `Ready ${relativeDays(days)}`
  return days === 0 ? 'Ready today' : `Ready since ${formatDate(make.ready_on)}`
}

export const STATUS_ICONS: Record<MakeStatus, string> = {
  fresh: 'i-lucide-leaf',
  aging: 'i-lucide-hourglass',
  ready: 'i-lucide-check',
  finished: 'i-lucide-archive',
}

export const STATUS_LABELS: Record<MakeStatus, string> = {
  fresh: 'Fresh',
  aging: 'Aging',
  ready: 'Ready',
  finished: 'Finished',
}

export interface MonthTotal {
  /** 'YYYY-MM' */
  month: string
  makes: number
  gallons: number
  /** Rough pounds of milk, from the gallons. */
  milkLb: number
}

/** Makes per month (by made date), newest month first. */
export function monthlyTotals(makes: Pick<CheeseMake, 'made_on' | 'milk_gallons'>[]): MonthTotal[] {
  const months = new Map<string, MonthTotal>()
  for (const m of makes) {
    const month = m.made_on.slice(0, 7)
    const t = months.get(month) ?? { month, makes: 0, gallons: 0, milkLb: 0 }
    t.makes += 1
    t.gallons += Number(m.milk_gallons ?? 0)
    months.set(month, t)
  }
  for (const t of months.values()) t.milkLb = t.gallons * LB_PER_GALLON
  return [...months.values()].sort((a, b) => b.month.localeCompare(a.month))
}

/** Reads a gallons box: blank is none; "2.5" or "2,5". */
export function parseGallons(text: string): { ok: true; value: number | null } | { ok: false; message: string } {
  const t = text.trim().replace(',', '.')
  if (!t) return { ok: true, value: null }
  const value = Number(t)
  if (!/^\d*\.?\d+$/.test(t) || !(value > 0) || value > 1000)
    return { ok: false, message: 'Gallons must be a number above 0' }
  return { ok: true, value: Math.round(value * 100) / 100 }
}

export interface ValueTotal {
  /** Value of the makes that have both a weight and a price. */
  cents: number
  /** Ounces of every make with a weight, priced or not. */
  oz: number
  makes: number
  /** Makes whose weight is estimated from their milk. */
  estimated: number
  /** Some of the value comes from an estimated weight. */
  valueEstimated: boolean
  /** Makes with a weight but no price. */
  unpriced: number
  /** Makes with no weight: not weighed, and no milk or no yield to estimate from. */
  unweighed: number
}

const emptyTotal = (): ValueTotal => ({
  cents: 0,
  oz: 0,
  makes: 0,
  estimated: 0,
  valueEstimated: false,
  unpriced: 0,
  unweighed: 0,
})

function addTo(total: ValueTotal, make: CheeseMake, type: CheeseType | undefined) {
  total.makes += 1
  const weight = makeWeight(make, type)
  if (!weight) {
    total.unweighed += 1
    return
  }
  total.oz += weight.oz
  if (weight.estimated) total.estimated += 1
  if (!make.price_per_oz_cents) total.unpriced += 1
  else {
    total.cents += Math.round(weight.oz * make.price_per_oz_cents)
    if (weight.estimated) total.valueEstimated = true
  }
}

export interface CheeseValueSummary {
  /** Makes made in the year, finished or not. */
  made: ValueTotal
  /** Makes not finished yet, from any year. */
  onHand: ValueTotal
  /** The year's makes by cheese, most valuable first. */
  byType: (ValueTotal & { type: CheeseType })[]
  /** The year's makes by month made, newest first; only months with makes. */
  byMonth: (ValueTotal & { month: number })[]
}

/** What the cheese made in a year is worth, what's on hand now, and the year by cheese and by month. */
export function cheeseValueSummary(types: CheeseType[], makes: CheeseMake[], year: number): CheeseValueSummary {
  const typeById = new Map(types.map((t) => [t.id, t]))
  const made = emptyTotal()
  const onHand = emptyTotal()
  const byType = new Map<string, ValueTotal & { type: CheeseType }>()
  const byMonth = new Map<number, ValueTotal & { month: number }>()
  for (const m of makes) {
    const type = typeById.get(m.cheese_type_id)
    if (!m.finished_on) addTo(onHand, m, type)
    if (Number(m.made_on.slice(0, 4)) !== year) continue
    addTo(made, m, type)
    if (type) {
      const t = byType.get(type.id) ?? { ...emptyTotal(), type }
      addTo(t, m, type)
      byType.set(type.id, t)
    }
    const month = Number(m.made_on.slice(5, 7))
    const mt = byMonth.get(month) ?? { ...emptyTotal(), month }
    addTo(mt, m, type)
    byMonth.set(month, mt)
  }
  return {
    made,
    onHand,
    byType: [...byType.values()].sort(
      (a, b) => b.cents - a.cents || b.oz - a.oz || a.type.name.localeCompare(b.type.name),
    ),
    byMonth: [...byMonth.values()].sort((a, b) => b.month - a.month),
  }
}
