import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 좁은 표 칸·모바일에서 날짜 칸이 깨지지 않는지 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8899/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = '/workspace/work/areumdaun-care/shots-1209'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const errs = []
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 160)))
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click().catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1500)
}
const nav = async (no) => {
  const item = 'aside:visible nav button[title^="' + no + ' "]'
  if (!(await page.locator(item).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ force: true }).catch(() => {})
    await page.waitForTimeout(400)
  }
  await page.locator(item).first().click({ force: true }).catch(() => {})
  await page.waitForTimeout(1200)
}
const report = async (tag) => {
  const info = await page.evaluate(() => {
    const gs = [...document.querySelectorAll('[role="group"]')]
    const bad = gs.filter((g) => g.scrollWidth > g.clientWidth + 2).length
    const tiny = gs.map((g) => Math.round(g.getBoundingClientRect().width)).filter((w) => w > 0 && w < 96)
    return { n: gs.length, overflow: bad, widths: [...new Set(gs.map((g) => Math.round(g.getBoundingClientRect().width)))].slice(0, 8), tiny }
  })
  console.log(tag, JSON.stringify(info))
  return info
}

/* 3-5 유치도뇨관 관리기록 — 표 안 날짜 칸 */
await nav('3-5')
await report('3-5 조회:')
const editBtn = page.locator('button', { hasText: /^수정$|작성/ }).first()
if (await editBtn.count()) { await editBtn.click({ force: true }).catch(() => {}); await page.waitForTimeout(900) }
await report('3-5 수정:')
{
  const g = page.locator('[role="group"]').nth(1)
  const b = await g.boundingBox()
  if (b) await page.screenshot({ path: SHOT + '/22-nurse-foley.png', clip: { x: Math.max(0, b.x - 60), y: Math.max(0, b.y - 70), width: 420, height: 260 } })
}

const detail = await page.evaluate(() => {
  const g = [...document.querySelectorAll('[role="group"]')].find((x) => Math.round(x.getBoundingClientRect().width) === 91)
  if (!g) return 'none'
  const ins = [...g.querySelectorAll('input[type="text"]')].map((i) => ({
    w: Math.round(i.getBoundingClientRect().width), sw: i.scrollWidth, cw: i.clientWidth, ph: i.placeholder,
  }))
  const btn = g.querySelector('button')
  return { g: Math.round(g.getBoundingClientRect().width), ins, btnDisplay: btn ? getComputedStyle(btn).display : 'none' }
})
console.log('91px 상세:', JSON.stringify(detail))

/* 3-2 투약기록 — 시작일 칸 */
await nav('3-2')
await report('3-2 조회:')
await page.screenshot({ path: SHOT + '/23-nurse-med.png' })
console.log('ERRS:', errs.slice(0, 4))
await browser.close()
