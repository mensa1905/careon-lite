import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 2-1·3-1 개편 인쇄물·부분 확대 검증 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8093/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = process.env.SHOT ?? '/workspace/work/areumdaun-care/shots-1209'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, deviceScaleFactor: 2 })
const errs = []
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 200)))
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1600)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click().catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1400)
}
const nav = async (no) => {
  const item = 'aside:visible nav button[title^="' + no + ' "]'
  if (!(await page.locator(item).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ force: true }).catch(() => {})
    await page.waitForTimeout(400)
  }
  await page.locator(item).first().click({ force: true }).catch(() => {})
  await page.waitForTimeout(1300)
}

await nav('2-1')
/* 식사 종류·섭취량 두 줄 + 특이사항 줄 확대 */
const rowBox = async (needle) =>
  page.evaluate((n) => {
    const tr = [...document.querySelectorAll('.care-matrix tbody tr')].find((r) => (r.textContent || '').includes(n))
    if (!tr) return null
    const b = tr.getBoundingClientRect()
    return { x: b.x, y: b.y, width: b.width, height: b.height }
  }, needle)
for (const [name, needle] of [
  ['meal', '식사 종류'],
  ['intake', '섭취량'],
  ['toilet', '화장실이용하기'],
  ['special', '특이사항'],
]) {
  const b = await rowBox(needle)
  if (!b) continue
  await page.evaluate(() => window.scrollBy(0, -1))
  const box = await page.evaluate((bb) => ({ x: bb.x, y: bb.y - window.scrollY + (window.innerHeight - window.innerHeight), width: bb.width, height: bb.height }), b)
  void box
  const el = await page.evaluate((bb) => {
    const r = (sel) => {
      const t = [...document.querySelectorAll('.care-matrix tbody tr')].find((x) => (x.textContent || '').includes(sel))
      return t ? t.getBoundingClientRect() : null
    }
    const rr = r(bb)
    return rr ? { x: rr.x, y: rr.y, width: rr.width, height: rr.height } : null
  }, needle)
  if (el) await page.screenshot({ path: `${SHOT}/after-2-1-${name}.png`, clip: { x: el.x, y: Math.max(0, el.y), width: Math.min(el.width, 1440 - el.x), height: Math.min(el.height + 4, 1050 - Math.max(0, el.y)) } }).catch(() => {})
}

/* 주간 기록지 인쇄물 */
await page.locator('button', { hasText: '주간 기록지' }).first().click().catch(() => {})
await page.waitForTimeout(1200)
await page.emulateMedia({ media: 'print' })
await page.waitForTimeout(600)
const carePrint = await page.evaluate(() => {
  const layer = document.querySelector('.print-layer') ?? document.body
  const t = layer.innerText || ''
  const idx = t.indexOf('화장실이용')
  return {
    hasLayer: !!document.querySelector('.print-layer'),
    toiletLine: idx >= 0 ? t.slice(idx, idx + 60).replace(/\n/g, ' | ') : '(없음)',
    hasMealLabel: t.includes('식사 종류') && t.includes('섭취량'),
    hasSpecial: t.includes('특이사항'),
  }
})
console.log('[print 2-1]', JSON.stringify(carePrint))
{
  const box = await page.evaluate(() => {
    const el = document.querySelector('.print-layer .print-page, .print-layer')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 1400) }
  })
  if (box) await page.screenshot({ path: `${SHOT}/after-2-1-print.png`, clip: box, fullPage: true }).catch(() => {})
}
await page.pdf({ path: `${SHOT}/after-2-1-print.pdf`, format: 'A4', landscape: true }).catch(() => {})
await page.emulateMedia({ media: 'screen' })

/* 3-1 */
await nav('3-1')
const specialCard = page.locator('[data-week-special]')
void specialCard
const nurseCard = await page.evaluate(() => {
  const heads = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && (e.textContent || '').trim() === '주간 특이사항 및 조치사항')
  const head = heads[heads.length - 1]
  if (!head) return null
  let card = head
  for (let i = 0; i < 6 && card.parentElement; i++) card = card.parentElement
  const r = card.getBoundingClientRect()
  return { x: r.x, y: r.y, width: r.width, height: r.height }
})
if (nurseCard) await page.screenshot({ path: `${SHOT}/after-3-1-special.png`, clip: { x: nurseCard.x, y: Math.max(0, nurseCard.y), width: nurseCard.width, height: Math.min(nurseCard.height, 1050) } }).catch(() => {})
await page.locator('button', { hasText: '주간 기록지' }).first().click().catch(() => {})
await page.waitForTimeout(1200)
await page.emulateMedia({ media: 'print' })
await page.waitForTimeout(600)
const nursePrint = await page.evaluate(() => {
  const layer = document.querySelector('.print-layer') ?? document.body
  const t = layer.innerText || ''
  return {
    hasSpecial: t.includes('주간 특이사항 및 조치사항'),
    hasStaffSign: t.includes('담당자 서명'),
    hasHeadSign: t.includes('확인자'),
    daySign: t.includes('날짜별 서명'),
  }
})
console.log('[print 3-1]', JSON.stringify(nursePrint))
if (errs.length) console.log('ERRORS', JSON.stringify(errs))
await browser.close()
