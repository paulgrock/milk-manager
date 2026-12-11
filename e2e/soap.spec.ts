import type { Page } from '@playwright/test'
import { admin, createUser, deleteUser, expect, signInContext, test } from './fixtures.ts'
import { isoDate } from './seed.ts'

async function oilId(herdId: string, name: string) {
  const { data } = await admin.from('soap_oils').select('id').eq('herd_id', herdId).eq('name', name).single()
  return data!.id
}

/** Olive 24 oz + coconut 16 oz at 5% superfat and 97% lye: the oils need 5.76 oz of lye. */
async function addRecipe(herdId: string, values: { name?: string; lye?: number; bars?: number | null } = {}) {
  const { data, error } = await admin
    .from('soap_recipes')
    .insert({
      herd_id: herdId,
      name: values.name ?? 'Goat milk bar',
      ingredients: [
        { oil_id: await oilId(herdId, 'Pomace olive oil'), name: 'Pomace olive oil', oz: 24 },
        { oil_id: await oilId(herdId, 'Coconut oil'), name: 'Coconut oil', oz: 16 },
        { oil_id: null, name: 'Goat milk', oz: 12 },
      ],
      lye_oz: values.lye ?? 5.76,
      superfat_pct: 5,
      cure_days: 42,
      bars_per_batch: values.bars === undefined ? 10 : values.bars,
      price_per_bar_cents: 600,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

/** Picks or types an ingredient into a row of the ingredient list. */
async function setIngredient(page: Page, row: number, name: string, share: string) {
  const box = page.getByRole('combobox', { name: `Ingredient ${row}`, exact: true })
  await box.click()
  await box.fill(name)
  const option = page.getByRole('option', { name, exact: true })
  if (await option.count()) await option.click()
  else await page.getByRole('option', { name: new RegExp(`Create.*${name}`) }).click()
  await page.getByRole('textbox', { name: `Ingredient ${row} share` }).fill(share)
}

test('every herd starts with the farm’s oils, matched to Bramble Berry', async ({ page, herd }) => {
  const { data } = await admin.from('soap_oils').select('name, sap_naoh').eq('herd_id', herd.id).order('sort_order')
  expect(data).toHaveLength(10)
  expect(data![0]).toEqual({ name: 'Pomace olive oil', sap_naoh: 0.13 })
  expect(data!.find((o) => o.name === 'Virgin coconut oil')?.sap_naoh).toBe(0.1892)

  const { data: coconut } = await admin
    .from('soap_oils')
    .select('max_pct, limit_note')
    .eq('herd_id', herd.id)
    .eq('name', 'Coconut oil')
    .single()
  expect(coconut).toEqual({ max_pct: 15, limit_note: 'More dries the skin' })

  await page.goto('/soap')
  await expect(page.getByText('SAP 0.1727 · Up to 15%').first()).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Lye purity percent' })).toHaveValue('97')
})

test('an owner writes a recipe as shares of the oils, and the lye and milk are worked out', async ({ page, herd }) => {
  await page.goto('/soap')
  await page.getByRole('link', { name: 'New recipe' }).click()
  await expect(page.getByRole('heading', { name: 'New recipe' })).toBeVisible()
  await page.getByLabel('Name').fill('Goat milk bar')

  // 40 oz of oils, as shares: olive 6, coconut 3, castor 1. Fragrance is on the same scale.
  await page.getByLabel('Weight of oils in ounces').fill('40')
  await setIngredient(page, 1, 'Pomace olive oil', '6')
  await setIngredient(page, 2, 'Coconut oil', '3')
  await page.getByRole('button', { name: 'Add ingredient' }).click()
  await setIngredient(page, 3, 'Castor oil', '1')
  await page.getByRole('button', { name: 'Add ingredient' }).click()
  await setIngredient(page, 4, 'Fragrance', '0.3')
  await expect(page.getByTestId('ingredient-1-amount')).toHaveText('Oil · 60% · 24 oz')
  await expect(page.getByTestId('ingredient-4-amount')).toHaveText('3% of the oils · 1.2 oz')
  // Coconut and castor oil are over their max: warnings, not blocks.
  await expect(page.getByTestId('oil-limit')).toHaveCount(2)
  await expect(page.getByTestId('oil-limit').first()).toHaveText(
    'Oil · 30% · 12 oz, over its 15% limit. More dries the skin',
  )

  // The lye from the oils' SAP values, and the milk from the lye at 31% lye concentration.
  await expect(page.getByTestId('lye-calculated')).toHaveText('5.6 oz')
  await expect(page.getByTestId('milk-calculated')).toHaveText('12.46 oz')
  await page.getByLabel('Lye concentration percent').fill('33')
  await expect(page.getByTestId('milk-calculated')).toHaveText('11.37 oz')
  await page.getByLabel('Lye concentration percent').fill('31')

  // The soaper can use their own lye, which is then checked; the milk follows it.
  await page.getByRole('button', { name: 'Use my own' }).click()
  await expect(page.getByLabel('Lye in ounces')).toHaveValue('5.6')
  await page.getByLabel('Lye in ounces').fill('6')
  await expect(page.getByTestId('lye-check')).toContainText('7.2% more than the oils need (5.60 oz)')
  await expect(page.getByTestId('milk-calculated')).toHaveText('13.35 oz')
  await page.getByLabel('Bars per batch').fill('10')
  await page.getByLabel('Price per bar').fill('6')
  await page.getByLabel('Steps').fill('Freeze the milk first.')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('heading', { name: 'Goat milk bar' })).toBeVisible()
  await expect(page.getByText('Cures 6 weeks')).toBeVisible()
  await expect(page.getByTestId('lye-check')).toContainText('7.2% more than the oils need')
  await expect(page.getByText('Freeze the milk first.')).toBeVisible()

  const { data } = await admin.from('soap_recipes').select('*').eq('herd_id', herd.id).single()
  expect(data).toMatchObject({
    name: 'Goat milk bar',
    ingredients: [
      { oil_id: await oilId(herd.id, 'Pomace olive oil'), name: 'Pomace olive oil', oz: 24, parts: 6 },
      { oil_id: await oilId(herd.id, 'Coconut oil'), name: 'Coconut oil', oz: 12, parts: 3 },
      { oil_id: await oilId(herd.id, 'Castor oil'), name: 'Castor oil', oz: 4, parts: 1 },
      { oil_id: null, name: 'Fragrance', oz: 1.2, parts: 0.3 },
      { oil_id: null, name: 'Goat milk', oz: 13.35, liquid: true },
    ],
    lye_oz: 6,
    superfat_pct: 5,
    lye_concentration_pct: 31,
    cure_days: 42,
    bars_per_batch: 10,
    price_per_bar_cents: 600,
    steps: 'Freeze the milk first.',
  })

  // Editing reopens with the shares typed, and goes back to the worked-out lye.
  await page.getByRole('link', { name: 'Edit' }).click()
  await expect(page.getByLabel('Weight of oils in ounces')).toHaveValue('40')
  await expect(page.getByRole('textbox', { name: 'Ingredient 1 share' })).toHaveValue('6')
  await expect(page.getByLabel('Lye in ounces')).toHaveValue('6')
  await page.getByRole('button', { name: 'Work it out' }).click()
  await expect(page.getByTestId('lye-calculated')).toHaveText('5.6 oz')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('lye-check')).toContainText('Matches the oils')
  const { data: fixed } = await admin.from('soap_recipes').select('lye_oz').eq('herd_id', herd.id).single()
  expect(fixed!.lye_oz).toBe(5.6)

  // Reopened, the worked-out lye stays worked out.
  await page.getByRole('link', { name: 'Edit' }).click()
  await expect(page.getByTestId('lye-calculated')).toHaveText('5.6 oz')
  await expect(page.getByLabel('Lye in ounces')).toHaveCount(0)
})

test('a make copies its recipe, scaled to the batch, and keeps it when the recipe changes', async ({ page, herd }) => {
  const recipe = await addRecipe(herd.id)
  await page.goto(`/soap/recipes/${recipe.id}`)
  await page.getByRole('button', { name: 'New make' }).click()
  const dialog = page.getByRole('dialog', { name: 'New soap make' })
  await expect(dialog.getByLabel('Ready')).toHaveValue(isoDate(42))
  await expect(dialog.getByLabel('Batch size in ounces')).toHaveValue('40')
  await expect(dialog.getByLabel('Milk used in ounces')).toHaveValue('12')
  await expect(dialog.getByLabel('Price per bar')).toHaveValue('6.00')

  // One and a half batches.
  await dialog.getByLabel('Batch size in ounces').fill('60')
  await dialog.getByLabel('Batch size in ounces').blur()
  await expect(dialog.getByLabel('Lye in ounces')).toHaveValue('8.64')
  await expect(dialog.getByTestId('make-ingredients')).toContainText('Pomace olive oil36 oz')
  await expect(dialog.getByLabel('Milk used in ounces')).toHaveValue('18')
  await expect(dialog.getByLabel('Bars')).toHaveAttribute('placeholder', '≈ 15')
  await expect(dialog.getByTestId('lye-check')).toContainText('Matches the oils')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()

  // Curing for six weeks, so it's only on the recipe's page.
  const make = page.getByRole('main').getByRole('listitem').filter({ hasText: '60 oz' })
  await expect(make).toContainText('About 15 bars')
  await expect(make).toContainText('Curing')

  // Changing the recipe leaves the make as it was made.
  await admin.from('soap_recipes').update({ lye_oz: 8 }).eq('id', recipe.id)
  await make.click()
  await expect(page.getByRole('heading', { name: 'Goat milk bar' })).toBeVisible()
  await expect(page.getByText('About $90.00')).toBeVisible()
  await expect(page.getByTestId('lye-check')).toContainText('Matches the oils')

  const { data } = await admin.from('soap_makes').select('*').eq('herd_id', herd.id).single()
  expect(data).toMatchObject({
    made_on: isoDate(),
    ready_on: isoDate(42),
    lye_oz: 8.64,
    superfat_pct: 5,
    milk_oz: 18,
    bars_estimate: 15,
    bars: null,
    price_per_bar_cents: 600,
    finished_on: null,
  })
  expect((data!.ingredients as { oz: number }[]).map((i) => i.oz)).toEqual([36, 24, 18])

  // Bars once cut, then finished.
  await page.getByRole('button', { name: 'Edit' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit soap make' })
  await edit.getByLabel('Bars').fill('14')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(edit).toBeHidden()
  await expect(page.getByText('14 bars')).toBeVisible()
  await page.getByRole('button', { name: 'Mark finished' }).click()
  await expect(page.getByText(/^Finished /).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark finished' })).toHaveCount(0)
})

test('the soap page lists makes coming ready this week, by recipe', async ({ page, herd }) => {
  const recipe = await addRecipe(herd.id)
  const make = (made: number, ready: number, finished = false) => ({
    herd_id: herd.id,
    soap_recipe_id: recipe.id,
    made_on: isoDate(made),
    ready_on: isoDate(ready),
    ingredients: recipe.ingredients,
    lye_oz: 5.76,
    superfat_pct: 5,
    finished_on: finished ? isoDate() : null,
  })
  await admin.from('soap_makes').insert([make(-40, 2), make(-10, 32), make(-60, -18, true)])
  await page.goto('/soap')
  await expect(page.getByRole('heading', { name: /Goat milk bar\s*\(1\)/ })).toBeVisible()
  await expect(page.getByText('Ready in 2 days')).toBeVisible()
  await expect(page.getByRole('link', { name: /Goat milk bar\s*6 weeks · 3 makes/ })).toBeVisible()
})

test('an oil with no SAP value leaves the check incomplete', async ({ page, herd }) => {
  await page.goto('/soap')
  await page.getByRole('button', { name: 'Add oil' }).click()
  const add = page.getByRole('dialog', { name: 'Add an oil' })
  await add.getByLabel('Name').fill('Lard')
  await add.getByRole('button', { name: 'Save' }).click()
  await expect(add).toBeHidden()
  await expect(page.getByText('LardNo SAP value')).toBeVisible()

  await page.goto('/soap/recipes/new')
  await page.getByLabel('Name').fill('Lard bar')
  await page.getByLabel('Weight of oils in ounces').fill('35')
  await setIngredient(page, 1, 'Lard', '1')
  await expect(page.getByText('Can’t work out the lye: Lard has no SAP value. Enter your own.')).toBeVisible()
  await page.getByLabel('Lye in ounces').fill('4.8')
  await expect(page.getByTestId('lye-check')).toContainText('Can’t check: Lard has no SAP value')

  // The owner enters its SAP value, max and price from the oil's menu.
  await page.goto('/soap')
  await page.getByRole('button', { name: 'More for Lard' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit Lard' })
  await edit.getByLabel('SAP value').fill('0.1338')
  await edit.getByLabel('Max of a batch').fill('20')
  await edit.getByLabel('Price').fill('0.25')
  await edit.getByLabel('Why the max').fill('Softer bars')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(edit).toBeHidden()
  await expect(page.getByText('SAP 0.1338 · Up to 20% · $0.25/oz')).toBeVisible()
  const { data: lard } = await admin
    .from('soap_oils')
    .select('sap_naoh, max_pct, limit_note, price_per_oz_cents')
    .eq('id', await oilId(herd.id, 'Lard'))
    .single()
  expect(lard).toEqual({ sap_naoh: 0.1338, max_pct: 20, limit_note: 'Softer bars', price_per_oz_cents: 25 })

  // Hiding it from the same menu.
  await page.getByRole('button', { name: 'More for Lard' }).click()
  await page.getByRole('menuitem', { name: 'Hide' }).click()
  await expect(page.getByText('Lard · Hidden')).toBeVisible()
})

test('a recipe with makes can be hidden, not deleted', async ({ page, herd }) => {
  const recipe = await addRecipe(herd.id)
  await admin.from('soap_makes').insert({
    herd_id: herd.id,
    soap_recipe_id: recipe.id,
    made_on: isoDate(),
    ready_on: isoDate(42),
    ingredients: recipe.ingredients,
    lye_oz: 5.76,
    superfat_pct: 5,
  })
  await page.goto(`/soap/recipes/${recipe.id}/edit`)
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Hide' }).click()
  await expect(page.getByRole('button', { name: 'Restore' })).toBeVisible()

  // Hidden recipes leave the make form.
  await page.goto('/soap')
  await page.getByRole('button', { name: 'New make' }).click()
  const dialog = page.getByRole('dialog', { name: 'New soap make' })
  await expect(dialog.getByText('No recipes to pick.')).toBeVisible()
  await dialog.getByRole('button', { name: /^Recipe/ }).click()
  await expect(page.getByRole('option', { name: /Goat milk bar/ })).toHaveCount(0)
})

test('helpers record makes and add oils, but only owners write recipes or set SAP values', async ({
  browser,
  herd,
}) => {
  const recipe = await addRecipe(herd.id)
  const helper = await createUser('helper')
  try {
    await admin
      .from('herd_members')
      .insert({ herd_id: herd.id, user_id: helper.id, role: 'helper', display_name: 'helper', email: helper.email })
    const ctx = await browser.newContext()
    await signInContext(ctx, helper)
    const page = await ctx.newPage()
    await page.goto('/soap')
    await expect(page.getByText('Only owners can change a SAP value.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'New recipe' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'More for Coconut oil' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Add oil' }).click()
    const add = page.getByRole('dialog', { name: 'Add an oil' })
    await expect(add.getByText('An owner adds the SAP value.')).toBeVisible()
    await add.getByLabel('Name').fill('Lard')
    await add.getByLabel('Max of a batch').fill('20')
    await add.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('LardNo SAP value · Up to 20%')).toBeVisible()

    await page.goto(`/soap/recipes/${recipe.id}`)
    await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0)
    await page.getByRole('button', { name: 'New make' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: '40 oz' })).toBeVisible()

    await page.goto(`/soap/recipes/${recipe.id}/edit`)
    await expect(page.getByText('Only owners can write soap recipes')).toBeVisible()

    // The database holds the line too.
    const sap = await helper.client
      .from('soap_oils')
      .insert({ herd_id: herd.id, name: 'Tallow', sap_naoh: 0.14 })
      .select()
    expect(sap.error).not.toBeNull()
    await ctx.close()
  } finally {
    await deleteUser(helper)
  }
})
