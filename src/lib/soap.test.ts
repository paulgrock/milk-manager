import { describe, expect, it } from 'vitest'
import {
  barsLabel,
  batchOz,
  cureLabel,
  expectedLye,
  lyeCheck,
  lyeCheckLabel,
  makeBars,
  milkInIngredients,
  oilLimitWarning,
  oilPercent,
  oilSummary,
  parseOz,
  parsePercent,
  readIngredients,
  readyDate,
  scaleRecipe,
  soapStatus,
  type Ingredient,
  fromRows,
  fromShares,
  isLiquid,
  milkForLye,
  newShareRow,
  readShares,
  sharePercent,
  toShareRows,
  writeIngredients,
  newRow,
  oilNamed,
  readRows,
  scaleRows,
  soapValueSummary,
  type SoapMake,
  type SoapRecipe,
  toRows,
} from './soap'

// SAP values from docs/soap-oils.md, matched to Bramble Berry.
const oils = [
  { id: 'olive', name: 'Pomace olive oil', sap_naoh: 0.13 },
  { id: 'coconut', name: 'Coconut oil', sap_naoh: 0.1727 },
  { id: 'coffee', name: 'Coffee oil', sap_naoh: null },
]
const oil = (oil_id: string, name: string, oz: number): Ingredient => ({ oil_id, name, oz })
const other = (name: string, oz: number): Ingredient => ({ oil_id: null, name, oz })

describe('expectedLye matches Bramble Berry', () => {
  // The two mixes checked by hand against Bramble Berry's calculator in docs/soap-oils.md.
  it('coconut oil 1000 g at 5% superfat needs 169.1 g', () => {
    const r = expectedLye([oil('coconut', 'Coconut oil', 1000)], oils, 5, 97)
    expect('oz' in r && r.oz).toBeCloseTo(169.1, 1)
  })
  it('olive 600 g + coconut 400 g at 5% superfat needs 144.02 g', () => {
    const r = expectedLye([oil('olive', 'Pomace olive oil', 600), oil('coconut', 'Coconut oil', 400)], oils, 5, 97)
    expect('oz' in r && r.oz).toBeCloseTo(144.02, 1)
  })
  it('ingredients that aren’t oils take no lye', () => {
    const r = expectedLye(
      [oil('coconut', 'Coconut oil', 1000), other('Goat milk', 380), other('Lavender', 30)],
      oils,
      5,
      97,
    )
    expect('oz' in r && r.oz).toBeCloseTo(169.1, 1)
  })
  it('less pure lye means weighing out more', () => {
    const at97 = expectedLye([oil('coconut', 'Coconut oil', 1000)], oils, 0, 97)
    const at100 = expectedLye([oil('coconut', 'Coconut oil', 1000)], oils, 0, 100)
    expect('oz' in at100 && at100.oz).toBeCloseTo(172.7, 5)
    expect('oz' in at97 && at97.oz).toBeCloseTo(178.04, 1)
  })
})

describe('lyeCheck in ounces', () => {
  // Olive 600 g + coconut 400 g weighed in ounces: Bramble Berry's 144.02 g of lye is 5.08 oz.
  const mix = [oil('olive', 'Pomace olive oil', 21.16), oil('coconut', 'Coconut oil', 14.11)]
  it('passes the converted amount', () => {
    expect(lyeCheck(mix, 5.08, oils, 5, 97)).toEqual({ status: 'ok', expected: 5.08, diffPct: 0 })
  })
  it('flags more than 1% off', () => {
    expect(lyeCheck(mix, 5.2, oils, 5, 97).status).toBe('off')
  })
})

describe('lyeCheck', () => {
  const mix = [oil('olive', 'Pomace olive oil', 600), oil('coconut', 'Coconut oil', 400)]
  // The oils need 144.05 g at these SAP values.
  it('passes the amount Bramble Berry gives', () => {
    expect(lyeCheck(mix, 144.02, oils, 5, 97)).toEqual({ status: 'ok', expected: 144.05, diffPct: 0 })
  })
  it('passes within 1% either way', () => {
    expect(lyeCheck(mix, 145.4, oils, 5, 97).status).toBe('ok')
    expect(lyeCheck(mix, 142.7, oils, 5, 97).status).toBe('ok')
  })
  it('flags more than 1% off, without saying which is right', () => {
    expect(lyeCheck(mix, 145.6, oils, 5, 97)).toMatchObject({ status: 'off', diffPct: 1.1 })
    expect(lyeCheck(mix, 142.4, oils, 5, 97)).toMatchObject({ status: 'off', diffPct: -1.1 })
  })
  it('catches a typo', () => {
    expect(lyeCheck(mix, 14.4, oils, 5, 97).status).toBe('off')
  })
  it('is incomplete when an oil has no SAP value', () => {
    expect(lyeCheck([...mix, oil('coffee', 'Coffee oil', 50)], 150, oils, 5, 97)).toEqual({
      status: 'incomplete',
      missing: ['Coffee oil'],
    })
  })
  it('is incomplete with no oils', () => {
    expect(lyeCheck([other('Goat milk', 300)], 150, oils, 5, 97)).toEqual({ status: 'incomplete', missing: [] })
  })
})

describe('lyeCheckLabel', () => {
  it('reads the result', () => {
    expect(lyeCheckLabel({ status: 'ok', expected: 144, diffPct: 0 })).toBe('Matches the oils (144.00 oz)')
    expect(lyeCheckLabel({ status: 'off', expected: 144, diffPct: 3.2 })).toBe(
      '3.2% more than the oils need (144.00 oz)',
    )
    expect(lyeCheckLabel({ status: 'off', expected: 144, diffPct: -2 })).toBe('2% less than the oils need (144.00 oz)')
    expect(lyeCheckLabel({ status: 'incomplete', missing: ['Coffee oil'] })).toBe(
      'Can’t check: Coffee oil has no SAP value',
    )
    expect(lyeCheckLabel({ status: 'incomplete', missing: [] })).toBe('Can’t check: no oils yet')
  })
})

describe('batchOz and oilPercent', () => {
  const items = [oil('olive', 'Olive', 600), oil('coconut', 'Coconut', 400), other('Goat milk', 322)]
  it('the batch is the oils’ total weight', () => {
    expect(batchOz(items)).toBe(1000)
  })
  it('each oil’s share of the batch', () => {
    expect(oilPercent(items[0]!, 1000)).toBe(60)
    expect(oilPercent(items[2]!, 1000)).toBeNull()
  })
})

describe('scaleRecipe', () => {
  const recipe = {
    ingredients: [
      { oil_id: 'olive', name: 'Olive', oz: 600 },
      { oil_id: 'coconut', name: 'Coconut', oz: 400 },
      { oil_id: null, name: 'Goat milk', oz: 322 },
    ],
    lye_oz: 144,
    bars_per_batch: 10,
  }
  it('scales every amount, the lye and the bars to the batch', () => {
    expect(scaleRecipe(recipe, 1500)).toEqual({
      ingredients: [
        { oil_id: 'olive', name: 'Olive', oz: 900 },
        { oil_id: 'coconut', name: 'Coconut', oz: 600 },
        { oil_id: null, name: 'Goat milk', oz: 483 },
      ],
      lyeOz: 216,
      barsEstimate: 15,
    })
  })
  it('rounds to a hundredth of an ounce', () => {
    expect(scaleRecipe(recipe, 333).lyeOz).toBe(47.95)
    expect(scaleRecipe(recipe, 333).ingredients[2]!.oz).toBe(107.23)
  })
  it('a scaled make still passes the check', () => {
    const scaled = scaleRecipe({ ...recipe, lye_oz: 144.02 }, 2345)
    expect(lyeCheck(scaled.ingredients, scaled.lyeOz, oils, 5, 97).status).toBe('ok')
  })
  it('no bars estimate without the recipe’s usual bars', () => {
    expect(scaleRecipe({ ...recipe, bars_per_batch: null }, 1000).barsEstimate).toBeNull()
  })
})

describe('readIngredients', () => {
  it('reads stored ingredients and skips anything malformed', () => {
    expect(readIngredients([{ oil_id: 'a', name: 'Olive', oz: 5 }, { name: 'Milk', oz: 3 }, 'x', null])).toEqual([
      { oil_id: 'a', name: 'Olive', oz: 5 },
      { oil_id: null, name: 'Milk', oz: 3 },
    ])
    expect(readIngredients(null)).toEqual([])
  })
})

describe('milkInIngredients', () => {
  it('adds up ingredients named milk that aren’t oils', () => {
    expect(milkInIngredients([oil('olive', 'Olive', 600), other('Goat milk', 322.5), other('Lavender', 30)])).toBe(
      322.5,
    )
    expect(milkInIngredients([oil('olive', 'Olive', 600), other('Water', 300)])).toBeNull()
  })
})

describe('dates and labels', () => {
  it('ready after the cure time', () => {
    expect(readyDate('2026-12-09', 42)).toBe('2027-01-20')
  })
  it('cure time in weeks when it’s whole weeks', () => {
    expect(cureLabel(42)).toBe('6 weeks')
    expect(cureLabel(7)).toBe('1 week')
    expect(cureLabel(30)).toBe('30 days')
    expect(cureLabel(0)).toBe('no cure')
  })
  it('status', () => {
    const today = '2026-12-09'
    expect(soapStatus({ ready_on: '2026-12-10', finished_on: null }, today)).toBe('curing')
    expect(soapStatus({ ready_on: '2026-12-09', finished_on: null }, today)).toBe('ready')
    expect(soapStatus({ ready_on: '2026-12-01', finished_on: '2026-12-05' }, today)).toBe('finished')
  })
  it('bars counted, else estimated', () => {
    expect(makeBars({ bars: 22, bars_estimate: 24 })).toEqual({ bars: 22, estimated: false })
    expect(makeBars({ bars: null, bars_estimate: 24 })).toEqual({ bars: 24, estimated: true })
    expect(makeBars({ bars: null, bars_estimate: null })).toBeNull()
    expect(barsLabel({ bars: 24, estimated: true })).toBe('About 24 bars')
    expect(barsLabel({ bars: 1, estimated: false })).toBe('1 bar')
  })
})

describe('parsing', () => {
  it('ounces', () => {
    expect(parseOz('')).toEqual({ ok: true, value: null })
    expect(parseOz('12,341')).toEqual({ ok: true, value: 12.34 })
    expect(parseOz('0.001', 'Lye')).toEqual({ ok: false, message: 'Lye must be at least 0.01 oz' })
    expect(parseOz('4001').ok).toBe(false)
    expect(parseOz('0').ok).toBe(false)
    expect(parseOz('abc', 'Lye')).toEqual({ ok: false, message: 'Lye must be a number of ounces above 0' })
  })
  it('percent', () => {
    expect(parsePercent('5%', 0, 30)).toBe(5)
    expect(parsePercent('97', 50, 100)).toBe(97)
    expect(parsePercent('31', 0, 30)).toBeNull()
    expect(parsePercent('', 0, 30)).toBeNull()
  })
})

describe('ingredient rows', () => {
  const farmOils = [
    { id: 'olive', name: 'Pomace olive oil' },
    { id: 'coconut', name: 'Coconut oil' },
  ]
  it('a name matching an oil becomes that oil; others take no lye', () => {
    const rows = [newRow('coconut OIL', '400'), newRow('Goat milk', '322'), newRow('', '')]
    expect(fromRows(rows, farmOils)).toEqual({
      ok: true,
      ingredients: [
        { oil_id: 'coconut', name: 'Coconut oil', oz: 400 },
        { oil_id: null, name: 'Goat milk', oz: 322 },
      ],
    })
  })
  it('needs a name and ounces', () => {
    expect(fromRows([newRow('', '30')], farmOils)).toEqual({ ok: false, message: 'Every ingredient needs a name' })
    expect(fromRows([newRow('Lavender', '')], farmOils)).toEqual({ ok: false, message: 'How many ounces of Lavender?' })
    expect(fromRows([newRow('Lavender', 'x')], farmOils).ok).toBe(false)
  })
  it('reads what it can while typing', () => {
    expect(readRows([newRow('Coconut oil', '400'), newRow('Lav', '')], farmOils)).toEqual([
      { oil_id: 'coconut', name: 'Coconut oil', oz: 400 },
    ])
  })
  it('round-trips and scales', () => {
    const rows = toRows([{ oil_id: 'olive', name: 'Pomace olive oil', oz: 600 }])
    expect(rows[0]).toMatchObject({ name: 'Pomace olive oil', oz: '600' })
    expect(scaleRows(rows, 1.5)[0]).toMatchObject({ oz: '900' })
    expect(oilNamed(' pomace olive oil ', farmOils)?.id).toBe('olive')
  })
})

describe('oil limits', () => {
  const limits = [
    { id: 'coconut', max_pct: 15, limit_note: 'More dries the skin' },
    { id: 'beeswax', max_pct: 7, limit_note: null },
    { id: 'olive', max_pct: null, limit_note: null },
  ]
  it('warns when an oil is more of the batch than its limit', () => {
    expect(oilLimitWarning(oil('coconut', 'Coconut oil', 8), 40, limits)).toBe(
      'over its 15% limit. More dries the skin',
    )
    expect(oilLimitWarning(oil('beeswax', 'Beeswax', 4), 40, limits)).toBe('over its 7% limit')
  })
  it('is quiet at or under the limit, with no limit, and for ingredients that aren’t oils', () => {
    expect(oilLimitWarning(oil('coconut', 'Coconut oil', 6), 40, limits)).toBeNull()
    expect(oilLimitWarning(oil('olive', 'Olive', 40), 40, limits)).toBeNull()
    expect(oilLimitWarning(other('Goat milk', 40), 40, limits)).toBeNull()
  })
  it('sums up an oil', () => {
    expect(oilSummary({ sap_naoh: 0.1727, max_pct: 15, price_per_oz_cents: 40 })).toBe(
      'SAP 0.1727 · Up to 15% · $0.40/oz',
    )
    expect(oilSummary({ sap_naoh: null, max_pct: 100, price_per_oz_cents: null })).toBe('No SAP value')
  })
})

describe('the recipe calculator', () => {
  const farmOils = [
    { id: 'olive', name: 'Pomace olive oil' },
    { id: 'coconut', name: 'Coconut oil' },
    { id: 'castor', name: 'Castor oil' },
  ]
  it('turns shares into ounces for the weight of oils', () => {
    const rows = [
      newShareRow('Pomace olive oil', '6'),
      newShareRow('Coconut oil', '3'),
      newShareRow('Castor oil', '1'),
      newShareRow('Fragrance', '0.3'),
    ]
    expect(fromShares(rows, farmOils, 40)).toEqual({
      ok: true,
      ingredients: [
        { oil_id: 'olive', name: 'Pomace olive oil', oz: 24, parts: 6 },
        { oil_id: 'coconut', name: 'Coconut oil', oz: 12, parts: 3 },
        { oil_id: 'castor', name: 'Castor oil', oz: 4, parts: 1 },
        { oil_id: null, name: 'Fragrance', oz: 1.2, parts: 0.3 },
      ],
    })
  })
  it('needs an oil, a name and a share', () => {
    expect(fromShares([newShareRow('Fragrance', '1')], farmOils, 40)).toEqual({
      ok: false,
      message: 'Add at least one oil from the farm’s list',
    })
    expect(fromShares([newShareRow('Coconut oil', '')], farmOils, 40)).toEqual({
      ok: false,
      message: 'How much Coconut oil?',
    })
    expect(fromShares([newShareRow('Coconut oil', 'x')], farmOils, 40).ok).toBe(false)
  })
  it('reads what it can while typing', () => {
    expect(readShares([newShareRow('Coconut oil', '1'), newShareRow('Lav', '')], farmOils, 16)).toEqual([
      { oil_id: 'coconut', name: 'Coconut oil', oz: 16, parts: 1 },
    ])
  })
  it('shows each ingredient as a percent of the oils', () => {
    const items = [
      { oil_id: 'olive', name: 'Olive', oz: 24, parts: 6 },
      { oil_id: 'coconut', name: 'Coconut', oz: 16, parts: 4 },
      { oil_id: null, name: 'Fragrance', oz: 1.2, parts: 0.3 },
    ]
    expect(items.map((i) => sharePercent(i, items))).toEqual([60, 40, 3])
  })
  it('works out the milk from the lye like Bramble Berry', () => {
    // Bramble Berry, 16 oz coconut oil at 5% superfat: 2.71 oz lye, 6.05 oz liquid.
    expect(milkForLye(2.71, 31)).toBeCloseTo(6.03, 2)
    expect(milkForLye(3, 33)).toBe(6.09)
  })
  it('leaves the worked-out milk out of the rows, and reopens with the shares typed', () => {
    const saved = [
      { oil_id: 'olive', name: 'Olive', oz: 24, parts: 6 },
      { oil_id: null, name: 'Goat milk', oz: 12, liquid: true },
    ]
    expect(toShareRows(saved).map((r) => [r.name, r.share])).toEqual([['Olive', '6']])
    // Older recipes typed milk in by hand; it's still the liquid.
    expect(isLiquid({ oil_id: null, name: 'Goat milk', oz: 12 })).toBe(true)
    expect(toShareRows([{ oil_id: 'olive', name: 'Olive', oz: 24 }])[0]!.share).toBe('24')
  })
  it('keeps shares and the liquid flag when saved and read back', () => {
    const items = [
      { oil_id: 'olive', name: 'Olive', oz: 24, parts: 6 },
      { oil_id: null, name: 'Goat milk', oz: 12, liquid: true },
    ]
    expect(readIngredients(writeIngredients(items))).toEqual(items)
  })
})

describe('soapValueSummary', () => {
  const recipe = (id: string, name: string) => ({ id, name, price_per_bar_cents: null }) as SoapRecipe
  const make = (over: Partial<SoapMake>) =>
    ({
      id: Math.random().toString(),
      soap_recipe_id: 'oat',
      made_on: '2026-10-01',
      finished_on: null,
      bars: null,
      bars_estimate: null,
      price_per_bar_cents: null,
      ...over,
    }) as SoapMake
  const recipes = [recipe('oat', 'Oatmeal'), recipe('lav', 'Lavender')]

  it('values counted and estimated bars, and counts what it could not value', () => {
    const s = soapValueSummary(
      recipes,
      [
        // Counted: 10 bars at $6.00.
        make({ soap_recipe_id: 'lav', bars: 10, bars_estimate: 12, price_per_bar_cents: 600, made_on: '2026-09-05' }),
        // Estimated: 12 bars at $7.00, finished.
        make({ bars_estimate: 12, price_per_bar_cents: 700, finished_on: '2026-10-20' }),
        // Counted but no price.
        make({ bars: 8 }),
        // No bars at all.
        make({ soap_recipe_id: 'lav', price_per_bar_cents: 600 }),
        // Last year, still on hand: 5 bars at $5.00.
        make({ made_on: '2025-12-01', bars: 5, price_per_bar_cents: 500 }),
      ],
      2026,
    )
    expect(s.made).toEqual({
      cents: 6000 + 8400,
      bars: 30,
      makes: 4,
      estimated: 1,
      valueEstimated: true,
      unpriced: 1,
      uncounted: 1,
    })
    expect(s.onHand).toEqual({
      cents: 6000 + 2500,
      bars: 23,
      makes: 4,
      estimated: 0,
      valueEstimated: false,
      unpriced: 1,
      uncounted: 1,
    })
    expect(s.byRecipe.map((r) => [r.recipe.name, r.cents, r.bars, r.makes])).toEqual([
      ['Oatmeal', 8400, 20, 2],
      ['Lavender', 6000, 10, 2],
    ])
    expect(s.byMonth.map((m) => [m.month, m.cents, m.makes])).toEqual([
      [10, 8400, 3],
      [9, 6000, 1],
    ])
  })

  it('marks a value as estimated only when estimated bars went into it', () => {
    const s = soapValueSummary(
      recipes,
      [make({ bars: 10, price_per_bar_cents: 600 }), make({ bars_estimate: 12 })],
      2026,
    )
    expect(s.made).toMatchObject({ cents: 6000, estimated: 1, valueEstimated: false, unpriced: 1 })
  })
})
