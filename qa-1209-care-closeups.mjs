import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8094/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = process.env.SHOT ?? '/workspace/work/areumdaun-care/shots-1209'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, deviceScaleFactor: 2 })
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
await nav('3-1')
const ta = page.locator('textarea').first()
await ta.scrollIntoViewIfNeeded()
await page.waitForTimeout(500)
const info = await page.evaluate(() => {
  const t = document.querySelector('textarea')
  const card = t.closest('div[class*="rounded-2xl"], div[class*="rounded-xl"]')?.parentElement ?? t.parentElement
  void card
  const r = t.getBoundingClientRect()
  return { taY: Math.round(r.y), taH: Math.round(r.height), taW: Math.round(r.width), view: window.innerHeight }
})
console.log('textarea', JSON.stringify(info))
await page.screenshot({ path: `${SHOT}/after-3-1-special.png`, clip: { x: 300, y: Math.max(0, info.taY - 120), width: 900, height: 330 } }).catch((e) => console.log('shot fail', String(e).slice(0, 120)))

/* 2-1 특이사항 줄 확대 — 표 안 줄 */
await nav('2-1')
const box = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.care-matrix tbody tr')].find((r) => (r.textContent || '').trim().startsWith('특이사항'))
  if (!tr) return null
  tr.scrollIntoView({ block: 'center' })
  const b = tr.getBoundingClientRect()
  return { x: b.x, y: b.y, w: b.width, h: b.height }
})
await page.waitForTimeout(400)
if (box) {
  const b2 = await page.evaluate(() => {
    const tr = [...document.querySelectorAll('.care-matrix tbody tr')].find((r) => (r.textContent || '').trim().startsWith('특이사항'))
    const b = tr.getBoundingClientRect()
    return { x: b.x, y: b.y, w: b.width, h: b.height }
  })
  await page.screenshot({ path: `${SHOT}/after-2-1-specialrow.png`, clip: { x: b2.x, y: b2.y, width: b2.w, height: Math.min(b2.h, 200) } }).catch((e) => console.log('shot2 fail', String(e).slice(0, 120)))
}
/* 작성자·미리보기 확인용 표 아래 카드 */
await page.evaluate(() => {
  const el = document.querySelector('[data-week-note]')
  el?.scrollIntoView({ block: 'center' })
})
await page.waitForTimeout(400)
const wb = await page.evaluate(() => {
  const el = document.querySelector('[data-week-note]')
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
})
if (wb) await page.screenshot({ path: `${SHOT}/after-2-1-weeknote.png`, clip: { x: wb.x, y: Math.max(0, wb.y), width: wb.w, height: Math.min(wb.h, 400) } }).catch(() => {})
await browser.close()
