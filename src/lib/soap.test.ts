import { describe, expect, it } from 'vitest'
import {
  barsLabel,
  batchGrams,
  cureLabel,
  expectedLye,
  lyeCheck,
  lyeCheckLabel,
  makeBars,
  milkInIngredients,
  oilPercent,
  parseGrams,
  parsePercent,
  readIngredients,
  readyDate,
  scaleRecipe,
  soapStatus,
  type Ingredient,
  fromRows,
  newRow,
  oilNamed,
  readRows,
  scaleRows,
  toRows,
} from './soap'

// SAP values from docs/soap-oils.md, matched to Bramble Berry.
const oils = [
  { id: 'olive', name: 'Pomace olive oil', sap_naoh: 0.13 },
  { id: 'coconut', name: 'Coconut oil', sap_naoh: 0.1727 },
  { id: 'coffee', name: 'Coffee oil', sap_naoh: null },
]
const oil = (oil_id: string, name: string, grams: number): Ingredient => ({ oil_id, name, grams })
const other = (name: string, grams: number): Ingredient => ({ oil_id: null, name, grams })

describe('expectedLye matches Bramble Berry', () => {
  // The two mixes checked by hand against Bramble Berry's calculator in docs/soap-oils.md.
  it('coconut oil 1000 g at 5% superfat needs 169.1 g', () => {
    const r = expectedLye([oil('coconut', 'Coconut oil', 1000)], oils, 5, 97)
    expect('grams' in r && r.grams).toBeCloseTo(169.1, 1)
  })
  it('olive 600 g + coconut 400 g at 5% superfat needs 144.02 g', () => {
    const r = expectedLye([oil('olive', 'Pomace olive oil', 600), oil('coconut', 'Coconut oil', 400)], oils, 5, 97)
    expect('grams' in r && r.grams).toBeCloseTo(144.02, 1)
  })
  it('ingredients that aren’t oils take no lye', () => {
    const r = expectedLye(
      [oil('coconut', 'Coconut oil', 1000), other('Goat milk', 380), other('Lavender', 30)],
      oils,
      5,
      97,
    )
    expect('grams' in r && r.grams).toBeCloseTo(169.1, 1)
  })
  it('less pure lye means weighing out more', () => {
    const at97 = expectedLye([oil('coconut', 'Coconut oil', 1000)], oils, 0, 97)
    const at100 = expectedLye([oil('coconut', 'Coconut oil', 1000)], oils, 0, 100)
    expect('grams' in at100 && at100.grams).toBeCloseTo(172.7, 5)
    expect('grams' in at97 && at97.grams).toBeCloseTo(178.04, 1)
  })
})

describe('lyeCheck', () => {
  const mix = [oil('olive', 'Pomace olive oil', 600), oil('coconut', 'Coconut oil', 400)]
  // The oils need 144.05 g at these SAP values.
  it('passes the amount Bramble Berry gives', () => {
    expect(lyeCheck(mix, 144.02, oils, 5, 97)).toEqual({ status: 'ok', expected: 144, diffPct: 0 })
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
    expect(lyeCheckLabel({ status: 'ok', expected: 144, diffPct: 0 })).toBe('Matches the oils (144.0 g)')
    expect(lyeCheckLabel({ status: 'off', expected: 144, diffPct: 3.2 })).toBe('3.2% more than the oils need (144.0 g)')
    expect(lyeCheckLabel({ status: 'off', expected: 144, diffPct: -2 })).toBe('2% less than the oils need (144.0 g)')
    expect(lyeCheckLabel({ status: 'incomplete', missing: ['Coffee oil'] })).toBe(
      'Can’t check: Coffee oil has no SAP value',
    )
    expect(lyeCheckLabel({ status: 'incomplete', missing: [] })).toBe('Can’t check: no oils yet')
  })
})

describe('batchGrams and oilPercent', () => {
  const items = [oil('olive', 'Olive', 600), oil('coconut', 'Coconut', 400), other('Goat milk', 322)]
  it('the batch is the oils’ total weight', () => {
    expect(batchGrams(items)).toBe(1000)
  })
  it('each oil’s share of the batch', () => {
    expect(oilPercent(items[0]!, 1000)).toBe(60)
    expect(oilPercent(items[2]!, 1000)).toBeNull()
  })
})

describe('scaleRecipe', () => {
  const recipe = {
    ingredients: [
      { oil_id: 'olive', name: 'Olive', grams: 600 },
      { oil_id: 'coconut', name: 'Coconut', grams: 400 },
      { oil_id: null, name: 'Goat milk', grams: 322 },
    ],
    lye_grams: 144,
    bars_per_batch: 10,
  }
  it('scales every amount, the lye and the bars to the batch', () => {
    expect(scaleRecipe(recipe, 1500)).toEqual({
      ingredients: [
        { oil_id: 'olive', name: 'Olive', grams: 900 },
        { oil_id: 'coconut', name: 'Coconut', grams: 600 },
        { oil_id: null, name: 'Goat milk', grams: 483 },
      ],
      lyeGrams: 216,
      barsEstimate: 15,
    })
  })
  it('rounds to a tenth of a gram', () => {
    expect(scaleRecipe(recipe, 333).lyeGrams).toBe(48)
    expect(scaleRecipe(recipe, 333).ingredients[2]!.grams).toBe(107.2)
  })
  it('a scaled make still passes the check', () => {
    const scaled = scaleRecipe({ ...recipe, lye_grams: 144.02 }, 2345)
    expect(lyeCheck(scaled.ingredients, scaled.lyeGrams, oils, 5, 97).status).toBe('ok')
  })
  it('no bars estimate without the recipe’s usual bars', () => {
    expect(scaleRecipe({ ...recipe, bars_per_batch: null }, 1000).barsEstimate).toBeNull()
  })
})

describe('readIngredients', () => {
  it('reads stored ingredients and skips anything malformed', () => {
    expect(readIngredients([{ oil_id: 'a', name: 'Olive', grams: 5 }, { name: 'Milk', grams: 3 }, 'x', null])).toEqual([
      { oil_id: 'a', name: 'Olive', grams: 5 },
      { oil_id: null, name: 'Milk', grams: 3 },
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
  it('grams', () => {
    expect(parseGrams('')).toEqual({ ok: true, value: null })
    expect(parseGrams('12,55')).toEqual({ ok: true, value: 12.6 })
    expect(parseGrams('0').ok).toBe(false)
    expect(parseGrams('abc', 'Lye')).toEqual({ ok: false, message: 'Lye must be a number of grams above 0' })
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
        { oil_id: 'coconut', name: 'Coconut oil', grams: 400 },
        { oil_id: null, name: 'Goat milk', grams: 322 },
      ],
    })
  })
  it('needs a name and grams', () => {
    expect(fromRows([newRow('', '30')], farmOils)).toEqual({ ok: false, message: 'Every ingredient needs a name' })
    expect(fromRows([newRow('Lavender', '')], farmOils)).toEqual({ ok: false, message: 'How many grams of Lavender?' })
    expect(fromRows([newRow('Lavender', 'x')], farmOils).ok).toBe(false)
  })
  it('reads what it can while typing', () => {
    expect(readRows([newRow('Coconut oil', '400'), newRow('Lav', '')], farmOils)).toEqual([
      { oil_id: 'coconut', name: 'Coconut oil', grams: 400 },
    ])
  })
  it('round-trips and scales', () => {
    const rows = toRows([{ oil_id: 'olive', name: 'Pomace olive oil', grams: 600 }])
    expect(rows[0]).toMatchObject({ name: 'Pomace olive oil', grams: '600' })
    expect(scaleRows(rows, 1.5)[0]).toMatchObject({ grams: '900' })
    expect(oilNamed(' pomace olive oil ', farmOils)?.id).toBe('olive')
  })
})
