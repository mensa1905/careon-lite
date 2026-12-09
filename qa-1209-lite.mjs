import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 간략판(careon-lite)에서도 세 가지가 반영됐는지 확인 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8899/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = '/workspace/work/areumdaun-care/shots-lite'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const errs = []
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 160)))
page.on('console', (m) => m.type() === 'error' && errs.push('CONSOLE ' + m.text().slice(0, 160)))
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click().catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1500)
}
console.log('메뉴:', (await page.locator('aside').first().innerText()).replace(/\n+/g, ' | ').slice(0, 300))
await page.locator('aside:visible nav button[title^="1."]').first().click().catch(() => {})
await page.waitForTimeout(400)
await page.locator('aside:visible nav button[title^="1-1 "]').first().click().catch(() => {})
await page.waitForTimeout(1300)
await page.locator('button', { hasText: '각종 서약서' }).first().click().catch(() => {})
await page.waitForTimeout(1200)

const restraint = await page.evaluate(() => {
  const t = [...document.querySelectorAll('table')].find((x) => (x.innerText || '').includes('통지일시'))
  if (!t) return 'none'
  return { head: t.querySelector('thead')?.innerText.replace(/\n/g, ' | '), align: [...t.querySelectorAll('thead th')].slice(0, 3).map((c) => getComputedStyle(c).textAlign) }
})
console.log('간략판 제재기록 표:', JSON.stringify(restraint))

const card = page.getByRole('button', { name: /응급이송·응급처치 동의서/ }).first()
await card.scrollIntoViewIfNeeded().catch(() => {})
await card.click().catch(() => {})
await page.waitForTimeout(800)
const gA = page.locator('[role="radiogroup"][aria-label*="기도삽관"]').first()
const gB = page.locator('[role="radiogroup"][aria-label*="심폐소생술"]').first()
console.log('선택 묶음:', await gA.count(), await gB.count())
if (await gA.count()) {
  await gA.getByRole('radio', { name: /실시/ }).first().click()
  await page.waitForTimeout(400)
  await gB.getByRole('radio', { name: /미실시/ }).first().click()
  await page.waitForTimeout(600)
  const st = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('areumdaun-care-v33') || '{}')
    const r = (s.residents || []).find((x) => (x.docs || []).some((d) => d.key === 'emergencyCare' && d.choices)) || (s.residents || [])[0]
    return { name: r?.name, doc: (r?.docs || []).find((d) => d.key === 'emergencyCare') }
  })
  console.log('간략판 저장:', JSON.stringify(st))
  await page.screenshot({ path: SHOT + '/lite-consent.png' })
}

/* 날짜 칸 — 신규 입소자 등록 모달 */
await page.getByRole('button', { name: /신규 입소자 등록/ }).first().click().catch(() => {})
await page.waitForTimeout(900)
const gs = await page.evaluate(() => [...document.querySelectorAll('[role="group"]')].map((g) => [...g.querySelectorAll('input[type="text"]')].map((i) => i.value)))
console.log('간략판 날짜 칸:', JSON.stringify(gs))
const first = page.locator('[role="group"] input[type="text"]').first()
if (await first.count()) {
  await first.evaluate((el) => el.focus())
  await page.keyboard.type('19551123', { delay: 80 })
  await page.waitForTimeout(300)
  console.log('간략판 입력:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[role="group"]')].map((g) => [...g.querySelectorAll('input[type="text"]')].map((i) => i.value)))))
}
await page.screenshot({ path: SHOT + '/lite-date.png' })
console.log('ERRS:', errs.slice(0, 4))
await browser.close()
