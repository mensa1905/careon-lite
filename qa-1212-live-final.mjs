import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 }, locale: 'ko-KR' })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)) })
const ok = (c, n, x = '') => console.log(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`)
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1400)
}
const go = async (no) => {
  const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  await sbox.fill(no)
  await page.waitForTimeout(500)
  await page.locator(`nav button[title^="${no} "]`).first().click({ force: true })
  await page.waitForTimeout(1000)
}
await go('7-3')
await page.locator('main').getByRole('button', { name: /^수정$/ }).first().click()
await page.waitForTimeout(700)
const t1 = await page.locator('main').innerText()
ok(t1.includes('일반실(다인실)') && t1.includes('2인실'), '라이브 7-3 인실 구분 버튼')
await page.getByRole('button', { name: /^취소$/ }).first().click()
await go('6-1')
await page.getByRole('button', { name: /직접 계산/ }).first().click()
await page.waitForTimeout(300)
await page.locator('main button').filter({ hasText: /^2인실/ }).first().click()
await page.waitForTimeout(500)
const t2 = await page.locator('main').innerText()
ok(t2.includes('120,000'), '라이브 6-1 2인실 4,000×30 = 120,000')
ok(t2.includes('77,260'), '라이브 6-1 1등급 77,260')
await page.screenshot({ path: '/workspace/downloads/calcqa/live-final-61.png', fullPage: true })
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 4)))
await browser.close()
