import { describe, expect, it } from 'vitest'
import { buildEvents, needsAttention, type CalendarInput } from './calendar'
import type { Goat } from './goats'

const goat = (id: string, over: Partial<Goat> = {}): Goat =>
  ({
    id,
    herd_id: 'h',
    barn_name: id,
    registered_name: null,
    sex: 'doe',
    status: 'active',
    birth_date: null,
    ...over,
  }) as Goat

const base: CalendarInput = {
  goats: [goat('Ina'), goat('Clover'), goat('Rex', { sex: 'buck' }), goat('Sold', { status: 'sold' })],
  breeding: { heats: [], breedings: [], checks: [], kiddings: [] },
  careTypes: [
    {
      id: 'hoof',
      herd_id: 'h',
      name: 'Hoof trim',
      interval_days: 56,
      dose_unit: null,
      sort_order: 1,
      archived: false,
      created_at: '',
    },
  ],
  careEvents: [],
  treatments: [],
  lactations: [],
  tests: [],
  today: '2026-10-21',
}
const breeding = (doe_id: string, bred_on: string) =>
  ({
    id: `b-${doe_id}`,
    herd_id: 'h',
    doe_id,
    buck_id: 'Rex',
    method: 'hand',
    bred_on,
    exposure_end: null,
    service_fee_cents: null,
    notes: null,
    created_by: null,
    created_at: '',
  }) as const
const lactation = (goat_id: string, freshened_on: string) => ({
  id: `l-${goat_id}`,
  herd_id: 'h',
  goat_id,
  lactation_number: 1,
  freshened_on,
  dried_off_on: null,
  notes: null,
  created_by: null,
  created_at: '',
  official_days: null,
  official_milk_g: null,
  official_fat_g: null,
  official_protein_g: null,
  official_305_milk_g: null,
  official_305_fat_g: null,
  official_305_protein_g: null,
})

const summary = (events: ReturnType<typeof buildEvents>) =>
  events.map((e) => `${e.date} ${e.kind} ${e.title}${e.overdue ? ' (overdue)' : ''}`)

describe('buildEvents', () => {
  it('shows a pregnancy: check, dry-off, due date, and the 305-day mark', () => {
    const input = {
      ...base,
      breeding: { ...base.breeding, breedings: [breeding('Ina', '2026-10-01')] },
      lactations: [lactation('Ina', '2026-03-01')],
    }
    expect(summary(buildEvents(input, '2026-10-01', '2027-03-31'))).toEqual([
      '2026-10-01 bred Ina bred to Rex',
      '2026-10-22 heat Ina: back in heat?',
      '2026-10-31 preg-check Pregnancy check Ina',
      '2026-12-30 dry-off Dry off Ina',
      '2026-12-31 dim-305 Ina reaches 305 days in milk',
      '2027-02-28 kidding-due Ina due to kid',
    ])
  })

  it('stops asking for a pregnancy check two months after breeding', () => {
    const input = { ...base, breeding: { ...base.breeding, breedings: [breeding('Ina', '2026-07-01')] } }
    expect(buildEvents(input, '2026-10-01', '2026-10-31').map((e) => e.kind)).not.toContain('preg-check')
  })

  it('brings overdue things forward to today', () => {
    const input = {
      ...base,
      careEvents: [
        {
          id: 'c',
          herd_id: 'h',
          goat_id: 'Clover',
          care_type_id: 'hoof',
          done_on: '2026-08-01',
          dose: null,
          notes: null,
          created_by: null,
          created_at: '',
        },
      ],
    }
    const events = buildEvents(input, '2026-10-21', '2026-10-31')
    expect(summary(events)).toEqual(['2026-10-21 care-due Hoof trim: Clover (overdue)'])
    expect(needsAttention(events, '2026-10-21')).toHaveLength(1)
  })

  it("repeats an open doe's heat cycle across the range", () => {
    const input = {
      ...base,
      breeding: {
        ...base.breeding,
        heats: [
          {
            id: 'h1',
            herd_id: 'h',
            goat_id: 'Ina',
            observed_on: '2026-10-10',
            signs: null,
            created_by: null,
            created_at: '',
          },
        ],
      },
    }
    expect(
      buildEvents(input, '2026-10-21', '2026-12-31')
        .filter((e) => e.kind === 'heat')
        .map((e) => e.date),
    ).toEqual(['2026-10-31', '2026-11-21', '2026-12-12'])
  })

  it('says when withheld milk is OK again', () => {
    const input = {
      ...base,
      treatments: [
        {
          id: 't',
          herd_id: 'h',
          goat_id: 'Ina',
          started_on: '2026-10-20',
          ended_on: null,
          reason: 'Mastitis',
          medication: 'Penicillin',
          dose: null,
          route: null,
          lot_number: null,
          milk_withdrawal_days: 5,
          notes: null,
          created_by: null,
          created_at: '',
        },
      ],
    }
    const events = buildEvents(input, '2026-10-20', '2026-10-31')
    expect(summary(events)).toEqual([
      '2026-10-20 treated Ina: Penicillin',
      "2026-10-26 withdrawal-ends Ina's milk OK again",
    ])
  })

  it('groups care logged for many goats on one day', () => {
    const careEvents = ['Ina', 'Clover', 'Rex'].map((goat_id) => ({
      id: goat_id,
      herd_id: 'h',
      goat_id,
      care_type_id: 'hoof',
      done_on: '2026-10-15',
      dose: null,
      notes: null,
      created_by: null,
      created_at: '',
    }))
    const done = buildEvents({ ...base, careEvents }, '2026-10-15', '2026-10-15')
    expect(done).toHaveLength(1)
    expect(done[0]).toMatchObject({ title: 'Hoof trim: 3 goats', detail: 'Clover, Ina, Rex', done: true })
  })

  it('leaves out goats no longer in the herd', () => {
    const careEvents = [
      {
        id: 'c',
        herd_id: 'h',
        goat_id: 'Sold',
        care_type_id: 'hoof',
        done_on: '2026-10-01',
        dose: null,
        notes: null,
        created_by: null,
        created_at: '',
      },
    ]
    expect(
      buildEvents({ ...base, careEvents }, '2026-10-02', '2027-01-01').filter((e) => e.kind === 'care-due'),
    ).toEqual([])
  })

  it('shows chores coming due and done, but not ones never recorded or hidden', () => {
    const chore = (id: string, name: string, interval_days: number, hidden = false) => ({
      id,
      herd_id: 'h',
      name,
      interval_days,
      hidden,
      sort_order: 1,
      created_by: null,
      created_at: '',
    })
    const done = (chore_id: string, done_on: string) => ({
      id: `${chore_id}-${done_on}`,
      herd_id: 'h',
      chore_id,
      done_on,
      notes: null,
      created_by: null,
      created_at: '',
    })
    const input = {
      ...base,
      chores: [
        chore('water', 'Fill waterers', 14),
        chore('coop', 'Clean coop', 30),
        chore('stalls', 'Clean stalls', 30),
        chore('old', 'Old chore', 7, true),
      ],
      choresDone: [done('water', '2026-10-01'), done('stalls', '2026-10-20'), done('old', '2026-10-01')],
    }
    const events = buildEvents(input, '2026-10-21', '2026-11-30')
    expect(summary(events)).toEqual([
      '2026-10-21 chore-due Fill waterers (overdue)',
      '2026-11-19 chore-due Clean stalls',
    ])
    expect(events.every((e) => e.group === 'chores' && e.href === '/chores')).toBe(true)
    expect(summary(buildEvents(input, '2026-10-20', '2026-10-20'))).toEqual(['2026-10-20 chore-done Clean stalls done'])
  })
  it('shows cheese coming ready, but not fresh cheese or finished makes', () => {
    const make = (id: string, made_on: string, ready_on: string, finished_on: string | null = null) => ({
      id,
      herd_id: 'h',
      cheese_type_id: 't',
      made_on,
      ready_on,
      milk_gallons: null,
      milk_treatment: null,
      price_per_oz_cents: null,
      weight_oz: null,
      notes: null,
      finished_on,
      created_by: null,
      created_at: '',
    })
    const input = {
      ...base,
      cheeseTypes: [
        {
          id: 't',
          herd_id: 'h',
          name: 'Feta',
          aging_days: 60,
          price_per_oz_cents: null,
          yield_pct: null,
          hidden: false,
          sort_order: 1,
          created_by: null,
          created_at: '',
        },
      ],
      cheeseMakes: [
        make('aging', '2026-09-01', '2026-10-31'),
        make('fresh', '2026-10-21', '2026-10-21'),
        make('done', '2026-09-01', '2026-10-25', '2026-10-21'),
      ],
    }
    const events = buildEvents(input, '2026-10-21', '2026-11-30')
    expect(events.map((e) => e.href)).toEqual(['/cheese/makes/aging'])
  })
  it('shows soap coming ready, and past ready dates as records, not finished makes', () => {
    const make = (id: string, made_on: string, ready_on: string, finished_on: string | null = null) => ({
      id,
      herd_id: 'h',
      soap_recipe_id: 'r',
      made_on,
      ready_on,
      ingredients: [],
      lye_oz: 5.76,
      superfat_pct: 5,
      milk_oz: null,
      bars: null,
      bars_estimate: null,
      price_per_bar_cents: null,
      notes: null,
      finished_on,
      created_by: null,
      created_at: '',
    })
    const recipe = {
      id: 'r',
      herd_id: 'h',
      name: 'Goat milk bar',
      ingredients: [],
      lye_oz: 5.76,
      lye_concentration_pct: 31,
      superfat_pct: 5,
      cure_days: 42,
      bars_per_batch: 10,
      price_per_bar_cents: 600,
      steps: null,
      hidden: false,
      created_by: null,
      created_at: '',
    }
    const input = {
      ...base,
      soapRecipes: [recipe],
      soapMakes: [
        make('curing', '2026-10-01', '2026-11-12'),
        make('cured', '2026-09-01', '2026-10-13'),
        make('done', '2026-09-10', '2026-10-22', '2026-10-21'),
      ],
    }
    const events = buildEvents(input, '2026-10-01', '2026-11-30')
    expect(events.map((e) => [e.href, e.title, e.group, e.done])).toEqual([
      ['/soap/makes/cured', 'Goat milk bar (Sep 1, 2026) ready', 'soap', true],
      ['/soap/makes/curing', 'Goat milk bar (Oct 1, 2026) ready', 'soap', false],
    ])
  })
})
