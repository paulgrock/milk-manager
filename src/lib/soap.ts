// Soap: the lye check, scaling a recipe to a batch, and make status.
// The soaper types the lye; the app only checks it (docs/adr/0002-soap-lye-is-checked-not-calculated.md).
import type { Database, Json } from './database.types'
import { addDays } from './breeding'
import { formatMoney } from './finances'

type Tables = Database['public']['Tables']
export type SoapOil = Tables['soap_oils']['Row']
export type SoapRecipe = Tables['soap_recipes']['Row']
export type SoapMake = Tables['soap_makes']['Row']

/** One line of a recipe or of a make's ingredients as made. With an oil_id it's an oil and takes lye. */
export interface Ingredient {
  oil_id: string | null
  name: string
  grams: number
}

/** Ingredients as stored (jsonb), read back into a typed list. */
export function readIngredients(json: Json): Ingredient[] {
  if (!Array.isArray(json)) return []
  return json.flatMap((i) => {
    if (!i || typeof i !== 'object' || Array.isArray(i)) return []
    const { oil_id, name, grams } = i as Record<string, unknown>
    if (typeof name !== 'string' || typeof grams !== 'number') return []
    return [{ oil_id: typeof oil_id === 'string' ? oil_id : null, name, grams }]
  })
}

/** Ingredients ready to store. */
export const writeIngredients = (items: Ingredient[]): Json[] =>
  items.map(({ oil_id, name, grams }) => ({ oil_id, name: name.trim(), grams }))

/** The batch size: the total weight of the oils, in grams. */
export function batchGrams(ingredients: Ingredient[]): number {
  return round1(ingredients.reduce((sum, i) => sum + (i.oil_id ? i.grams : 0), 0))
}

/** Each oil's share of the batch, as a whole percent; null for ingredients that aren't oils. */
export function oilPercent(ingredient: Ingredient, batch: number): number | null {
  if (!ingredient.oil_id || !batch) return null
  return Math.round((ingredient.grams / batch) * 100)
}

/** How far the written lye may be from what the oils need before the check flags it. */
export const LYE_TOLERANCE_PCT = 1

export type LyeCheck =
  /** Within 1% of what the oils need. */
  | { status: 'ok'; expected: number; diffPct: number }
  /** More than 1% off. */
  | { status: 'off'; expected: number; diffPct: number }
  /** Can't be checked: no oils, or an oil with no SAP value. */
  | { status: 'incomplete'; missing: string[] }

/**
 * What the oils say the lye should be: oil grams × SAP value, added up, less the
 * superfat, divided by the lye's purity. Matches Bramble Berry's calculator when
 * the SAP values and purity are matched to it (docs/soap-oils.md).
 */
export function expectedLye(
  ingredients: Ingredient[],
  oils: Pick<SoapOil, 'id' | 'name' | 'sap_naoh'>[],
  superfatPct: number,
  purityPct: number,
): { grams: number } | { missing: string[] } {
  const byId = new Map(oils.map((o) => [o.id, o]))
  const used = ingredients.filter((i) => i.oil_id)
  if (!used.length) return { missing: [] }
  let naoh = 0
  const missing: string[] = []
  for (const i of used) {
    const sap = byId.get(i.oil_id!)?.sap_naoh
    if (sap == null) missing.push(i.name)
    else naoh += i.grams * Number(sap)
  }
  if (missing.length) return { missing }
  return { grams: (naoh * (1 - superfatPct / 100)) / (purityPct / 100) }
}

/** The lye check: the written lye against what the oils, superfat and lye purity say it should be. */
export function lyeCheck(
  ingredients: Ingredient[],
  lyeGrams: number,
  oils: Pick<SoapOil, 'id' | 'name' | 'sap_naoh'>[],
  superfatPct: number,
  purityPct: number,
): LyeCheck {
  const result = expectedLye(ingredients, oils, superfatPct, purityPct)
  if ('missing' in result) return { status: 'incomplete', missing: result.missing }
  const expected = round1(result.grams)
  const diffPct = ((lyeGrams - result.grams) / result.grams) * 100
  return {
    status: Math.abs(diffPct) <= LYE_TOLERANCE_PCT ? 'ok' : 'off',
    expected,
    diffPct: Math.round(diffPct * 10) / 10 || 0,
  }
}

/** "Matches the oils (144.0 g)", "3.2% more than the oils need (144.0 g)", "Can't check: Coffee oil has no SAP value". */
export function lyeCheckLabel(check: LyeCheck): string {
  if (check.status === 'incomplete') {
    if (!check.missing.length) return 'Can’t check: no oils yet'
    const names = check.missing.join(', ')
    return `Can’t check: ${names} ${check.missing.length === 1 ? 'has' : 'have'} no SAP value`
  }
  const expected = `${check.expected.toFixed(1)} g`
  if (check.status === 'ok') return `Matches the oils (${expected})`
  return `${Math.abs(check.diffPct)}% ${check.diffPct > 0 ? 'more' : 'less'} than the oils need (${expected})`
}

const round1 = (n: number) => Math.round(n * 10) / 10

/** Every amount × factor, to a tenth of a gram. */
export function scaleIngredients(ingredients: Ingredient[], factor: number): Ingredient[] {
  return ingredients.map((i) => ({ ...i, grams: round1(i.grams * factor) }))
}

/** A recipe scaled to a batch size: its ingredients, lye and estimated bars, as a new make starts. */
export function scaleRecipe(
  recipe: Pick<SoapRecipe, 'ingredients' | 'lye_grams' | 'bars_per_batch'>,
  batch: number,
): { ingredients: Ingredient[]; lyeGrams: number; barsEstimate: number | null } {
  const ingredients = readIngredients(recipe.ingredients)
  const usual = batchGrams(ingredients)
  const factor = usual ? batch / usual : 1
  return {
    ingredients: scaleIngredients(ingredients, factor),
    lyeGrams: round1(Number(recipe.lye_grams) * factor),
    barsEstimate: recipe.bars_per_batch ? Math.max(1, Math.round(recipe.bars_per_batch * factor)) : null,
  }
}

/** The milk in a make's ingredients (any non-oil ingredient named "…milk…"), to start milk used from. */
export function milkInIngredients(ingredients: Ingredient[]): number | null {
  const grams = ingredients.filter((i) => !i.oil_id && /milk/i.test(i.name)).reduce((sum, i) => sum + i.grams, 0)
  return grams ? round1(grams) : null
}

/** The made date plus the recipe's cure time. */
export function readyDate(madeOn: string, cureDays: number): string {
  return addDays(madeOn, cureDays)
}

/** "6 weeks", "45 days", "1 day", "no cure". */
export function cureLabel(days: number): string {
  if (!days) return 'no cure'
  if (days % 7 === 0) return days === 7 ? '1 week' : `${days / 7} weeks`
  return days === 1 ? '1 day' : `${days} days`
}

/** "1,234 g", "450.5 g". */
export function gramsLabel(grams: number): string {
  return `${Number(grams).toLocaleString(undefined, { maximumFractionDigits: 1 })} g`
}

/** "$6.00/bar", or '' when no price is set. */
export function pricePerBarLabel(cents: number | null): string {
  return cents ? `${formatMoney(cents)}/bar` : ''
}

/** A make's bars: counted once cut, else estimated from its recipe; null when neither. */
export function makeBars(make: Pick<SoapMake, 'bars' | 'bars_estimate'>): { bars: number; estimated: boolean } | null {
  if (make.bars != null) return { bars: make.bars, estimated: false }
  return make.bars_estimate != null ? { bars: make.bars_estimate, estimated: true } : null
}

/** "24 bars", "About 24 bars", "1 bar". */
export function barsLabel(bars: { bars: number; estimated: boolean }): string {
  const n = `${bars.bars} bar${bars.bars === 1 ? '' : 's'}`
  return bars.estimated ? `About ${n}` : n
}

export type SoapStatus = 'curing' | 'ready' | 'finished'

export function soapStatus(make: Pick<SoapMake, 'ready_on' | 'finished_on'>, today: string): SoapStatus {
  if (make.finished_on) return 'finished'
  return make.ready_on <= today ? 'ready' : 'curing'
}

export const STATUS_ICONS: Record<SoapStatus, string> = {
  curing: 'i-lucide-hourglass',
  ready: 'i-lucide-check',
  finished: 'i-lucide-archive',
}

export const STATUS_LABELS: Record<SoapStatus, string> = {
  curing: 'Curing',
  ready: 'Ready',
  finished: 'Finished',
}

/** Reads a grams box: blank is none; "450", "12.5" or "12,5". */
export function parseGrams(
  text: string,
  what = 'Amount',
): { ok: true; value: number | null } | { ok: false; message: string } {
  const t = text.trim().replace(',', '.')
  if (!t) return { ok: true, value: null }
  const value = Number(t)
  if (!/^\d*\.?\d+$/.test(t) || !(value > 0) || value > 100000)
    return { ok: false, message: `${what} must be a number of grams above 0` }
  return { ok: true, value: round1(value) }
}

/** Reads a percent box (superfat, lye purity): "5", "5.5", "5%". */
export function parsePercent(text: string, min: number, max: number): number | null {
  const t = text.trim().replace(',', '.').replace('%', '')
  if (!/^\d*\.?\d+$/.test(t)) return null
  const value = Math.round(Number(t) * 10) / 10
  return value >= min && value <= max ? value : null
}

/** An ingredient being edited: its name (an oil's name links it to that oil) and grams as typed. */
export interface IngredientRow {
  key: number
  name: string
  grams: string
}

let nextKey = 0
export const newRow = (name = '', grams = ''): IngredientRow => ({ key: ++nextKey, name, grams })

const gramsText = (g: number) => String(+g.toFixed(1))

export const toRows = (items: Ingredient[]): IngredientRow[] => items.map((i) => newRow(i.name, gramsText(i.grams)))

/** The oil a typed name matches, ignoring case. */
export function oilNamed<T extends Pick<SoapOil, 'name'>>(name: string, oils: T[]): T | undefined {
  const n = name.trim().toLowerCase()
  return n ? oils.find((o) => o.name.toLowerCase() === n) : undefined
}

/**
 * Rows read into ingredients, skipping rows left empty. A name that matches an oil
 * becomes that oil; any other name is an ingredient that takes no lye.
 */
export function fromRows(
  rows: IngredientRow[],
  oils: Pick<SoapOil, 'id' | 'name'>[],
): { ok: true; ingredients: Ingredient[] } | { ok: false; message: string } {
  const ingredients: Ingredient[] = []
  for (const row of rows) {
    const name = row.name.trim()
    if (!name && !row.grams.trim()) continue
    if (!name) return { ok: false, message: 'Every ingredient needs a name' }
    const grams = parseGrams(row.grams, name)
    if (!grams.ok) return grams
    if (grams.value == null) return { ok: false, message: `How many grams of ${name}?` }
    const oil = oilNamed(name, oils)
    ingredients.push({ oil_id: oil?.id ?? null, name: oil?.name ?? name, grams: grams.value })
  }
  return { ok: true, ingredients }
}

/** Rows as far as they can be read, for a live batch total and lye check while typing. */
export function readRows(rows: IngredientRow[], oils: Pick<SoapOil, 'id' | 'name'>[]): Ingredient[] {
  return rows.flatMap((row) => {
    const grams = parseGrams(row.grams)
    if (!row.name.trim() || !grams.ok || grams.value == null) return []
    const oil = oilNamed(row.name, oils)
    return [{ oil_id: oil?.id ?? null, name: oil?.name ?? row.name.trim(), grams: grams.value }]
  })
}

/** Rows with every amount × factor. */
export function scaleRows(rows: IngredientRow[], factor: number): IngredientRow[] {
  return rows.map((r) => {
    const g = parseGrams(r.grams)
    return g.ok && g.value != null ? { ...r, grams: gramsText(g.value * factor) } : r
  })
}
