import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:8141/careon/'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1300 } })
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1000)
}
const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
await sbox.fill('6')
await page.waitForTimeout(400)
const titles = await page.locator('nav button').evaluateAll((els) => els.map((e) => e.getAttribute('title')).filter(Boolean))
console.log('TITLES', JSON.stringify(titles.slice(0, 10)))
await page.locator('nav button[title^="6."]').first().click({ force: true })
await page.waitForTimeout(1200)
const t = await page.locator('main').innerText()
console.log('MAIN', t.slice(0, 600).replace(/\n/g, ' | '))
const btns = await page.locator('main button').evaluateAll((els) => els.map((e) => (e.getAttribute('title') ?? '') + ' :: ' + e.textContent.replace(/\s+/g, ' ').slice(0, 20)).slice(0, 40))
console.log('BTN', JSON.stringify(btns))
await page.screenshot({ path: '/workspace/downloads/calcqa/6-probe.png', fullPage: true })
await browser.close()
