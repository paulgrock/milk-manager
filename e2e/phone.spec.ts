// Runs in the "phone" project (Pixel 7): pages fit the screen with no sideways scrolling.
import { admin, createUser, deleteUser, expect, signInContext, test } from './fixtures.ts'
import { addDoeInMilk, addGoat, addMilkCurve, isoDate } from './seed.ts'

test('main pages fit a phone screen', async ({ page, owner, herd }) => {
  const { goat } = await addDoeInMilk(owner, herd.id, 'Clover', 60)
  await addMilkCurve(herd.id, goat.id, 60)
  const { data: feta } = await admin
    .from('cheese_types')
    .select('id')
    .eq('herd_id', herd.id)
    .eq('name', 'Feta')
    .single()
  const { data: make } = await admin
    .from('cheese_makes')
    .insert({
      herd_id: herd.id,
      cheese_type_id: feta!.id,
      made_on: isoDate(-2),
      ready_on: isoDate(58),
      milk_gallons: 3,
      notes: 'A long note about the brine and the salt that should wrap on a small screen',
    })
    .select('id')
    .single()
  const { data: oils } = await admin.from('soap_oils').select('id, name').eq('herd_id', herd.id).limit(2)
  const { data: recipe } = await admin
    .from('soap_recipes')
    .insert({
      herd_id: herd.id,
      name: 'Lavender oatmeal goat milk with honey',
      ingredients: [
        ...oils!.map((o) => ({ oil_id: o.id, name: o.name, oz: 18 })),
        { oil_id: null, name: 'Lavender and peppermint essential oil blend', oz: 1 },
      ],
      lye_oz: 5.3,
      steps: 'A long step about freezing the milk into cubes so it doesn’t scorch when the lye goes in',
    })
    .select()
    .single()
  const { data: soapMake } = await admin
    .from('soap_makes')
    .insert({
      herd_id: herd.id,
      soap_recipe_id: recipe!.id,
      made_on: isoDate(-2),
      ready_on: isoDate(40),
      ingredients: recipe!.ingredients,
      lye_oz: 5.3,
      superfat_pct: 5,
    })
    .select('id')
    .single()

  for (const path of [
    '/',
    '/goats',
    `/goats/${goat.id}`,
    `/goats/${goat.id}/edit`,
    '/milk',
    '/milk/history',
    '/milk/production',
    '/cheese',
    `/cheese/types/${feta!.id}`,
    `/cheese/makes/${make!.id}`,
    '/soap',
    `/soap/recipes/${recipe!.id}`,
    `/soap/recipes/${recipe!.id}/edit`,
    '/soap/recipes/new',
    `/soap/makes/${soapMake!.id}`,
    '/breeding/adoptions',
    '/breeding',
    `/breeding/kidding?doe=${goat.id}`,
    '/health',
    '/chores',
    '/milk/tests',
    '/milk/tests/new',
    '/calendar',
    '/finances',
    '/settings',
  ]) {
    await page.goto(path)
    await expect(page.getByRole('main')).toBeVisible()
    await page.waitForLoadState('networkidle')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0)
  }
})

test('milk entry boxes open the number keypad', async ({ page, owner, herd }) => {
  await addDoeInMilk(owner, herd.id, 'Clover')
  await page.goto('/milk')
  await expect(page.getByLabel(/^Clover /)).toHaveAttribute('inputmode', 'decimal')
})

test('the calendar shows a compact month with a dot per event, and a tap jumps to that day', async ({
  page,
  owner,
  herd,
}) => {
  const rex = await addGoat(owner, herd.id, { barn_name: 'Rex', sex: 'buck' })
  const ina = await addGoat(owner, herd.id, { barn_name: 'Ina', sex: 'doe' })
  // Both land on today: a breeding done today, and a hoof trim that's overdue (overdue moves to today).
  await admin.from('breedings').insert({ herd_id: herd.id, doe_id: ina.id, buck_id: rex.id, bred_on: isoDate() })
  const { data: hoof } = await admin
    .from('care_types')
    .select('id')
    .eq('herd_id', herd.id)
    .eq('name', 'Hoof trim')
    .single()
  await admin
    .from('care_events')
    .insert({ herd_id: herd.id, goat_id: ina.id, care_type_id: hoof!.id, done_on: isoDate(-70) })

  await page.goto('/calendar')
  const month = page.getByRole('group', { name: 'Month' })
  await expect(month).toBeVisible()
  // Only days with something on them can be tapped: one button per day in the list.
  // (How many depends on the date: the breeding also adds a "back in heat?" check 21 days on.)
  const listDays = await page.getByRole('heading', { level: 2 }).count()
  await expect(month.getByRole('button')).toHaveCount(listDays)
  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
  const today = month.getByRole('button', { name: `${todayLabel}, 2 events` })
  await expect(today.locator('span[aria-hidden] > span')).toHaveCount(2)
  await expect(today.locator('.bg-warning')).toHaveCount(1)

  await today.click()
  await expect(today).toHaveAttribute('aria-pressed', 'true')
  const section = page.locator('section[data-selected]')
  await expect(section).toContainText(/Hoof trim: Ina/)
  await expect(section).toBeInViewport()
})

test('the tab bar keeps the daily sections a tap away and the rest under More', async ({ page, herd }) => {
  await page.goto('/')
  await expect(page.getByRole('banner')).toContainText(herd.name)
  const tabs = page.getByRole('navigation', { name: 'Main' })
  for (const name of ['Today', 'Milk', 'Goats', 'Chores']) await expect(tabs.getByRole('link', { name })).toBeVisible()
  await expect(tabs.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
  await expect(tabs.getByRole('link', { name: 'Health' })).toHaveCount(0)
  // Tinted so it stands apart from the page.
  const bg = (el: Element) => getComputedStyle(el).backgroundColor
  expect(await tabs.evaluate(bg)).not.toBe(await page.locator('body').evaluate(bg))

  const z = (el: Element) => Number(getComputedStyle(el).zIndex) || 0
  const tabsZ = await tabs.evaluate(z)

  await tabs.getByRole('button', { name: 'More' }).click()
  const more = page.getByRole('navigation', { name: 'More' })
  for (const name of ['Cheese', 'Breeding', 'Health', 'Calendar', 'Finances', 'Settings'])
    await expect(more.getByRole('link', { name })).toBeVisible()
  // The sheet is drawn over the tab bar, so its last item (Settings) isn't hidden behind it.
  const sheetZ = await page.getByRole('dialog').evaluate(z)
  expect(sheetZ).toBeGreaterThan(tabsZ)

  await more.getByRole('link', { name: 'Health' }).click()
  await expect(page).toHaveURL(/\/health$/)
  await expect(more).toBeHidden()
  await expect(tabs.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current', 'page')

  // The tab bar stays put while the page scrolls under it.
  await expect(tabs).toBeInViewport()
  const box = (await tabs.boundingBox())!
  expect(box.y + box.height).toBeCloseTo(page.viewportSize()!.height, 0)
})

test('helpers don’t see Finances under More', async ({ browser, herd }) => {
  const helper = await createUser('helper')
  try {
    await admin
      .from('herd_members')
      .insert({ herd_id: herd.id, user_id: helper.id, role: 'helper', display_name: 'helper', email: helper.email })
    const ctx = await browser.newContext({ ...test.info().project.use })
    await signInContext(ctx, helper)
    const page = await ctx.newPage()
    await page.goto('/')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'More' }).click()
    const more = page.getByRole('navigation', { name: 'More' })
    await expect(more.getByRole('link', { name: 'Calendar' })).toBeVisible()
    await expect(more.getByRole('link', { name: 'Finances' })).toHaveCount(0)
    await ctx.close()
  } finally {
    await deleteUser(helper)
  }
})

test('people pick their own tabs in Settings, and keep them on another device', async ({
  page,
  browser,
  owner,
  herd,
}) => {
  await page.goto('/settings')
  await expect(page.getByRole('banner')).toContainText(herd.name)
  const tabs = page.getByRole('navigation', { name: 'Main' })
  const card = page.getByRole('region', { name: 'Tab bar' })

  // Health in the second slot, where Milk was.
  await card.getByRole('combobox', { name: 'Tab 2' }).click()
  await page.getByRole('option', { name: 'Health' }).click()
  await expect(tabs.getByRole('link', { name: 'Health' })).toBeVisible()
  await expect(tabs.getByRole('link', { name: 'Milk' })).toHaveCount(0)

  // Picking one that's already a tab swaps the two.
  await card.getByRole('combobox', { name: 'Tab 1' }).click()
  await page.getByRole('option', { name: 'Chores' }).click()
  await expect(tabs.getByRole('link')).toHaveText(['Chores', 'Health', 'Goats', 'Today'])

  // Milk moved under More.
  await tabs.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('navigation', { name: 'More' }).getByRole('link', { name: 'Milk' })).toBeVisible()
  await page.keyboard.press('Escape')

  // Saved to their account, so it's the same after a reload and on another phone.
  await expect
    .poll(async () => (await admin.from('user_preferences').select('nav_tabs').eq('user_id', owner.id).single()).data)
    .toEqual({ nav_tabs: ['/chores', '/health', '/goats', '/'] })
  const ctx = await browser.newContext({ ...test.info().project.use })
  await signInContext(ctx, owner)
  const other = await ctx.newPage()
  await other.goto('/')
  await expect(other.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText([
    'Chores',
    'Health',
    'Goats',
    'Today',
  ])
  await ctx.close()

  await card.getByRole('button', { name: 'Back to the usual tabs' }).click()
  await expect(tabs.getByRole('link')).toHaveText(['Today', 'Milk', 'Goats', 'Chores'])
  await expect(card.getByRole('button', { name: 'Back to the usual tabs' })).toHaveCount(0)
})

test('a helper who picked Finances in another herd gets a usual tab in its place', async ({ browser, herd }) => {
  const helper = await createUser('helper')
  try {
    await admin
      .from('herd_members')
      .insert({ herd_id: herd.id, user_id: helper.id, role: 'helper', display_name: 'helper', email: helper.email })
    await admin
      .from('user_preferences')
      .insert({ user_id: helper.id, nav_tabs: ['/finances', '/health', '/', '/milk'] })
    const ctx = await browser.newContext({ ...test.info().project.use })
    await signInContext(ctx, helper)
    const page = await ctx.newPage()
    await page.goto('/')
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText([
      'Health',
      'Today',
      'Milk',
      'Goats',
    ])
    await ctx.close()
  } finally {
    await deleteUser(helper)
  }
})

test('on a 375px phone, Today keeps its date beside the title and the milk card on one row', async ({
  page,
  owner,
  herd,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const { goat } = await addDoeInMilk(owner, herd.id, 'Clover')
  await admin.from('milk_weights').insert([
    { herd_id: herd.id, goat_id: goat.id, milked_on: isoDate(), milking: 1, weight_g: 1250 },
    { herd_id: herd.id, goat_id: goat.id, milked_on: isoDate(), milking: 2, weight_g: 1100 },
  ])
  await page.goto('/')

  const title = page.getByRole('heading', { name: 'Today' })
  const date = page.getByText(
    new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    { exact: true },
  )
  await expect(title).toBeVisible()
  await expect(date).toBeVisible()
  const h = (await title.boundingBox())!
  const d = (await date.boundingBox())!
  expect(d.y).toBeLessThan(h.y + h.height) // same line, not wrapped below
  await expect(page.getByText(/ of /).filter({ hasText: herd.name })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Record kidding' })).toHaveCount(0)

  // Just the total and the chevron: no AM/PM split to push the chevron onto its own line.
  const card = page.getByRole('link', { name: /Milk today/ })
  await expect(card).toContainText('1 doe in milk')
  await expect(card).not.toContainText('AM')
  await expect(card).not.toContainText('PM')
  const total = card.locator('p.text-3xl')
  const chevron = card.locator('svg').last()
  const t = (await total.boundingBox())!
  const c = (await chevron.boundingBox())!
  expect(c.y).toBeLessThan(t.y + t.height)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})

test('the milk totals sit just above the tab bar', async ({ page, owner, herd }) => {
  await addDoeInMilk(owner, herd.id, 'Clover')
  await page.goto('/milk')
  const totals = page.getByText('Day total').locator('xpath=ancestor::div[contains(@class,"fixed")]')
  const tabs = page.getByRole('navigation', { name: 'Main' })
  await expect(totals).toBeVisible()
  const t = (await totals.boundingBox())!
  const n = (await tabs.boundingBox())!
  expect(t.y + t.height).toBeCloseTo(n.y, 0)
})

test('a make’s notes open full screen, and come back to the form to be saved', async ({ page, herd }) => {
  const { data: feta } = await admin
    .from('cheese_types')
    .select('id')
    .eq('herd_id', herd.id)
    .eq('name', 'Feta')
    .single()
  const long = Array.from({ length: 60 }, (_, i) => `Step ${i + 1}: warm the milk slowly and stir`).join('\n')
  const { data: make } = await admin
    .from('cheese_makes')
    .insert({
      herd_id: herd.id,
      cheese_type_id: feta!.id,
      made_on: isoDate(-2),
      ready_on: isoDate(58),
      notes: long,
    })
    .select('id')
    .single()
  const saved = async () => (await admin.from('cheese_makes').select('notes').eq('id', make!.id).single()).data?.notes

  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto(`/cheese/makes/${make!.id}`)
  await page.getByRole('button', { name: 'Edit' }).click()
  const form = page.getByRole('dialog', { name: 'Edit make' })
  await form.getByRole('button', { name: 'Full screen' }).click()

  const editor = page.getByRole('dialog', { name: 'Notes' })
  const box = editor.getByRole('textbox', { name: 'Notes' })
  await expect(box).toHaveValue(long)
  // The notes get nearly all of the screen, and scroll inside it with Done still showing.
  await expect
    .poll(async () => {
      const b = (await box.boundingBox())!
      return b.height > 667 * 0.85 && b.y + b.height <= 667 && b.width === 375
    })
    .toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  // Drawn over the app's header and tab bar.
  const z = (el: Element) => Number(getComputedStyle(el).zIndex) || 0
  const editorZ = await editor.evaluate(z)
  for (const bar of [page.locator('header').first(), page.locator('nav.fixed')])
    expect(editorZ).toBeGreaterThan(await bar.evaluate(z))
  await box.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await expect(editor.getByRole('button', { name: 'Done' })).toBeInViewport()

  await box.fill(`${long}\nSalt more next time`)
  await editor.getByRole('button', { name: 'Done' }).click()
  await expect(editor).toBeHidden()
  // Back on the form: nothing saved until Save.
  await expect(form.getByLabel('Notes')).toHaveValue(`${long}\nSalt more next time`)
  expect(await saved()).toBe(long)
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form).toBeHidden()
  expect(await saved()).toBe(`${long}\nSalt more next time`)

  // Escape closes only the notes, keeping the form and what was typed.
  await page.getByRole('button', { name: 'Edit' }).click()
  await form.getByRole('button', { name: 'Full screen' }).click()
  await box.fill('Short now')
  await page.keyboard.press('Escape')
  await expect(editor).toBeHidden()
  await expect(form.getByLabel('Notes')).toHaveValue('Short now')
})

test('notes on other forms open full screen too, on a page or in a pop-up', async ({ page, owner, herd }) => {
  const goat = await addGoat(owner, herd.id, { barn_name: 'Clover', sex: 'doe', notes: 'Kicks the bucket' })

  // A form that's its own page.
  await page.goto(`/goats/${goat.id}/edit`)
  await page.getByRole('button', { name: 'Full screen' }).click()
  let editor = page.getByRole('dialog', { name: 'Notes' })
  await expect(editor.getByRole('textbox', { name: 'Notes' })).toHaveValue('Kicks the bucket')
  await editor.getByRole('textbox', { name: 'Notes' }).fill('Kicks the bucket\nLoves raisins')
  await editor.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('main').getByLabel('Notes')).toHaveValue('Kicks the bucket\nLoves raisins')

  // A form in a pop-up.
  await page.goto('/finances')
  await page.getByRole('button', { name: 'Income' }).click()
  const form = page.getByRole('dialog', { name: 'Add income' })
  await form.getByRole('button', { name: 'Full screen' }).click()
  editor = page.getByRole('dialog', { name: 'Notes' })
  await editor.getByRole('textbox', { name: 'Notes' }).fill('Paid in cash at the farm')
  await editor.getByRole('button', { name: 'Done' }).click()
  await expect(form.getByLabel('Notes')).toHaveValue('Paid in cash at the farm')
})

test('a pop-up form is drawn over the header and tab bar, so its title and Save show', async ({ page, herd }) => {
  const { data: feta } = await admin
    .from('cheese_types')
    .select('id')
    .eq('herd_id', herd.id)
    .eq('name', 'Feta')
    .single()
  // Long enough notes that the form fills the screen, top to bottom.
  const notes = Array.from({ length: 20 }, (_, i) => `Step ${i + 1}: warm the milk slowly and stir`).join('\n')
  const { data: make } = await admin
    .from('cheese_makes')
    .insert({ herd_id: herd.id, cheese_type_id: feta!.id, made_on: isoDate(-2), ready_on: isoDate(58), notes })
    .select('id')
    .single()

  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto(`/cheese/makes/${make!.id}`)
  await page.getByRole('button', { name: 'Edit' }).click()
  const form = page.getByRole('dialog', { name: 'Edit make' })
  const save = form.getByRole('button', { name: 'Save' })
  await expect(save).toBeInViewport()

  // An open pop-up makes the page behind it ignore taps, so a plain hit test looks through the bars.
  // Let the bars take taps again, then check what's drawn on top where the title and Save are.
  const onTop = (el: Element) => {
    for (const bar of document.querySelectorAll<HTMLElement>('header, nav')) bar.style.pointerEvents = 'auto'
    const r = el.getBoundingClientRect()
    return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[role=dialog]')
  }
  expect(await save.evaluate(onTop), 'Save is hidden behind the tab bar').toBe(true)
  expect(
    await form.getByRole('heading', { name: 'Edit make' }).evaluate(onTop),
    'title is hidden behind the header',
  ).toBe(true)
})

test('on a 375px phone, the milk cost card fits with big totals and long categories', async ({ page, owner, herd }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const { goat } = await addDoeInMilk(owner, herd.id, 'Clover', 100)
  await admin
    .from('milk_weights')
    .insert(
      [-99, -1].map((d) => ({ herd_id: herd.id, goat_id: goat.id, milked_on: isoDate(d), milking: 1, weight_g: 3901 })),
    )
  await admin.from('finance_entries').insert(
    ['feed', 'minerals', 'registration', 'equipment', 'making_supplies'].map((category) => ({
      herd_id: herd.id,
      kind: 'expense' as const,
      category,
      occurred_on: isoDate(),
      amount_cents: 1234567,
    })),
  )
  await page.goto('/finances')
  await page.getByRole('tab', { name: 'Last 12 months' }).click()
  await expect(page.getByTestId('milk-left-out')).toContainText('Cheese and soap supplies$12,345.67')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})
