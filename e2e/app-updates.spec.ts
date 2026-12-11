// A phone resumes the installed app from memory, so the app has to look for a
// new version itself whenever it comes back to the foreground.
import { expect, test } from './fixtures.ts'

test('coming back to the app looks for a new version', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { updateChecks: number }
    w.updateChecks = 0
    const update = ServiceWorkerRegistration.prototype.update
    ServiceWorkerRegistration.prototype.update = function () {
      w.updateChecks++
      return update.call(this)
    }
  })
  await page.goto('/login')
  await page.evaluate(() => navigator.serviceWorker.ready)
  const checks = () => page.evaluate(() => (window as unknown as { updateChecks: number }).updateChecks)
  const before = await checks()

  // Switch back to the app.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(checks).toBe(before + 1)

  // No check while offline: it would only fail.
  await page.context().setOffline(true)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.context().setOffline(false)
  expect(await checks()).toBe(before + 1)
})
