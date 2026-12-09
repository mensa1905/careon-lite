import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 좁은 화면(390px)·표 안 날짜 칸이 깨지지 않는지 확인 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8899/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = '/workspace/work/areumdaun-care/shots-1209'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
const errs = []
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 160)))
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click().catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1500)
}
const openMenu = async () => {
  const m = page.locator('button[title="메뉴 열기"]:visible').first()
  if (await m.count()) await m.click({ force: true }).catch(() => {})
  await page.waitForTimeout(400)
}
await openMenu()
await page.locator('aside:visible nav button[title^="1."]').first().click().catch(() => {})
await page.waitForTimeout(500)
await openMenu()
await page.locator('aside:visible nav button[title^="1-1 "]').first().click().catch(() => {})
await page.waitForTimeout(1500)

/* 신규 입소자 등록 모달 — 날짜 칸이 390px 안에 들어가는지 */
await page.getByRole('button', { name: /신규 입소자 등록/ }).first().click().catch(() => {})
await page.waitForTimeout(1200)
const info = await page.evaluate(() => {
  const gs = [...document.querySelectorAll('[role="group"]')]
  return gs.map((g) => {
    const r = g.getBoundingClientRect()
    const chain = []
    let p = g.parentElement
    for (let i = 0; i < 4 && p; i += 1) { chain.push(Math.round(p.getBoundingClientRect().width)); p = p.parentElement }
    return { w: Math.round(r.width), chain, v: [...g.querySelectorAll('input[type="text"]')].map((i) => i.value) }
  })
})
console.log('모달 날짜 칸:', JSON.stringify(info))
await page.screenshot({ path: SHOT + '/18-mobile-new-resident.png' })
const style = await page.evaluate(() => {
  const g = document.querySelector('[role="group"]')
  if (!g) return 'none'
  const cs = getComputedStyle(g)
  return {
    w: Math.round(g.getBoundingClientRect().width), cssWidth: cs.width, minWidth: cs.minWidth, display: cs.display, flex: cs.flex,
    parentW: Math.round(g.parentElement.getBoundingClientRect().width), parentDisplay: getComputedStyle(g.parentElement).display,
    ins: [...g.querySelectorAll('input[type="text"]')].map((i) => ({ w: Math.round(i.getBoundingClientRect().width), fb: getComputedStyle(i).flexBasis })),
  }
})
console.log('그룹 스타일:', JSON.stringify(style))
const dims = await page.evaluate(() => ({
  inner: window.innerWidth,
  docW: document.documentElement.scrollWidth,
  bodyW: document.body.scrollWidth,
  dialog: document.querySelector('[data-app-dialog]')?.getBoundingClientRect().width,
}))
console.log('폭:', JSON.stringify(dims))
const y = page.locator('[role="group"] input[type="text"]').first()
if (await y.count()) {
  await y.evaluate((el) => el.focus())
  await page.keyboard.type('19551123', { delay: 80 })
  await page.waitForTimeout(300)
  console.log('모바일 입력:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[role="group"]')].map((g) => [...g.querySelectorAll('input[type="text"]')].map((i) => i.value)))))
  await page.screenshot({ path: SHOT + '/19-mobile-typed.png' })
}
/* 문서 전체 가로 넘침 확인 */
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
console.log('가로 넘침(px):', overflow)
console.log('ERRS:', errs.slice(0, 4))
await browser.close()
