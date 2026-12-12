import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:8141/careon/'
const OUT = process.env.OUT ?? '/workspace/downloads/calcqa'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
const ok = (cond, name, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`)
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(900)
}
const go = async (no) => {
  const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  await sbox.fill(no)
  await page.waitForTimeout(350)
  await page.locator(`nav button[title^="${no} "]`).first().click({ force: true })
  await page.waitForTimeout(700)
}

await go('7-2')
await page.locator('main').getByRole('button', { name: /^수정$/ }).first().click()
await page.waitForTimeout(400)
/* 2026년 공동생활가정 버튼 — 2027 다음에 오는 같은 이름 버튼 */
const btns = page.locator('main').getByRole('button', { name: /^공동생활가정/ })
console.log('preset buttons', await btns.count())
await btns.nth(1).click()
await page.waitForTimeout(400)
await page.locator('main').getByRole('button', { name: /^저장$/ }).first().click()
await page.waitForTimeout(700)
let t = await page.locator('main').innerText()
ok(t.includes('2026년 노인요양공동생활가정') && t.includes('74,590'), '7-2 → 2026년 수가로 전환', '')

await go('6-1')
t = await page.locator('main').innerText()
ok(t.includes('2026년 노인요양공동생활가정') && t.includes('63,800'), '6-1 — 2026년 수가로 바로 반영')
await page.screenshot({ path: `${OUT}/61-2026.png`, fullPage: true })

await go('7-1')
t = await page.locator('main').innerText()
ok(t.includes('2026년'), '7-1 — 2026년 표시')
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 4)))
await browser.close()
