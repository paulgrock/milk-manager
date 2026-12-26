import { readFile } from 'node:fs/promises'
import { admin, createUser, deleteUser, expect, signInContext, test } from './fixtures.ts'
import { addGoat, isoDate } from './seed.ts'

const year = Number(isoDate().slice(0, 4))

async function addEntry(
  page: import('@playwright/test').Page,
  type: 'Income' | 'Expense',
  fields: { category?: string; amount: string; what?: string; party?: string },
) {
  await page.getByRole('button', { name: type, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: `Add ${type.toLowerCase()}` })
  if (fields.category) {
    await dialog.getByRole('combobox', { name: 'Category' }).click()
    await page.getByRole('option', { name: fields.category }).click()
  }
  await dialog.getByLabel('Amount').fill(fields.amount)
  if (fields.what) await dialog.getByLabel('What for').fill(fields.what)
  if (fields.party) await dialog.getByLabel(type === 'Income' ? 'From' : 'Paid to').fill(fields.party)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
}

test('records income and expenses and totals the year', async ({ page, herd }) => {
  await page.goto('/finances')
  await expect(page.getByText(`No income or expenses in ${year} yet.`)).toBeVisible()
  // A herd that hasn't made cheese or soap gets no cheese or soap card.
  await expect(page.getByRole('heading', { name: 'Cheese' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Soap' })).toHaveCount(0)
  // Nor a milk cost card without milk.
  await expect(page.getByRole('heading', { name: 'Milk cost per gallon' })).toHaveCount(0)

  await addEntry(page, 'Expense', { amount: '120.50', what: 'Alfalfa pellets', party: 'Feed store' })
  await addEntry(page, 'Expense', { category: 'Vet and medicine', amount: '$85' })
  await addEntry(page, 'Income', { category: 'Kid sales', amount: '1,200', what: 'Two doelings' })

  await expect(page.getByText('$1,200.00').first()).toBeVisible()
  await expect(page.getByText('$205.50').first()).toBeVisible()
  await expect(page.getByText(`Profit ${year}`)).toBeVisible()
  await expect(page.getByText('$994.50').first()).toBeVisible()
  await expect(page.getByRole('button', { name: /Alfalfa pellets.*Feed · Feed store.*−\$120\.50/ })).toBeVisible()

  // Edit an entry, then delete one.
  await page.getByRole('button', { name: /Alfalfa pellets/ }).click()
  await page.getByRole('dialog', { name: 'Edit entry' }).getByLabel('Amount').fill('100')
  await page.getByRole('dialog', { name: 'Edit entry' }).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: /Alfalfa pellets.*−\$100\.00/ })).toBeVisible()
  await page.getByRole('button', { name: /Vet and medicine/ }).click()
  await page.getByRole('dialog', { name: 'Edit entry' }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText(`Profit ${year}`)).toBeVisible()
  await expect(page.getByText('$1,100.00').first()).toBeVisible()

  const saved = await admin
    .from('finance_entries')
    .select('kind, category, amount_cents')
    .eq('herd_id', herd.id)
    .order('amount_cents')
  expect(saved.data).toEqual([
    { kind: 'expense', category: 'feed', amount_cents: 10000 },
    { kind: 'income', category: 'kid_sale', amount_cents: 120000 },
  ])
})

test('exports the year as a CSV for the tax preparer', async ({ page, herd }) => {
  await admin.from('finance_entries').insert([
    {
      herd_id: herd.id,
      kind: 'expense',
      category: 'feed',
      occurred_on: `${year}-02-01`,
      amount_cents: 4550,
      description: 'Hay, 5 bales',
      party: 'Smith, J',
    },
    { herd_id: herd.id, kind: 'income', category: 'milk', occurred_on: `${year}-03-01`, amount_cents: 2000 },
    { herd_id: herd.id, kind: 'income', category: 'milk', occurred_on: `${year - 1}-12-01`, amount_cents: 999 },
  ])
  await page.goto('/finances')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(new RegExp(`finances-${year}\\.csv$`))
  const csv = await readFile((await file.path())!, 'utf8')
  expect(csv.split('\r\n')).toEqual([
    'Date,Type,Category,Amount,Signed amount,Description,Paid to / from,Goat,Notes',
    `${year}-02-01,Expense,Feed,45.50,-45.50,"Hay, 5 bales","Smith, J",,`,
    `${year}-03-01,Income,Milk sales,20.00,20.00,,,,`,
    '',
  ])

  // Earlier years are a pick away.
  await page.getByRole('combobox', { name: 'Year' }).click()
  await page.getByRole('option', { name: String(year - 1) }).click()
  await expect(page.getByText('$9.99').first()).toBeVisible()
})

test('a stud fee typed on a breeding can go in the books once', async ({ page, owner, herd }) => {
  const ina = await addGoat(owner, herd.id, { barn_name: 'Ina', sex: 'doe' })
  const rex = await addGoat(owner, herd.id, { registered_name: 'Rex Ridge Rocket', sex: 'buck', status: 'reference' })
  const { data: b } = await admin
    .from('breedings')
    .insert({ herd_id: herd.id, doe_id: ina.id, buck_id: rex.id, bred_on: isoDate(-5), service_fee_cents: 7500 })
    .select()
    .single()

  await page.goto('/finances')
  await expect(page.getByText('1 stud fee from breedings not in the books yet')).toBeVisible()
  await page.getByRole('button', { name: 'Add as expense' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add expense' })
  await expect(dialog.getByLabel('Amount')).toHaveValue('75.00')
  await expect(dialog.getByLabel('What for')).toHaveValue('Stud fee: Rex Ridge Rocket')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('stud fee from breedings not in the books yet')).toBeHidden()

  const entry = await admin
    .from('finance_entries')
    .select('category, amount_cents, breeding_id, goat_id')
    .eq('herd_id', herd.id)
    .single()
  expect(entry.data).toEqual({ category: 'stud_fee', amount_cents: 7500, breeding_id: b!.id, goat_id: ina.id })
})

test('marking a goat adopted offers to record the sale', async ({ page, owner, herd }) => {
  const kid = await addGoat(owner, herd.id, { barn_name: 'Ivy', sex: 'doe', birth_date: isoDate(-90) })
  await page.goto(`/goats/${kid.id}/edit`)
  await page.getByRole('combobox', { name: 'Status' }).click()
  await page.getByRole('option', { name: 'Adopted' }).click()
  await page.getByLabel('Date adopted').fill(isoDate())
  await page.getByRole('button', { name: 'Save changes' }).click()

  const dialog = page.getByRole('dialog', { name: 'Add income' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('combobox', { name: 'Category' })).toHaveText(/Kid sales/)
  await dialog.getByLabel('Amount').fill('450')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  await expect(page).not.toHaveURL(/recordSale/)

  // Her page shows the money tied to her.
  await expect(page.getByRole('heading', { name: 'Finances' })).toBeVisible()
  await expect(page.getByText('+$450.00').first()).toBeVisible()
})

test('helpers see no finances at all', async ({ browser, herd }) => {
  await admin
    .from('finance_entries')
    .insert({ herd_id: herd.id, kind: 'income', category: 'milk', occurred_on: isoDate(), amount_cents: 5000 })
  const helper = await createUser('helper')
  try {
    await admin
      .from('herd_members')
      .insert({ herd_id: herd.id, user_id: helper.id, role: 'helper', display_name: 'helper', email: helper.email })
    const ctx = await browser.newContext()
    await signInContext(ctx, helper)
    const page = await ctx.newPage()
    await page.goto('/')
    const nav = page.getByRole('navigation')
    await expect(nav.getByRole('link', { name: 'Calendar' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Finances' })).toHaveCount(0)
    await page.goto('/finances')
    await expect(page.getByText('Only owners can see finances.')).toBeVisible()
    await expect(page.getByText('$50.00')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Milk cost per gallon' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Import' })).toHaveCount(0)
    await ctx.close()
  } finally {
    await deleteUser(helper)
  }
})

test('soap sales are their own income category', async ({ page, herd }) => {
  await page.goto('/finances')
  await addEntry(page, 'Income', { category: 'Soap sales', amount: '36', what: 'Six bars' })
  await expect(page.getByRole('button', { name: /Six bars.*Soap sales.*\$36\.00/ })).toBeVisible()
  const saved = await admin.from('finance_entries').select('kind, category, amount_cents').eq('herd_id', herd.id)
  expect(saved.data).toEqual([{ kind: 'income', category: 'soap_sale', amount_cents: 3600 }])
})

test('the cheese card values the year’s makes and what’s on hand, by cheese and by month', async ({ page, herd }) => {
  const typeId = async (name: string) =>
    (await admin.from('cheese_types').select('id').eq('herd_id', herd.id).eq('name', name).single()).data!.id
  const [chevre, feta, tomme] = await Promise.all([typeId('Chèvre'), typeId('Feta'), typeId('Tomme')])
  await admin.from('cheese_types').update({ yield_pct: 10, price_per_oz_cents: 300 }).eq('id', feta)
  const make = (cheese_type_id: string, made_on: string, values: object) => ({
    herd_id: herd.id,
    cheese_type_id,
    made_on,
    ready_on: made_on,
    ...values,
  })
  await admin.from('cheese_makes').insert([
    // Weighed: 20 oz at $2.00 = $40.
    make(chevre, `${year}-01-10`, { weight_oz: 20, price_per_oz_cents: 200 }),
    // Estimated from 2 gal at 10%: 28 oz at $3.00 = $84; eaten already.
    make(feta, `${year}-02-05`, { milk_gallons: 2, price_per_oz_cents: 300, finished_on: `${year}-02-20` }),
    // Weighed, no price.
    make(tomme, `${year}-02-20`, { weight_oz: 12 }),
    // Last year's, still in the cave: 10 oz at $1.00.
    make(chevre, `${year - 1}-11-01`, { weight_oz: 10, price_per_oz_cents: 100 }),
  ])
  await admin.from('finance_entries').insert({
    herd_id: herd.id,
    kind: 'income',
    category: 'cheese_sale',
    occurred_on: `${year}-03-01`,
    amount_cents: 5000,
  })

  await page.goto('/finances')
  await expect(page.getByRole('heading', { name: 'Cheese' })).toBeVisible()
  await expect(page.getByText('Not counted in profit')).toBeVisible()
  await expect(page.getByTestId('cheese-made')).toHaveText(`Made in ${year}~$124.0060 oz · 3 makes`)
  await expect(page.getByTestId('cheese-on-hand')).toHaveText('On hand now$50.0042 oz · 3 makes')
  // Only the sale counts as income.
  await expect(page.getByText(`Cheese sales recorded ${year}$50.00`)).toBeVisible()
  await expect(page.getByText(`Profit ${year}`).locator('..')).toContainText('$50.00')

  const rows = page.getByRole('listitem').filter({ hasText: / oz · / })
  await expect(rows).toHaveText([
    /^Feta~\$84\.0028 oz · 1 make\$3\.00\/oz$/,
    /^Chèvre\$40\.0020 oz · 1 make$/,
    /^TommeNo price12 oz · 1 make$/,
  ])
  await expect(page.getByText('~ 1 of 3 makes estimated from their milk. 1 make has no price.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Set prices and yields' })).toHaveAttribute('href', '/cheese')

  await page.getByRole('tab', { name: 'By month' }).click()
  await expect(rows).toHaveText([/^February~\$84\.0040 oz · 2 makes$/, /^January\$40\.0020 oz · 1 make$/])
})

test('the soap card values the year’s bars and what’s on hand, by recipe and by month', async ({ page, herd }) => {
  const recipe = async (name: string, price_per_bar_cents: number | null) =>
    (
      await admin
        .from('soap_recipes')
        .insert({ herd_id: herd.id, name, lye_oz: 5, superfat_pct: 5, cure_days: 42, price_per_bar_cents })
        .select('id')
        .single()
    ).data!.id
  const [oatmeal, lavender, plain] = [
    await recipe('Oatmeal', 700),
    await recipe('Lavender', 600),
    await recipe('Plain', null),
  ]
  const make = (soap_recipe_id: string, made_on: string, values: object) => ({
    herd_id: herd.id,
    soap_recipe_id,
    made_on,
    ready_on: made_on,
    lye_oz: 5,
    superfat_pct: 5,
    ...values,
  })
  await admin.from('soap_makes').insert([
    // Counted: 10 bars at $6.00 = $60.
    make(lavender, `${year}-01-10`, { bars: 10, bars_estimate: 12, price_per_bar_cents: 600 }),
    // Not cut yet: about 12 bars at $7.00 = $84; sold out already.
    make(oatmeal, `${year}-02-05`, { bars_estimate: 12, price_per_bar_cents: 700, finished_on: `${year}-03-20` }),
    // Counted, no price.
    make(plain, `${year}-02-20`, { bars: 8 }),
    // Last year's, still on the shelf: 5 bars at $5.00.
    make(lavender, `${year - 1}-11-01`, { bars: 5, price_per_bar_cents: 500 }),
  ])
  await admin.from('finance_entries').insert({
    herd_id: herd.id,
    kind: 'income',
    category: 'soap_sale',
    occurred_on: `${year}-03-01`,
    amount_cents: 3000,
  })

  await page.goto('/finances')
  await expect(page.getByRole('heading', { name: 'Soap' })).toBeVisible()
  await expect(page.getByTestId('soap-made')).toHaveText(`Made in ${year}~$144.0030 bars · 3 makes`)
  await expect(page.getByTestId('soap-on-hand')).toHaveText('On hand now$85.0023 bars · 3 makes')
  // Only the sale counts as income.
  await expect(page.getByText(`Soap sales recorded ${year}$30.00`)).toBeVisible()
  await expect(page.getByText(`Profit ${year}`).locator('..')).toContainText('$30.00')

  const rows = page.getByRole('listitem').filter({ hasText: / bars? · / })
  await expect(rows).toHaveText([
    /^Oatmeal~\$84\.0012 bars · 1 make\$7\.00\/bar$/,
    /^Lavender\$60\.0010 bars · 1 make\$6\.00\/bar$/,
    /^PlainNo price8 bars · 1 make$/,
  ])
  await expect(
    page.getByText('~ 1 of 3 makes not counted yet, so their bars are estimated. 1 make has no price.'),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Set prices and bars' })).toHaveAttribute('href', '/soap')

  await page.getByRole('tab', { name: 'By month' }).click()
  await expect(rows).toHaveText([/^February~\$84\.0020 bars · 2 makes$/, /^January\$60\.0010 bars · 1 make$/])
})

/** A gallon of milk in grams. */
const GALLON_G = 3901
const milking = (herdId: string, goatId: string, milked_on: string, milking = 1) => ({
  herd_id: herdId,
  goat_id: goatId,
  milked_on,
  milking,
  weight_g: GALLON_G,
})

test('the milk cost card divides feed and running costs by the gallons milked', async ({ page, owner, herd }) => {
  const ina = await addGoat(owner, herd.id, { barn_name: 'Ina', sex: 'doe' })
  // Two years back, so none of it is ever in the last 12 months.
  const past = year - 2
  await admin.from('milk_weights').insert([
    // 10 gallons that year, from January 1.
    ...[`${past}-01-01`, `${past}-02-10`, `${past}-05-10`, `${past}-08-10`, `${past}-12-31`].flatMap((day) => [
      milking(herd.id, ina.id, day, 1),
      milking(herd.id, ina.id, day, 2),
    ]),
    // 2 gallons today.
    milking(herd.id, ina.id, isoDate(), 1),
    milking(herd.id, ina.id, isoDate(), 2),
  ])
  const expense = (category: string, occurred_on: string, amount_cents: number) => ({
    herd_id: herd.id,
    kind: 'expense' as const,
    category,
    occurred_on,
    amount_cents,
  })
  await admin
    .from('finance_entries')
    .insert([
      expense('feed', `${past}-02-01`, 10000),
      expense('minerals', `${past}-03-01`, 2000),
      expense('vet', `${past}-04-01`, 3000),
      expense('equipment', `${past}-05-01`, 50000),
      expense('feed', isoDate(), 1800),
    ])

  await page.goto('/finances')
  await expect(page.getByRole('heading', { name: 'Milk cost per gallon' })).toBeVisible()
  await expect(page.getByTestId('milk-feed-cost')).toContainText('$9.00')

  // Soap supplies have their own category and stay out of the milk's cost.
  await addEntry(page, 'Expense', { category: 'Cheese and soap supplies', amount: '40', what: 'Soap molds' })
  await expect(page.getByTestId('milk-left-out')).toContainText('Cheese and soap supplies$40.00')
  await expect(page.getByTestId('milk-running-cost')).toContainText('$9.00')

  await page.getByRole('combobox', { name: 'Year' }).click()
  await page.getByRole('option', { name: String(past) }).click()
  await expect(page.getByTestId('milk-gallons')).toHaveText('10 gal')
  await expect(page.getByTestId('milk-feed-cost')).toContainText('$12.00')
  await expect(page.getByTestId('milk-running-cost')).toContainText('$15.00')
  await expect(page.getByRole('list', { name: 'Running costs per gallon' }).getByRole('listitem')).toHaveText([
    /^Feed\$10\.00\$100\.00 in all$/,
    /^Vet and medicine\$3\.00\$30\.00 in all$/,
    /^Minerals and supplements\$2\.00\$20\.00 in all$/,
  ])
  await expect(page.getByTestId('milk-left-out')).toHaveText('Not includedEquipment$500.00')

  await page.getByRole('tab', { name: 'Last 12 months' }).click()
  await expect(page.getByTestId('milk-gallons')).toHaveText('2 gal')
  await expect(page.getByTestId('milk-feed-cost')).toContainText('$9.00')
})

test('the milk cost card starts at the first whole month of milk records', async ({ page, owner, herd }) => {
  const ina = await addGoat(owner, herd.id, { barn_name: 'Ina', sex: 'doe' })
  const past = year - 2
  await admin
    .from('milk_weights')
    .insert([`${past}-03-15`, `${past}-04-02`, `${past}-05-02`].map((day) => milking(herd.id, ina.id, day)))
  await admin.from('finance_entries').insert(
    [`${past}-02-01`, `${past}-04-10`].map((occurred_on) => ({
      herd_id: herd.id,
      kind: 'expense' as const,
      category: 'feed',
      occurred_on,
      amount_cents: 1000,
    })),
  )
  await page.goto('/finances')
  await page.getByRole('combobox', { name: 'Year' }).click()
  await page.getByRole('option', { name: String(past) }).click()
  await expect(page.getByText(`Since Apr 1, ${past}`)).toBeVisible()
  await expect(page.getByTestId('milk-gallons')).toHaveText('2 gal')
  await expect(page.getByTestId('milk-feed-cost')).toContainText('$5.00')

  await page.getByRole('tab', { name: 'Last 12 months' }).click()
  await expect(page.getByText('Not enough milk and expenses recorded in the last 12 months')).toBeVisible()
})

const FEED = 'pX2mQw8LkT0aR4vN1cY7bA'

/** A Money Manager export (Feed format 1) as a file to pick. */
function exportFile(version: number, transactions: object[]) {
  const snapshot = {
    format: 1,
    feed: FEED,
    version,
    changed_at: `${year}-03-20T14:05:11Z`,
    since: `${year}-01-01`,
    categories: [
      { id: '12', name: 'Farm' },
      { id: '31', name: 'Farm Equipment' },
    ],
    transactions,
  }
  return { name: 'farm.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)) }
}

const tractorSupply = (farm: string) => ({
  id: 't1',
  date: `${year}-03-10`,
  amount: `-${(Number(farm) + 49.99).toFixed(2)}`,
  currency: 'USD',
  payee: 'Tractor Supply',
  lines: [
    { category: '12', amount: `-${farm}` },
    { category: '31', amount: '-49.99' },
  ],
})
const coop = {
  id: 't2',
  date: `${year}-03-12`,
  amount: '-45.00',
  currency: 'USD',
  payee: 'CO-OP FEED',
  lines: [{ category: '12', amount: '-45.00' }],
}
const refund = {
  id: 't3',
  date: `${year}-03-14`,
  amount: '12.50',
  currency: 'USD',
  payee: 'Refund',
  account: 'Joint',
  lines: [{ category: '12', amount: '12.50' }],
}

test('imports a Money Manager export, then a newer one, into the books', async ({ page, herd }) => {
  // The co-op bill was typed in by hand two days before the bank posted it.
  await admin.from('finance_entries').insert({
    herd_id: herd.id,
    kind: 'expense',
    category: 'feed',
    occurred_on: `${year}-03-10`,
    amount_cents: 4500,
    description: 'Layer pellets',
    party: 'Co-op',
  })
  await page.goto('/finances')
  await expect(page.getByRole('button', { name: /Layer pellets/ })).toBeVisible()

  await page.getByTestId('import-file').setInputFiles(exportFile(10, [tractorSupply('300.00'), coop, refund]))
  const dialog = page.getByRole('dialog', { name: 'Import from Money Manager' })
  await expect(dialog.getByText(`Farm, Farm Equipment since`)).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'New (4)' })).toBeVisible()

  // Each Money Manager Category and kind gets a category, remembered for next time.
  await dialog.getByRole('combobox', { name: 'Category for Farm expenses' }).click()
  await page.getByRole('option', { name: 'Feed', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Category for Farm Equipment expenses' }).click()
  await page.getByRole('option', { name: 'Equipment' }).click()
  // The refund goes to Other income, the default, and the co-op line is the hand-typed bill.
  await expect(dialog.getByRole('checkbox', { name: /Same as Layer pellets/ })).toBeChecked()
  await dialog.getByRole('button', { name: 'Import' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('3 added, 1 matched', { exact: true })).toBeVisible()
  await expect(page.getByText(/Last imported from Money Manager .* · data as of/)).toBeVisible()

  const lines = async () =>
    (
      await admin
        .from('finance_entries')
        .select('kind, category, amount_cents, party, description, source_transaction, source_category')
        .eq('herd_id', herd.id)
        .order('amount_cents')
    ).data
  expect(await lines()).toEqual([
    {
      kind: 'income',
      category: 'other_income',
      amount_cents: 1250,
      party: 'Refund',
      description: null,
      source_transaction: 't3',
      source_category: '12',
    },
    {
      kind: 'expense',
      category: 'feed',
      amount_cents: 4500,
      party: 'CO-OP FEED',
      description: 'Layer pellets',
      source_transaction: 't2',
      source_category: '12',
    },
    {
      kind: 'expense',
      category: 'equipment',
      amount_cents: 4999,
      party: 'Tractor Supply',
      description: null,
      source_transaction: 't1',
      source_category: '31',
    },
    {
      kind: 'expense',
      category: 'feed',
      amount_cents: 30000,
      party: 'Tractor Supply',
      description: null,
      source_transaction: 't1',
      source_category: '12',
    },
  ])

  // An imported entry's bank fields are locked; its category is the owner's.
  await page.getByRole('button', { name: /Feed · Tractor Supply.*−\$300\.00/ }).click()
  const edit = page.getByRole('dialog', { name: 'Edit entry' })
  await expect(edit.getByText('Imported from Money Manager')).toBeVisible()
  await expect(edit.getByLabel('Amount')).toBeDisabled()
  await expect(edit.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await edit.getByRole('combobox', { name: 'Category' }).click()
  await page.getByRole('option', { name: 'Minerals and supplements' }).click()
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(edit).toBeHidden()

  // A newer export: the Farm part was re-split, and the equipment line moved out of Farm.
  const newer = tractorSupply('310.00')
  newer.lines = newer.lines.filter((l) => l.category === '12')
  await page.getByTestId('import-file').setInputFiles(exportFile(12, [newer, coop, refund]))
  await expect(dialog.getByRole('heading', { name: 'Changed in Money Manager (1)' })).toBeVisible()
  await expect(dialog.getByRole('checkbox', { name: /Delete Tractor Supply .* −\$49\.99/ })).toBeChecked()
  // On a phone the line wraps, but never between the sign and the amount.
  await page.setViewportSize({ width: 375, height: 812 })
  const removedAmount = dialog.getByText('−$49.99', { exact: true })
  await expect.poll(() => removedAmount.evaluate((el) => el.getClientRects().length)).toBe(1)
  await expect(dialog.getByText('2 already imported and unchanged.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Import' }).click()
  await expect(page.getByText('1 updated, 1 removed', { exact: true })).toBeVisible()
  expect((await lines())!.map((l) => [l.source_transaction, l.source_category, l.category, l.amount_cents])).toEqual([
    ['t3', '12', 'other_income', 1250],
    ['t2', '12', 'feed', 4500],
    ['t1', '12', 'minerals', 31000],
  ])

  // An older export can't undo that.
  await page.getByTestId('import-file').setInputFiles(exportFile(11, [tractorSupply('300.00'), coop, refund]))
  await expect(page.getByText(/^This export is older than the one already imported./)).toBeVisible()
  await expect(dialog).toBeHidden()

  const remembered = await admin
    .from('finance_import_categories')
    .select('source_category, kind, category')
    .eq('herd_id', herd.id)
    .order('source_category')
  expect(remembered.data).toEqual([
    { source_category: '12', kind: 'expense', category: 'feed' },
    { source_category: '12', kind: 'income', category: 'other_income' },
    { source_category: '31', kind: 'expense', category: 'equipment' },
  ])
})

test('refuses a file that is not a Money Manager export it can read', async ({ page, herd }) => {
  await page.goto('/finances')
  await expect(page.getByText(`No income or expenses in ${year} yet.`)).toBeVisible()
  const file = exportFile(1, [])
  const newer = { ...JSON.parse(file.buffer.toString()), format: 2 }
  await page.getByTestId('import-file').setInputFiles({ ...file, buffer: Buffer.from(JSON.stringify(newer)) })
  await expect(
    page.getByText('This export is from a newer Money Manager. Update Milk Manager to import it.', { exact: true }),
  ).toBeVisible()
  await page.getByTestId('import-file').setInputFiles({ ...file, buffer: Buffer.from('hello') })
  await expect(page.getByText("This isn't a Money Manager export: it isn't JSON.", { exact: true })).toBeVisible()
  const none = await admin.from('finance_imports').select('id').eq('herd_id', herd.id)
  expect(none.data).toEqual([])
})
