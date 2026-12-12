import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:8141/careon/'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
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
console.log('search box', await sbox.count())
await sbox.fill('6-1')
await page.waitForTimeout(500)
const lines = await page.locator('nav button, nav a').evaluateAll((els) => els.slice(0, 30).map((e) => `${e.getAttribute('title') ?? ''} | ${e.textContent.replace(/\s+/g, ' ').slice(0, 40)}`))
console.log(lines.join('\n'))
console.log('ERR', errors.length, errors.slice(0, 3))
await browser.close()
