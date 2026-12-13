import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1100 }, locale: 'ko-KR' })
await page.goto('http://127.0.0.1:8141/careon/', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(900)
}
const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
await sbox.fill('7-1')
await page.waitForTimeout(400)
await page.locator('nav button[title^="7-1 "]').first().click({ force: true })
await page.waitForTimeout(900)
const card = page.locator('main div.card').filter({ hasText: '상급침실료 (1인실·2인실)' }).first()
await card.scrollIntoViewIfNeeded()
await page.waitForTimeout(300)
await card.screenshot({ path: '/workspace/downloads/calcqa/71-card.png' })
await sbox.fill('6-1')
await page.waitForTimeout(400)
await page.locator('nav button[title^="6-1 "]').first().click({ force: true })
await page.waitForTimeout(900)
await page.locator('main div.card').filter({ hasText: '계산 조건' }).first().screenshot({ path: '/workspace/downloads/calcqa/61-cond.png' })
await browser.close()
