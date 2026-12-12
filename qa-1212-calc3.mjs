import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:8141/careon/'
const OUT = process.env.OUT ?? '/workspace/downloads/calcqa'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1300 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
const ok = (cond, name, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`)
const mainText = () => page.locator('main').innerText()

await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1000)
}
const go = async (search, titlePrefix) => {
  const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  await sbox.fill(search)
  await page.waitForTimeout(400)
  await page.locator(`nav button[title^="${titlePrefix}"]`).first().click({ force: true })
  await page.waitForTimeout(800)
}

/* 6번 */
await go('6-2', '6-2 ')
let t = await mainText()
ok(t.includes('본인부담금'), '6번 화면')
const detailBtn = page.locator('main button[title*="산출 근거"]').first()
ok((await detailBtn.count()) > 0, '6번 산출 근거 버튼')
await detailBtn.click()
await page.waitForTimeout(700)
const modal = page.locator('.fixed.inset-0').last()
const mt = await modal.innerText()
const mtitle = mt.split('\n')[0]
ok(mt.includes('⑦ 기타 실비'), '6번 상세 — 기타 실비 구역')
const before = Number((mt.match(/본인부담총액[^\n]*\n?([\d,]+)원/) ?? [])[1]?.replace(/,/g, '') ?? 0)
await page.getByRole('button', { name: /항목 추가/ }).last().click()
await page.waitForTimeout(300)
await page.getByLabel('기타 실비 항목명').last().fill('약값')
await page.getByLabel('기타 실비 금액').last().fill('5000')
await page.waitForTimeout(700)
const mt2 = await modal.innerText()
const after = Number((mt2.match(/본인부담총액[^\n]*\n?([\d,]+)원/) ?? [])[1]?.replace(/,/g, '') ?? 0)
ok(mt2.includes('약값') && after - before === 5000, '6번 — 기타 실비 5,000 합산', `${before} → ${after}`)
ok(/⑦ 기타 실비[\s\S]{0,160}5,000/.test(mt2), '6번 — ⑦ 기타 실비 합계 표시')
await page.screenshot({ path: `${OUT}/6-items.png`, fullPage: true })
const name = mtitle.replace(/\s*본인부담금 산출 내역.*/, '').trim()
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
const store = await page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('areumdaun-care'))
  const s = JSON.parse(localStorage.getItem(k) ?? '{}')
  return { key: k, extraCosts: s.extraCosts }
})
console.log('STORE', JSON.stringify(store))

/* 6-1 어르신 모드 — 같은 이름 선택 */
await go('6-1', '6-1 ')
await page.getByRole('button', { name: /어르신 정보에서 불러오기/ }).first().click()
await page.waitForTimeout(300)
const opt = page.locator('main button').filter({ hasText: new RegExp(`^${name}\\s*\\(`) }).first()
console.log('PICK', name, await opt.count())
await opt.click()
await page.waitForTimeout(800)
t = await mainText()
ok(t.includes('약값') && t.includes('5,000'), '6-1 어르신 모드 — 6번 기타 실비 연동', name)
await page.screenshot({ path: `${OUT}/61-resident-items.png`, fullPage: true })
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 5)))
await browser.close()
