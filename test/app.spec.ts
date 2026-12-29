import { test as base, expect } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))

async function freePort() {
  const server = createServer()
  await new Promise<void>((done, fail) => {
    server.once('error', fail)
    server.listen(0, '127.0.0.1', () => done())
  })
  const address = server.address()
  const port = address && typeof address === 'object' ? address.port : 0
  await new Promise<void>((done, fail) => server.close(error => error ? fail(error) : done()))
  if (!port) throw new Error('No free port')
  return port
}

async function startServer(port: number, dataDir: string) {
  const child = spawn(resolve(root, 'bin/supper'), [], {
    cwd: root,
    env: { ...process.env, PORT: String(port), RECIPE_DATA_DIR: dataDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let errors = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', chunk => { errors += chunk })
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('Supper exited with ' + child.exitCode + ': ' + errors)
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/api/book')
      if (response.ok) {
        await response.arrayBuffer()
        return child
      }
    } catch {}
    await new Promise(done => setTimeout(done, 50))
  }
  child.kill('SIGTERM')
  throw new Error('Supper did not start: ' + errors)
}

async function stopServer(child: ChildProcess) {
  if (child.exitCode !== null) return
  child.kill('SIGTERM')
  await Promise.race([
    new Promise<void>(done => child.once('exit', () => done())),
    new Promise<void>(done => setTimeout(done, 3000)),
  ])
  if (child.exitCode === null) child.kill('SIGKILL')
}

const test = base.extend<{ url: string }>({
  url: async ({}, use) => {
    const dataDir = mkdtempSync(join(tmpdir(), 'supper-ui-'))
    const port = await freePort()
    let child: ChildProcess | undefined
    try {
      child = await startServer(port, dataDir)
      await use('http://127.0.0.1:' + port)
    } finally {
      if (child) await stopServer(child)
      rmSync(dataDir, { recursive: true, force: true })
    }
  },
})

test('find recipes, save favorites, follow credited links and download real nutrition data', async ({ page, url }) => {
  const broken: string[] = []
  page.on('response', response => { if (!response.ok()) broken.push(response.url()) })
  await page.goto(url)
  await expect(page.locator('.recipe-card')).toHaveCount(2)
  await expect(page.getByText('6 shared ingredients')).toBeVisible()
  await page.getByRole('searchbox').fill('parsley lemon')
  await expect(page.locator('.recipe-card')).toHaveCount(1)
  await expect(page.locator('.card-info h2')).toHaveText('Lemon Garlic Chicken')
  await page.getByLabel('Clear search').click()
  await page.getByLabel('Add to favorites — Creamy Tuscan Chicken').click()
  await expect(page.getByLabel('Remove from favorites — Creamy Tuscan Chicken')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Favorites', exact: true }).click()
  await expect(page.locator('.recipe-card')).toHaveCount(1)
  await page.getByLabel('Open Creamy Tuscan Chicken').click()
  await expect(page.getByText('Original recipe')).toHaveAttribute('href', /delish.com.*a19636089/)
  await page.getByRole('link', { name: 'Recipe box', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByText('Export nutrition CSV').click()
  const csv = readFileSync(await (await download).path(), 'utf8')
  expect(csv.trim().split('\n')).toHaveLength(3)
  expect(csv).toContain(',4,1,502,50,4,30,')
  expect(csv).toContain(',6,1,268.8,32.8,4.8,13.1,')
  expect(broken).toEqual([])
})

test('the Tuscan guide keeps the five one-pan steps and offers the matching PDF', async ({ page, url }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto(url + '/#/recipe/creamy-tuscan-chicken')
  await page.getByRole('link', { name: /Prep & cooking guide.*One skillet/ }).click()
  await expect(page).toHaveURL(url + '/#/recipe/creamy-tuscan-chicken/guide')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Cook in one pan' })).toBeVisible()
  await expect(page.locator('main')).not.toContainText(/oven|baking|400°F|5 to 7 minutes/i)
  await expect(page).toHaveTitle(/Prep & cooking guide/)
  await expect(page.locator('.metadata')).toContainText('4 servings')
  await expect(page.locator('.ingredients input')).toHaveCount(12)
  await expect(page.locator('.guide-prep input')).toHaveCount(5)
  await page.getByRole('checkbox', { name: /Mince the garlic/ }).check()
  await page.getByRole('checkbox', { name: /1 tsp kosher salt/ }).check()
  const steps = page.locator('.step-text')
  await expect(steps).toHaveCount(5)
  await expect(steps.first()).toContainText(/medium heat.*8 minutes per side.*165°F/)
  await steps.first().click()
  await expect(steps.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(steps.nth(1)).toContainText(/butter in the same skillet.*garlic.*30 to 60 seconds/)
  await expect(steps.nth(2)).toContainText(/tomatoes for 5 minutes.*spinach.*2 minutes/)
  await expect(steps.nth(3)).toContainText(/3 minutes.*Turn off the heat.*Parmesan.*1 tbsp/)
  await expect(steps.last()).toContainText(/Taste the sauce.*Return the chicken.*coat it.*lemon over each serving/)
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  const pdf = page.getByRole('link', { name: 'Download PDF' })
  const response = await page.request.head(await pdf.evaluate(el => (el as HTMLAnchorElement).href))
  expect(response.headers()['content-type']).toBe('application/pdf')
  const download = page.waitForEvent('download')
  await pdf.click()
  const file = await download
  expect(file.suggestedFilename()).toBe('creamy-tuscan-chicken.pdf')
  expect(readFileSync(await file.path()).equals(readFileSync('output/pdf/creamy-tuscan-chicken.pdf'))).toBe(true)
  await page.getByRole('link', { name: 'Back to recipe' }).click()
  await expect(page.getByRole('heading', { name: 'Delish method' })).toBeVisible()
  await expect(steps.first()).toContainText('Sear in olive oil')
  await page.goto(url + '/#/recipe/lemon-garlic-chicken')
  await expect(page.getByRole('heading', { name: 'Lemon Garlic Chicken' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Prep & cooking guide/ })).toHaveCount(0)
})

test('calculate portions by serving and actual cooked weight', async ({ page, url }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await page.getByLabel('Nutrition per serving for Lemon Garlic Chicken').click()
  const panel = page.getByRole('dialog')
  await expect(panel.getByText('181 mg')).toBeVisible()
  await expect(panel.getByText('0.02 g')).toBeVisible()
  await panel.getByRole('button', { name: '1½' }).click()
  await expect(panel.locator('.calories .number')).toHaveText('403.2')
  await expect(panel.locator('.protein .number')).toHaveText('49.2g')
  await panel.getByRole('button', { name: 'Full batch' }).click()
  await expect(panel.locator('.protein .number')).toHaveText('196.8g')
  await panel.getByText('By cooked weight').click()
  await panel.getByLabel('Cooked batch (g)').fill('900')
  await panel.getByLabel('Your portion (g)').fill('225')
  await expect(panel.locator('.protein .number')).toHaveText('49.2g')
  await panel.getByLabel('Your portion (g)').fill('901')
  await expect(panel.locator('.macros')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})

test('scale cooking to one, keep nutrition per serving, and shop for exactly that amount', async ({ page, url }) => {
  await page.goto(url + '/#/recipe/creamy-tuscan-chicken')
  for (let i=0; i<3; i++) await page.getByLabel('Decrease servings to cook').click()
  await expect(page.locator('.info-line')).toContainText('For 1 serving')
  await expect(page.locator('.ingredients')).toContainText('2 tbsp heavy cream')
  await expect(page.locator('.ingredients')).toContainText('1 chicken breast')
  await page.getByLabel('Open nutrition and portion calculator').click()
  const panel = page.getByRole('dialog')
  await expect(panel.locator('.calories .number')).toHaveText('502')
  await panel.getByText('By cooked weight').click()
  await panel.getByLabel('Cooked batch (g)').fill('300')
  await panel.getByLabel('Your portion (g)').fill('150')
  await expect(panel.locator('.calories .number')).toHaveText('251')
  await panel.getByLabel('Close').click()
  await page.locator('.ingredients input').first().check()
  await page.locator('.step-text').first().click()
  await expect(page.locator('.step-text').first()).toHaveAttribute('aria-pressed', 'true')
  await page.getByText('Reset checks').click()
  await expect(page.locator('.ingredients input:checked')).toHaveCount(0)
  await page.getByText('Add to shopping list').click()
  await page.getByText('View shopping list').click()
  await expect(page.locator('.shopping-item').filter({ hasText: 'Heavy cream' })).toContainText('2 tbsp')
  await expect(page.locator('.shopping-item').filter({ hasText: 'Chicken breasts' })).toContainText('6–8 oz')
})

test('combine grocery quantities, retain checkmarks through reload, reset only affected items', async ({ page, url }) => {
  await page.setViewportSize({width:375, height:800})
  await page.goto(url)
  await page.getByText('Shop both recipes').click()
  await page.getByText('Save list').click()
  const items = page.locator('.shopping-item')
  await expect(items).toHaveCount(15)
  await expect(items.filter({ hasText:'Chicken breasts' })).toContainText('3½–4 lb')
  const garlic = items.filter({ hasText:'Garlic' })
  await expect(garlic).toContainText('8 cloves')
  await garlic.getByRole('checkbox').check()
  await expect(page.getByText('14 of 15 left')).toBeVisible()
  await page.reload()
  await expect(garlic.getByRole('checkbox')).toBeChecked()
  await page.getByLabel('Decrease Creamy Tuscan Chicken servings').click()
  await expect(garlic.getByRole('checkbox')).not.toBeChecked()
  await expect(garlic).toContainText('7¼ cloves')
  await page.getByText('Clear list', { exact:true }).click()
  await page.getByRole('dialog').getByRole('button',{ name: 'Clear list' }).click()
  await expect(page.getByText('What are you cooking?')).toBeVisible()
  await page.getByRole('link',{ name:'Recipes', exact:true }).click()
  await expect(page.locator('.recipe-card')).toHaveCount(2)
})

test('create, edit and delete a recipe in an isolated book', async ({ page, url }) => {
  await page.goto(url)
  await page.getByText('Add recipe', { exact: true }).click()
  const form = page.getByRole('dialog')
  await form.locator('[name=name]').fill('Tomato eggs')
  await form.locator('[name=ingredients]').fill('2 eggs\n1 cup cherry tomatoes')
  await form.locator('[name=steps]').fill('Cook tomatoes.\nStir in beaten eggs and cook until set.')
  await form.locator('[name=protein]').fill('13.9')
  await form.locator('[name=calories]').fill('183')
  await form.locator('input[type=file]').setInputFiles('public/photos/tuscan.jpg')
  await expect(form.getByAltText('Current recipe')).toBeVisible()
  await form.getByRole('button', {name:'Save recipe'}).click()
  await expect(page.getByRole('heading',{ name: 'Tomato eggs' })).toBeVisible()
  await expect(page.locator('.protein .number')).toHaveText('13.9g')
  await page.getByText('Edit recipe').click()
  await form.locator('[name=protein]').fill('12')
  await form.locator('[name=note]').fill('Test note')
  await form.getByText('Save changes').click()
  await expect(page.getByText('Test note')).toBeVisible()
  await page.reload()
  await expect(page.locator('.protein .number')).toHaveText('12g')
  await page.getByText('Edit recipe').click()
  await form.getByText('Delete recipe').click()
  await form.getByText('Yes, delete').click()
  await expect(page.locator('.recipe-card')).toHaveCount(2)
  await expect(page.getByText('Tomato eggs')).toHaveCount(0)
})

test('no horizontal overflow in the library, details and nutrition at common widths', async ({ page, url }) => {
  await page.goto(url)
  await expect(page.locator('.recipe-card')).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320,360,390,430,736,768,820,1024,1440]) {
    await page.setViewportSize({width,height:840})
    const verifyWidth = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      expect(await page.evaluate(() => [...document.querySelectorAll('dialog,.number,.card-info,.filters')].filter(el => el.scrollWidth > el.clientWidth+1).map(el => el.className))).toEqual([])
    }
    await verifyWidth()
    await page.getByLabel('Open Lemon Garlic Chicken').click()
    await expect(page.getByText('Marinate 30 min')).toBeVisible()
    await verifyWidth()
    await page.getByLabel('Open nutrition and portion calculator').click()
    await page.getByText('Full batch').click()
    await verifyWidth()
    await page.getByLabel('Close').click()
    await page.getByRole('link', { name: 'Recipe box', exact:true }).click()
    await expect(page.locator('.recipe-card')).toHaveCount(2)
  }
})

test('plan a one-serving trial or pick only a single recipe on a small phone', async ({page, url}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto(url)
  await page.getByText('Shop both recipes').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('One serving each').click()
  await expect(dialog.locator('.shopping-recipe output')).toHaveText(['1','1'])
  const names = await dialog.locator('label b').evaluateAll(elements => elements.map(el => el.clientHeight))
  expect(Math.max(...names)).toBeLessThan(65)
  await dialog.getByText('Save list').click()
  await expect(page.locator('.shopping-item').filter({hasText:'Heavy cream'})).toContainText('2 tbsp')
  await page.getByText('Choose recipes').click()
  await dialog.getByLabel('Include Creamy Tuscan Chicken').uncheck()
  await dialog.getByText('Save list').click()
  await expect(page.locator('.menu .shopping-recipe')).toHaveCount(1)
  await expect(page.locator('.shopping-item').filter({hasText:'Heavy cream'})).toHaveCount(0)
  await expect(page.locator('.shopping-item').filter({hasText:'Italian seasoning'})).toContainText('¼ tsp')
})

test('back-to-back actions are saved in order and stale tabs cannot overwrite edits', async ({page, context, url}) => {
  const staleTab = await context.newPage()
  await staleTab.goto(url)
  await expect(staleTab.locator('.recipe-card')).toHaveCount(2)
  await page.goto(url)
  let release = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/book', async route => {
    if (route.request().method() === 'PUT') await gate
    await route.continue()
  })
  await page.locator('.favorite').first().click()
  await page.locator('.favorite').last().click()
  await expect(page.locator('.favorite[aria-pressed=true]')).toHaveCount(2)
  release()
  await expect.poll(async () => (await (await page.request.get(url + '/api/book')).json()).revision).toBe(2)
  await staleTab.locator('.favorite').first().click()
  await expect(staleTab.getByRole('alert')).toContainText('another tab')
  await expect(staleTab.locator('.favorite[aria-pressed=true]')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.favorite[aria-pressed=true]')).toHaveCount(2)
  await staleTab.close()
})
