import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE
const OUT = process.env.OUT ?? '/workspace/downloads/calcqa'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 }, locale: 'ko-KR' })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
const ok = (cond, name, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`)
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
await go('7-2')
await page.locator('main').getByRole('button', { name: /^수정$/ }).first().click()
await page.waitForTimeout(500)
await page.getByLabel('1인실 1일 차액', { exact: true }).first().fill('8000')
await page.locator('main').getByRole('button', { name: /^저장$/ }).first().click()
await page.waitForTimeout(900)
await go('6-1')
let t = await page.locator('main').innerText()
await page.getByRole('button', { name: /직접 계산/ }).first().click()
await page.waitForTimeout(300)
await page.locator('main button').filter({ hasText: /^1인실/ }).first().click()
await page.waitForTimeout(600)
t = await page.locator('main').innerText()
ok(t.includes('240,000'), '7-2에서 1인실 8,000 저장 → 6-1 ⑤ 240,000', t.match(/1일 8,000원 × 30일|240,000/g)?.slice(0, 2).join(','))
ok(t.includes('2027년 노인요양공동생활가정'), '2027년 수가 기준 표시')
await page.screenshot({ path: `${OUT}/live-${process.env.TAG ?? 'careon'}-61.png`, fullPage: true })
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 4)))
await browser.close()
