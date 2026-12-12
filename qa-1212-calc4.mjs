import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:8141/careon/'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
const ok = (cond, name, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`)

await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(900)
}

/* 예전 저장본(2026년 값 · year 없음 · 저장 기록 없음)으로 바꿔 두고 다시 읽는다 */
const before = await page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('areumdaun-care'))
  const s = JSON.parse(localStorage.getItem(k))
  s.feeTable = {
    ...s.feeTable,
    grades: { '1등급': 74590, '2등급': 69210, '3등급': 63800, '4등급': 63800, '5등급': 63800, 인지지원등급: 63800 },
    from: '2026-01-01',
  }
  delete s.feeTable.year
  delete s.feeTable.kind
  delete s.feeTable.updatedAt
  localStorage.setItem(k, JSON.stringify(s))
  return { key: k }
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
await sbox.fill('6-1')
await page.waitForTimeout(350)
await page.locator('nav button[title^="6-1 "]').first().click({ force: true })
await page.waitForTimeout(700)
let t = await page.locator('main').innerText()
ok(t.includes('2027년 노인요양공동생활가정') && t.includes('66,080'), '예전(2026 값·손대지 않음) 저장본 → 2027년 수가로 올림')
let st = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).feeTable, before.key)
console.log('MIGRATED', JSON.stringify({ year: st.year, kind: st.kind, g1: st.grades['1등급'] }))

/* 기관이 고친 저장본(updatedAt 있음)은 그대로 둔다 */
await page.evaluate((k) => {
  const s = JSON.parse(localStorage.getItem(k))
  s.feeTable = { ...s.feeTable, grades: { '1등급': 74590, '2등급': 69210, '3등급': 63800, '4등급': 63800, '5등급': 63800, 인지지원등급: 63800 }, from: '2026-01-01', updatedAt: '2026-12-10 09:00' }
  delete s.feeTable.year
  delete s.feeTable.kind
  localStorage.setItem(k, JSON.stringify(s))
}, before.key)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const sbox2 = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
await sbox2.fill('6-1')
await page.waitForTimeout(350)
await page.locator('nav button[title^="6-1 "]').first().click({ force: true })
await page.waitForTimeout(700)
t = await page.locator('main').innerText()
const kept = t.includes('63,800') && !t.includes('66,080') && t.includes('2026년')
ok(kept, '기관이 고친(저장 기록 있는) 수가표는 2026년 그대로 유지', t.match(/(20\d\d)년 노인요양공동생활가정/)?.[0] ?? '')

console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 4)))
await browser.close()
