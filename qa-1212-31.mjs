import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'https://mensa1905.github.io/careon/'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1200)
}
const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
if (await sbox.count()) { await sbox.fill('3-1'); await page.waitForTimeout(500) }
const item = page.locator('nav:visible button[title^="3-1 "]').first()
if (await item.count()) await item.click({ force: true }).catch(() => {})
else await page.locator('nav:visible button').filter({ hasText: /간호/ }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(1500)
const info = await page.evaluate(() => {
  const main = document.querySelector('main')
  const badges = [...main.querySelectorAll('span,b')].filter((e) => e.children.length === 0 && e.textContent.trim() === '자동').length
  return { h1: main.querySelector('h1')?.innerText, autoBadges: badges, txt24: main.innerText.includes('2-4') }
})
console.log(JSON.stringify(info), 'ERRORS', errors.length, JSON.stringify(errors.slice(0, 3)))
await page.screenshot({ path: '/workspace/downloads/1212-3fix/live/live-31.png' })
await browser.close()
