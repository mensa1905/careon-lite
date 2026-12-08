import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
const BASE = process.env.BASE ?? 'http://127.0.0.1:8141/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = process.env.SHOT ?? '/tmp/shots'
const P = process.env.PREFIX ?? 'before'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } })
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click()
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click()
  await page.waitForTimeout(1000)
}
const nav = async (no) => {
  const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
  if (await g.count()) await g.click({ timeout: 2000, force: true }).catch(() => {})
  await page.waitForTimeout(350)
  const btn = page.locator('aside:visible nav button[title^="' + no + ' "]').first()
  await btn.click({ timeout: 3000, force: true }).catch(() => {})
  await page.waitForTimeout(900)
}
for (const no of ['2-1', '3-1', '3-2', '2-5', '1-1', '2-4']) {
  await nav(no)
  await page.screenshot({ path: `${SHOT}/${P}-${no}.png` })
  console.log('shot', no)
}
await browser.close()
