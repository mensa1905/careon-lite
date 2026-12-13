import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE
const OUT = process.env.OUT ?? '/workspace/downloads/calcqa'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } })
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
const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
ok((await sbox.count()) > 0, '로그인 후 화면')
await sbox.fill('6-1')
await page.waitForTimeout(500)
const item = page.locator('nav button[title^="6-1 "]').first()
const has61 = (await item.count()) > 0
ok(has61, '6-1 메뉴 있음(간략판은 메뉴에서 빠져 있을 수 있음)')
if (has61) {
  await item.click({ force: true })
  await page.waitForTimeout(1200)
  const t = await page.locator('main').innerText()
  ok(t.includes('2027년 노인요양공동생활가정'), '2027년 공동생활가정 수가 기준')
  ok(t.includes('66,080') || t.includes('2026년 노인요양공동생활가정'), '수가값 표시', t.match(/(20\d\d)년 노인요양공동생활가정/)?.[0])
  await page.screenshot({ path: `${OUT}/live-61.png`, fullPage: true })
} else {
  const t = await page.locator('main').innerText()
  ok(t.length > 50, '홈 화면 정상', t.slice(0, 40).replace(/\n/g, ' '))
  await page.screenshot({ path: `${OUT}/live-home.png` })
}
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 4)))
await browser.close()
