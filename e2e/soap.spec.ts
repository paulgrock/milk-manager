import type { Page } from '@playwright/test'
import { admin, createUser, deleteUser, expect, signInContext, test } from './fixtures.ts'
import { isoDate } from './seed.ts'

async function oilId(herdId: string, name: string) {
  const { data } = await admin.from('soap_oils').select('id').eq('herd_id', herdId).eq('name', name).single()
  return data!.id
}

/** Olive 600 g + coconut 400 g at 5% superfat: Bramble Berry gives 144.02 g of lye (docs/soap-oils.md). */
async function addRecipe(herdId: string, values: { name?: string; lye?: number; bars?: number | null } = {}) {
  const { data, error } = await admin
    .from('soap_recipes')
    .insert({
      herd_id: herdId,
      name: values.name ?? 'Goat milk bar',
      ingredients: [
        { oil_id: await oilId(herdId, 'Pomace olive oil'), name: 'Pomace olive oil', grams: 600 },
        { oil_id: await oilId(herdId, 'Coconut oil'), name: 'Coconut oil', grams: 400 },
        { oil_id: null, name: 'Goat milk', grams: 322 },
      ],
      lye_grams: values.lye ?? 144,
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
async function setIngredient(page: Page, row: number, name: string, grams: string) {
  const box = page.getByRole('combobox', { name: `Ingredient ${row}`, exact: true })
  await box.click()
  await box.fill(name)
  const option = page.getByRole('option', { name, exact: true })
  if (await option.count()) await option.click()
  else await page.getByRole('option', { name: new RegExp(`Create.*${name}`) }).click()
  await page.getByRole('textbox', { name: `Ingredient ${row} grams` }).fill(grams)
}

test('every herd starts with the farm’s oils, matched to Bramble Berry', async ({ page, herd }) => {
  const { data } = await admin.from('soap_oils').select('name, sap_naoh').eq('herd_id', herd.id).order('sort_order')
  expect(data).toHaveLength(10)
  expect(data![0]).toEqual({ name: 'Pomace olive oil', sap_naoh: 0.13 })
  expect(data!.find((o) => o.name === 'Virgin coconut oil')?.sap_naoh).toBe(0.1892)

  await page.goto('/soap')
  await expect(page.getByRole('textbox', { name: 'Coconut oil SAP value', exact: true })).toHaveValue('0.1727')
  await expect(page.getByRole('textbox', { name: 'Lye purity percent' })).toHaveValue('97')
})

test('an owner writes a recipe in one ingredient list, and the lye is checked', async ({ page, herd }) => {
  await page.goto('/soap')
  await page.getByRole('link', { name: 'New recipe' }).click()
  await expect(page.getByRole('heading', { name: 'New recipe' })).toBeVisible()
  await page.getByLabel('Name').fill('Goat milk bar')

  await setIngredient(page, 1, 'Pomace olive oil', '600')
  await setIngredient(page, 2, 'Coconut oil', '400')
  await page.getByRole('button', { name: 'Add ingredient' }).click()
  // Anything that isn't an oil is typed in, and takes no lye.
  await setIngredient(page, 3, 'Goat milk', '322')
  await expect(page.getByTestId('batch-size')).toHaveText('Batch 1,000 g')
  await expect(page.getByText('Oil · 60% of the batch')).toBeVisible()

  // A typo in the lye is flagged, but doesn't block saving.
  await page.getByLabel('Lye in grams').fill('14.4')
  await expect(page.getByTestId('lye-check')).toContainText('less than the oils need (144.0 g)')
  // Bramble Berry's figure passes.
  await page.getByLabel('Lye in grams').fill('144.02')
  await expect(page.getByTestId('lye-check')).toContainText('Matches the oils (144.0 g)')
  await page.getByLabel('Lye in grams').fill('150')
  await expect(page.getByTestId('lye-check')).toContainText('4.1% more than the oils need')
  await page.getByLabel('Bars per batch').fill('10')
  await page.getByLabel('Price per bar').fill('6')
  await page.getByLabel('Steps').fill('Freeze the milk first.')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('heading', { name: 'Goat milk bar' })).toBeVisible()
  await expect(page.getByText('Cures 6 weeks')).toBeVisible()
  await expect(page.getByTestId('lye-check')).toContainText('4.1% more than the oils need')
  await expect(page.getByText('Freeze the milk first.')).toBeVisible()

  const { data } = await admin.from('soap_recipes').select('*').eq('herd_id', herd.id).single()
  expect(data).toMatchObject({
    name: 'Goat milk bar',
    ingredients: [
      { oil_id: await oilId(herd.id, 'Pomace olive oil'), name: 'Pomace olive oil', grams: 600 },
      { oil_id: await oilId(herd.id, 'Coconut oil'), name: 'Coconut oil', grams: 400 },
      { oil_id: null, name: 'Goat milk', grams: 322 },
    ],
    lye_grams: 150,
    superfat_pct: 5,
    cure_days: 42,
    bars_per_batch: 10,
    price_per_bar_cents: 600,
    steps: 'Freeze the milk first.',
  })

  // Editing fixes the lye.
  await page.getByRole('link', { name: 'Edit' }).click()
  await expect(page.getByLabel('Lye in grams')).toHaveValue('150')
  await page.getByLabel('Lye in grams').fill('144')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('lye-check')).toContainText('Matches the oils')
})

test('a make copies its recipe, scaled to the batch, and keeps it when the recipe changes', async ({ page, herd }) => {
  const recipe = await addRecipe(herd.id)
  await page.goto(`/soap/recipes/${recipe.id}`)
  await page.getByRole('button', { name: 'New make' }).click()
  const dialog = page.getByRole('dialog', { name: 'New soap make' })
  await expect(dialog.getByLabel('Ready')).toHaveValue(isoDate(42))
  await expect(dialog.getByLabel('Batch size in grams')).toHaveValue('1000')
  await expect(dialog.getByLabel('Milk used in grams')).toHaveValue('322')
  await expect(dialog.getByLabel('Price per bar')).toHaveValue('6.00')

  // One and a half batches.
  await dialog.getByLabel('Batch size in grams').fill('1500')
  await dialog.getByLabel('Batch size in grams').blur()
  await expect(dialog.getByLabel('Lye in grams')).toHaveValue('216')
  await expect(dialog.getByTestId('make-ingredients')).toContainText('Pomace olive oil900 g')
  await expect(dialog.getByLabel('Milk used in grams')).toHaveValue('483')
  await expect(dialog.getByLabel('Bars')).toHaveAttribute('placeholder', '≈ 15')
  await expect(dialog.getByTestId('lye-check')).toContainText('Matches the oils')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()

  // Curing for six weeks, so it's only on the recipe's page.
  const make = page.getByRole('main').getByRole('listitem').filter({ hasText: '1,500 g' })
  await expect(make).toContainText('About 15 bars')
  await expect(make).toContainText('Curing')

  // Changing the recipe leaves the make as it was made.
  await admin.from('soap_recipes').update({ lye_grams: 200 }).eq('id', recipe.id)
  await make.click()
  await expect(page.getByRole('heading', { name: 'Goat milk bar' })).toBeVisible()
  await expect(page.getByText('About $90.00')).toBeVisible()
  await expect(page.getByTestId('lye-check')).toContainText('Matches the oils')

  const { data } = await admin.from('soap_makes').select('*').eq('herd_id', herd.id).single()
  expect(data).toMatchObject({
    made_on: isoDate(),
    ready_on: isoDate(42),
    lye_grams: 216,
    superfat_pct: 5,
    milk_grams: 483,
    bars_estimate: 15,
    bars: null,
    price_per_bar_cents: 600,
    finished_on: null,
  })
  expect((data!.ingredients as { grams: number }[]).map((i) => i.grams)).toEqual([900, 600, 483])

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
    lye_grams: 144,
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
  await page.getByPlaceholder('Lard, avocado oil…').fill('Lard')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Lard SAP value' })).toHaveValue('')

  await page.goto('/soap/recipes/new')
  await page.getByLabel('Name').fill('Lard bar')
  await setIngredient(page, 1, 'Lard', '1000')
  await page.getByLabel('Lye in grams').fill('138')
  await expect(page.getByTestId('lye-check')).toContainText('Can’t check: Lard has no SAP value')

  // The owner enters its SAP value, and the check works.
  await page.goto('/soap')
  await page.getByRole('textbox', { name: 'Lard SAP value' }).fill('0.1338')
  await page.getByRole('textbox', { name: 'Lard SAP value' }).blur()
  await expect
    .poll(
      async () =>
        (
          await admin
            .from('soap_oils')
            .select('sap_naoh')
            .eq('id', await oilId(herd.id, 'Lard'))
            .single()
        ).data?.sap_naoh,
    )
    .toBe(0.1338)
})

test('a recipe with makes can be hidden, not deleted', async ({ page, herd }) => {
  const recipe = await addRecipe(herd.id)
  await admin.from('soap_makes').insert({
    herd_id: herd.id,
    soap_recipe_id: recipe.id,
    made_on: isoDate(),
    ready_on: isoDate(42),
    ingredients: recipe.ingredients,
    lye_grams: 144,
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
    await expect(page.getByRole('textbox', { name: 'Coconut oil SAP value' })).toHaveCount(0)
    await page.getByPlaceholder('Lard, avocado oil…').fill('Lard')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByText('LardNo SAP value')).toBeVisible()

    await page.goto(`/soap/recipes/${recipe.id}`)
    await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0)
    await page.getByRole('button', { name: 'New make' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: '1,000 g' })).toBeVisible()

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
