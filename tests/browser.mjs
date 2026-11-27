import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import mongoose from 'mongoose'
import { localMongo } from '../server/devdb.js'
import { connect, seedDemo } from '../server/database.js'
import { makeApp, serveBuild } from '../server/app.js'
import { User } from '../server/models.js'
const db = await localMongo()
let server, browser
try {
  await connect(db.getUri('sitaraz_browser'))
  await seedDemo()
  let app
  if (process.argv.includes('--vercel')) {
    process.env.MONGODB_URI = db.getUri('sitaraz_browser')
    app = (await import('../api/store.js')).default
  } else {
    app = makeApp()
    serveBuild(app)
  }
  server = app.listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  const url = 'http://127.0.0.1:' + server.address().port
  const edge =
    process.env.BROWSER_PATH ||
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  browser = await chromium.launch({
    executablePath: existsSync(edge) ? edge : undefined,
    headless: true,
  })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await page.getByRole('heading', { name: 'Meher in Rust' }).waitFor()
  const ticker = page.getByRole('region', {
    name: 'Store news and latest products',
  })
  const track = ticker.locator('.ticker-track')
  const position = () =>
    track.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41)
  const start = await position()
  await page.waitForFunction(
    (x) =>
      new DOMMatrix(
        getComputedStyle(document.querySelector('.ticker-track')).transform,
      ).m41 <
      x - 2,
    start,
  )
  await ticker.getByRole('button', { name: 'Pause product ticker' }).click()
  await page.waitForFunction(
    () =>
      document.querySelector('.ticker-track').getAnimations()[0]?.playState ===
      'paused',
  )
  const stopped = await position()
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  )
  assert.equal(await position(), stopped)
  await ticker.getByRole('button', { name: 'Resume product ticker' }).click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(
    await track.evaluate((el) => getComputedStyle(el).animationName),
    'none',
  )
  const firstProduct = ticker
    .locator('.ticker-group')
    .first()
    .getByRole('link')
    .first()
  const productPath = await firstProduct.getAttribute('href')
  await firstProduct.click()
  await page.waitForURL(url + productPath)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(url)
  await page.getByRole('heading', { name: 'Meher in Rust' }).waitFor()
  await mkdir('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/home-desktop.png' })
  await page
    .getByRole('link', { name: 'Shop all styles', exact: true })
    .click()
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByLabel('fabric', { exact: true }).selectOption('Cotton lawn')
  assert.equal(await page.locator('.product-card').count(), 1)
  await page
    .getByRole('link', { name: 'Sage Embroidered Kurta', exact: true })
    .last()
    .click()
  await page.getByRole('button', { name: 'Add to Bag', exact: true }).click()
  await page
    .getByRole('alert')
    .filter({ hasText: 'Choose a colour and size first.' })
    .waitFor()
  await page.getByRole('button', { name: 'M', exact: true }).click()
  await page.getByRole('button', { name: 'Save to wishlist' }).click()
  await page.getByRole('button', { name: 'Add to Bag', exact: true }).click()
  await page.getByRole('link', { name: 'Shopping bag, 1 items' }).click()
  await page.getByRole('link', { name: 'Proceed to checkout' }).click()
  await page.getByLabel('Full name').fill('Sample Customer')
  await page.getByLabel('Mobile number').fill('03001234567')
  await page.getByLabel('Province').selectOption('Punjab')
  await page.getByLabel('City', { exact: true }).fill('Lahore')
  await page.getByLabel('Delivery address').fill('Sample road')
  await page.getByRole('button', { name: 'Place demo order' }).click()
  await page.getByRole('heading', { name: 'Demo order placed' }).waitFor()
  const ref = await page.locator('.empty strong').innerText()
  await page
    .getByRole('link', { name: 'Track order', exact: true })
    .filter({ hasNot: page.locator('svg') })
    .first()
    .click()
  await page.getByLabel('Order number').fill(ref)
  await page.getByLabel('Mobile number').fill('03001234567')
  await page.getByRole('button', { name: 'Track order' }).click()
  await page
    .locator('.timeline')
    .getByText('Pending', { exact: true })
    .waitFor()
  await page.goto(url + '/account')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Full name').fill('Staff Test')
  await page.getByLabel('Email', { exact: true }).fill('operator@example.test')
  await page.getByLabel('Password', { exact: true }).fill('test-pass-23456')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByRole('heading', { name: 'Hello, Staff Test' }).waitFor()
  await User.updateOne(
    { email: 'operator@example.test' },
    { $set: { role: 'Super Administrator' } },
  )
  await page.goto(url + '/admin/orders')
  await page.getByRole('button', { name: 'Open', exact: true }).first().click()
  await page.getByLabel('Fulfillment').selectOption('Confirmed')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByText('Changes saved', { exact: true }).waitFor()
  const sidebar = page.locator('.admin aside')
  await sidebar.getByRole('link', { name: 'Dashboard & reports' }).click()
  await page.getByRole('heading', { name: 'Sales trend' }).waitFor()
  await sidebar.getByRole('link', { name: 'Products', exact: true }).click()
  await page.getByRole('button', { name: 'New product', exact: true }).waitFor()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    await page.goto(url)
    await page.getByRole('heading', { name: 'Meher in Rust' }).waitFor()
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      'Overflow at ' + width,
    )
    if (width === 390) {
      await page.screenshot({ path: 'test-results/home-mobile.png' })
      await page.getByRole('button', { name: 'Navigation menu' }).click()
      const menu = page.getByRole('dialog', { name: 'Shop navigation' })
      await menu.getByRole('button', { name: 'Men', exact: true }).click()
      await menu.getByRole('link', { name: 'Everyday Edit', exact: true }).click()
      assert.equal(await page.locator('.product-card').count(), 2)
      assert.match(page.url(), /collections\/Men\?collection=Everyday/)
      await page.getByRole('button', { name: 'Navigation menu' }).click()
      await page
        .getByRole('link', { name: 'Wishlist', exact: true })
        .first()
        .click()
      await page
        .getByRole('heading', { name: 'Wishlist', exact: true })
        .waitFor()
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'Passed browser shopping, guest checkout, tracking, account, staff workflow and responsive checks.',
  )
} finally {
  await browser?.close()
  if (server) await new Promise((r) => server.close(r))
  await mongoose.disconnect()
  await db.stop()
}
