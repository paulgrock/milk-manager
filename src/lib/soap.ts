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
  oz: number
  /** The share typed in the recipe editor, kept so the editor reopens with the same numbers. */
  parts?: number
  /** The goat milk the recipe editor worked out from the lye. */
  liquid?: boolean
}

/** Ingredients as stored (jsonb), read back into a typed list. */
export function readIngredients(json: Json): Ingredient[] {
  if (!Array.isArray(json)) return []
  return json.flatMap((i) => {
    if (!i || typeof i !== 'object' || Array.isArray(i)) return []
    const { oil_id, name, oz, parts, liquid } = i as Record<string, unknown>
    if (typeof name !== 'string' || typeof oz !== 'number') return []
    return [
      {
        oil_id: typeof oil_id === 'string' ? oil_id : null,
        name,
        oz,
        ...(typeof parts === 'number' ? { parts } : {}),
        ...(liquid === true ? { liquid } : {}),
      },
    ]
  })
}

/** Ingredients ready to store. */
export const writeIngredients = (items: Ingredient[]): Json[] =>
  items.map(({ oil_id, name, oz, parts, liquid }) => ({
    oil_id,
    name: name.trim(),
    oz,
    ...(parts != null ? { parts } : {}),
    ...(liquid ? { liquid } : {}),
  }))

/** The batch size: the total weight of the oils, in ounces. */
export function batchOz(ingredients: Ingredient[]): number {
  return round2(ingredients.reduce((sum, i) => sum + (i.oil_id ? i.oz : 0), 0))
}

/** Each oil's share of the batch, as a whole percent; null for ingredients that aren't oils. */
export function oilPercent(ingredient: Ingredient, batch: number): number | null {
  if (!ingredient.oil_id || !batch) return null
  return Math.round((ingredient.oz / batch) * 100)
}

/**
 * When an oil is more of the batch than its limit: "over its 15% limit. More dries the skin".
 * Null within the limit, for an oil with no limit, and for ingredients that aren't oils.
 */
export function oilLimitWarning(
  ingredient: Ingredient,
  batch: number,
  oils: Pick<SoapOil, 'id' | 'max_pct' | 'limit_note'>[],
): string | null {
  const oil = oils.find((o) => o.id === ingredient.oil_id)
  const pct = oilPercent(ingredient, batch)
  if (!oil || oil.max_pct == null || pct == null || pct <= Number(oil.max_pct)) return null
  const limit = `over its ${Number(oil.max_pct)}% limit`
  return oil.limit_note ? `${limit}. ${oil.limit_note}` : limit
}

/** An oil's settings in one line: "SAP 0.1727 · Up to 15% · $0.40/oz", or "No SAP value". */
export function oilSummary(oil: Pick<SoapOil, 'sap_naoh' | 'max_pct' | 'price_per_oz_cents'>): string {
  return [
    oil.sap_naoh != null ? `SAP ${Number(oil.sap_naoh).toFixed(4)}` : 'No SAP value',
    oil.max_pct != null && Number(oil.max_pct) < 100 ? `Up to ${Number(oil.max_pct)}%` : '',
    oil.price_per_oz_cents ? `${formatMoney(oil.price_per_oz_cents)}/oz` : '',
  ]
    .filter(Boolean)
    .join(' · ')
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
 * What the oils say the lye should be: oil weight × SAP value, added up, less the
 * superfat, divided by the lye's purity. Matches Bramble Berry's calculator when
 * the SAP values and purity are matched to it (docs/soap-oils.md).
 */
export function expectedLye(
  ingredients: Ingredient[],
  oils: Pick<SoapOil, 'id' | 'name' | 'sap_naoh'>[],
  superfatPct: number,
  purityPct: number,
): { oz: number } | { missing: string[] } {
  const byId = new Map(oils.map((o) => [o.id, o]))
  const used = ingredients.filter((i) => i.oil_id)
  if (!used.length) return { missing: [] }
  let naoh = 0
  const missing: string[] = []
  for (const i of used) {
    const sap = byId.get(i.oil_id!)?.sap_naoh
    if (sap == null) missing.push(i.name)
    else naoh += i.oz * Number(sap)
  }
  if (missing.length) return { missing }
  return { oz: (naoh * (1 - superfatPct / 100)) / (purityPct / 100) }
}

/** The lye check: the written lye against what the oils, superfat and lye purity say it should be. */
export function lyeCheck(
  ingredients: Ingredient[],
  lyeOz: number,
  oils: Pick<SoapOil, 'id' | 'name' | 'sap_naoh'>[],
  superfatPct: number,
  purityPct: number,
): LyeCheck {
  const result = expectedLye(ingredients, oils, superfatPct, purityPct)
  if ('missing' in result) return { status: 'incomplete', missing: result.missing }
  const expected = round2(result.oz)
  const diffPct = ((lyeOz - result.oz) / result.oz) * 100
  return {
    status: Math.abs(diffPct) <= LYE_TOLERANCE_PCT ? 'ok' : 'off',
    expected,
    diffPct: Math.round(diffPct * 10) / 10 || 0,
  }
}

/** "Matches the oils (5.08 oz)", "3.2% more than the oils need (5.08 oz)", "Can't check: Coffee oil has no SAP value". */
export function lyeCheckLabel(check: LyeCheck): string {
  if (check.status === 'incomplete') {
    if (!check.missing.length) return 'Can’t check: no oils yet'
    const names = check.missing.join(', ')
    return `Can’t check: ${names} ${check.missing.length === 1 ? 'has' : 'have'} no SAP value`
  }
  const expected = `${check.expected.toFixed(2)} oz`
  if (check.status === 'ok') return `Matches the oils (${expected})`
  return `${Math.abs(check.diffPct)}% ${check.diffPct > 0 ? 'more' : 'less'} than the oils need (${expected})`
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Every amount × factor, to a hundredth of an ounce. */
export function scaleIngredients(ingredients: Ingredient[], factor: number): Ingredient[] {
  return ingredients.map((i) => ({ ...i, oz: round2(i.oz * factor) }))
}

/** A recipe scaled to a batch size: its ingredients, lye and estimated bars, as a new make starts. */
export function scaleRecipe(
  recipe: Pick<SoapRecipe, 'ingredients' | 'lye_oz' | 'bars_per_batch'>,
  batch: number,
): { ingredients: Ingredient[]; lyeOz: number; barsEstimate: number | null } {
  const ingredients = readIngredients(recipe.ingredients)
  const usual = batchOz(ingredients)
  const factor = usual ? batch / usual : 1
  return {
    ingredients: scaleIngredients(ingredients, factor),
    lyeOz: round2(Number(recipe.lye_oz) * factor),
    barsEstimate: recipe.bars_per_batch ? Math.max(1, Math.round(recipe.bars_per_batch * factor)) : null,
  }
}

/** The milk in a make's ingredients (any non-oil ingredient named "…milk…"), to start milk used from. */
export function milkInIngredients(ingredients: Ingredient[]): number | null {
  const oz = ingredients.filter((i) => !i.oil_id && /milk/i.test(i.name)).reduce((sum, i) => sum + i.oz, 0)
  return oz ? round2(oz) : null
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

/** "35.27 oz", "16 oz". */
export function ozLabel(oz: number): string {
  return `${Number(oz).toLocaleString(undefined, { maximumFractionDigits: 2 })} oz`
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

/** Reads an ounces box: blank is none; "16", "12.5" or "12,5". */
export function parseOz(
  text: string,
  what = 'Amount',
): { ok: true; value: number | null } | { ok: false; message: string } {
  const t = text.trim().replace(',', '.')
  if (!t) return { ok: true, value: null }
  const value = Number(t)
  if (!/^\d*\.?\d+$/.test(t) || !(value > 0) || value > 4000)
    return { ok: false, message: `${what} must be a number of ounces above 0` }
  const oz = round2(value)
  return oz > 0 ? { ok: true, value: oz } : { ok: false, message: `${what} must be at least 0.01 oz` }
}

/** Reads a percent box (superfat, lye purity): "5", "5.5", "5%". */
export function parsePercent(text: string, min: number, max: number): number | null {
  const t = text.trim().replace(',', '.').replace('%', '')
  if (!/^\d*\.?\d+$/.test(t)) return null
  const value = Math.round(Number(t) * 10) / 10
  return value >= min && value <= max ? value : null
}

/** An ingredient being edited: its name (an oil's name links it to that oil) and ounces as typed. */
export interface IngredientRow {
  key: number
  name: string
  oz: string
}

let nextKey = 0
export const newRow = (name = '', oz = ''): IngredientRow => ({ key: ++nextKey, name, oz })

const ozText = (oz: number) => String(+oz.toFixed(2))

export const toRows = (items: Ingredient[]): IngredientRow[] => items.map((i) => newRow(i.name, ozText(i.oz)))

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
    if (!name && !row.oz.trim()) continue
    if (!name) return { ok: false, message: 'Every ingredient needs a name' }
    const oz = parseOz(row.oz, name)
    if (!oz.ok) return oz
    if (oz.value == null) return { ok: false, message: `How many ounces of ${name}?` }
    const oil = oilNamed(name, oils)
    ingredients.push({ oil_id: oil?.id ?? null, name: oil?.name ?? name, oz: oz.value })
  }
  return { ok: true, ingredients }
}

/** Rows as far as they can be read, for a live batch total and lye check while typing. */
export function readRows(rows: IngredientRow[], oils: Pick<SoapOil, 'id' | 'name'>[]): Ingredient[] {
  return rows.flatMap((row) => {
    const oz = parseOz(row.oz)
    if (!row.name.trim() || !oz.ok || oz.value == null) return []
    const oil = oilNamed(row.name, oils)
    return [{ oil_id: oil?.id ?? null, name: oil?.name ?? row.name.trim(), oz: oz.value }]
  })
}

/** Rows with every amount × factor. */
export function scaleRows(rows: IngredientRow[], factor: number): IngredientRow[] {
  return rows.map((r) => {
    const oz = parseOz(r.oz)
    return oz.ok && oz.value != null ? { ...r, oz: ozText(oz.value * factor) } : r
  })
}

// The recipe calculator: oils and other ingredients as shares of the oils, a total
// weight of oils, and the lye and goat milk worked out from them.

/** The name the worked-out liquid is saved under. */
export const LIQUID_NAME = 'Goat milk'

/** Bramble Berry's lye concentration (lye ÷ lye and liquid), which it doesn't let you change. */
export const DEFAULT_LYE_CONCENTRATION_PCT = 31

/** The recipe's liquid: the row the editor worked out, or, for older recipes, a milk typed in by hand. */
export const isLiquid = (i: Ingredient) => !!i.liquid || (!i.oil_id && /milk/i.test(i.name))

/** Goat milk for this much lye at a lye concentration: lye ÷ (lye + milk) = concentration. */
export function milkForLye(lyeOz: number, concentrationPct: number): number {
  return round2((lyeOz * (100 - concentrationPct)) / concentrationPct)
}

/** An ingredient in the calculator: its name and its share as typed. */
export interface ShareRow {
  key: number
  name: string
  share: string
}

export const newShareRow = (name = '', share = ''): ShareRow => ({ key: ++nextKey, name, share })

/** A recipe's ingredients as calculator rows, leaving out the liquid it works out itself. */
export const toShareRows = (items: Ingredient[]): ShareRow[] =>
  items.filter((i) => !isLiquid(i)).map((i) => newShareRow(i.name, String(+(i.parts ?? i.oz).toFixed(2))))

function readShare(text: string): number | null | 'invalid' {
  const t = text.trim().replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return /^\d*\.?\d+$/.test(t) && n > 0 && n <= 100000 ? n : 'invalid'
}

/**
 * Rows read into ingredients for this weight of oils. Each oil's ounces are its share of all
 * the oils' shares; other ingredients use the same scale, so 3 beside oils adding to 100 is 3%.
 */
export function fromShares(
  rows: ShareRow[],
  oils: Pick<SoapOil, 'id' | 'name'>[],
  oilsOz: number,
): { ok: true; ingredients: Ingredient[] } | { ok: false; message: string } {
  const read: { name: string; oilId: string | null; share: number }[] = []
  for (const row of rows) {
    const name = row.name.trim()
    if (!name && !row.share.trim()) continue
    if (!name) return { ok: false, message: 'Every ingredient needs a name' }
    const share = readShare(row.share)
    if (share === 'invalid') return { ok: false, message: `${name} must be a number above 0` }
    if (share == null) return { ok: false, message: `How much ${name}?` }
    const oil = oilNamed(name, oils)
    read.push({ name: oil?.name ?? name, oilId: oil?.id ?? null, share })
  }
  const oilShares = read.reduce((sum, r) => sum + (r.oilId ? r.share : 0), 0)
  if (!oilShares) return { ok: false, message: 'Add at least one oil from the farm’s list' }
  const ingredients = read.map((r) => ({
    oil_id: r.oilId,
    name: r.name,
    oz: Math.max(0.01, round2((r.share / oilShares) * oilsOz)),
    parts: r.share,
  }))
  return { ok: true, ingredients }
}

/** Rows as far as they can be read while typing. */
export function readShares(rows: ShareRow[], oils: Pick<SoapOil, 'id' | 'name'>[], oilsOz: number): Ingredient[] {
  const usable = rows.filter((r) => r.name.trim() && typeof readShare(r.share) === 'number')
  const result = fromShares(usable, oils, oilsOz)
  return result.ok ? result.ingredients : []
}

/** One ingredient's share of the oils, as a whole percent. */
export function sharePercent(ingredient: Ingredient, ingredients: Ingredient[]): number | null {
  const oilParts = ingredients.reduce((sum, i) => sum + (i.oil_id ? (i.parts ?? i.oz) : 0), 0)
  return oilParts ? Math.round(((ingredient.parts ?? ingredient.oz) / oilParts) * 100) : null
}

export interface SoapValueTotal {
  /** Value of the makes that have both bars and a price per bar. */
  cents: number
  /** Bars of every make with bars, priced or not. */
  bars: number
  makes: number
  /** Makes whose bars are estimated from the recipe, not counted yet. */
  estimated: number
  /** Some of the value comes from estimated bars. */
  valueEstimated: boolean
  /** Makes with bars but no price per bar. */
  unpriced: number
  /** Makes with no bars, counted or estimated. */
  uncounted: number
}

const emptySoapTotal = (): SoapValueTotal => ({
  cents: 0,
  bars: 0,
  makes: 0,
  estimated: 0,
  valueEstimated: false,
  unpriced: 0,
  uncounted: 0,
})

function addSoapTo(total: SoapValueTotal, make: SoapMake) {
  total.makes += 1
  const bars = makeBars(make)
  if (!bars) {
    total.uncounted += 1
    return
  }
  total.bars += bars.bars
  if (bars.estimated) total.estimated += 1
  if (!make.price_per_bar_cents) total.unpriced += 1
  else {
    total.cents += bars.bars * make.price_per_bar_cents
    if (bars.estimated) total.valueEstimated = true
  }
}

export interface SoapValueSummary {
  /** Makes made in the year, finished or not. */
  made: SoapValueTotal
  /** Makes not finished yet, from any year. */
  onHand: SoapValueTotal
  /** The year's makes by recipe, most valuable first. */
  byRecipe: (SoapValueTotal & { recipe: SoapRecipe })[]
  /** The year's makes by month made, newest first; only months with makes. */
  byMonth: (SoapValueTotal & { month: number })[]
}

/** What the soap made in a year is worth (bars × price per bar), what's on hand now, and the year by recipe and by month. */
export function soapValueSummary(recipes: SoapRecipe[], makes: SoapMake[], year: number): SoapValueSummary {
  const recipeById = new Map(recipes.map((r) => [r.id, r]))
  const made = emptySoapTotal()
  const onHand = emptySoapTotal()
  const byRecipe = new Map<string, SoapValueTotal & { recipe: SoapRecipe }>()
  const byMonth = new Map<number, SoapValueTotal & { month: number }>()
  for (const m of makes) {
    if (!m.finished_on) addSoapTo(onHand, m)
    if (Number(m.made_on.slice(0, 4)) !== year) continue
    addSoapTo(made, m)
    const recipe = recipeById.get(m.soap_recipe_id)
    if (recipe) {
      const r = byRecipe.get(recipe.id) ?? { ...emptySoapTotal(), recipe }
      addSoapTo(r, m)
      byRecipe.set(recipe.id, r)
    }
    const month = Number(m.made_on.slice(5, 7))
    const mt = byMonth.get(month) ?? { ...emptySoapTotal(), month }
    addSoapTo(mt, m)
    byMonth.set(month, mt)
  }
  return {
    made,
    onHand,
    byRecipe: [...byRecipe.values()].sort(
      (a, b) => b.cents - a.cents || b.bars - a.bars || a.recipe.name.localeCompare(b.recipe.name),
    ),
    byMonth: [...byMonth.values()].sort((a, b) => b.month - a.month),
  }
}
