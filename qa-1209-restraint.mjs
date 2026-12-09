import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 1-1-3 수급자 제재 기록: 통지일시(제재일시) 표기·가운데 정렬(화면·인쇄) */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8899/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = process.env.SHOT ?? '/workspace/work/areumdaun-care/shots-1209'

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const errs = []
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 200)))
page.on('console', (m) => m.type() === 'error' && errs.push('CONSOLE ' + m.text().slice(0, 200)))
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(1500)
}
await page.locator('aside:visible nav button[title^="1."]').first().click().catch(() => {})
await page.waitForTimeout(400)
await page.locator('aside:visible nav button[title^="1-1 "]').first().click()
await page.waitForTimeout(1200)
await page.locator('button', { hasText: '각종 서약서' }).first().click()
await page.waitForTimeout(1200)

const screen = await page.evaluate(() => {
  const t = [...document.querySelectorAll('table')].find((x) => (x.innerText || '').includes('통지일시(제재일시)'))
  if (!t) return 'none'
  const th = [...t.querySelectorAll('thead th')].map((c) => `${c.innerText}:${getComputedStyle(c).textAlign}`)
  const td = [...t.querySelectorAll('tbody td')].slice(0, 8).map((c) => getComputedStyle(c).textAlign)
  return { head: th, cells: td, header: t.querySelector('thead')?.innerText.replace(/\n/g, ' | ') }
})
console.log('화면 표:', JSON.stringify(screen))
const tbl = page.locator('table', { hasText: '통지일시(제재일시)' }).first()
await tbl.scrollIntoViewIfNeeded()
await page.waitForTimeout(400)
const tb = await tbl.boundingBox()
if (tb) await page.screenshot({ path: '/workspace/downloads/careon-1209-restraint.png', clip: { x: Math.max(0, tb.x - 10), y: Math.max(0, tb.y - 60), width: Math.min(tb.width + 20, 1180), height: tb.height + 80 } })

/* 인쇄 — 개인 편철 일괄 출력 → 4단 1-1-3 */
await page.getByRole('button', { name: /개인 편철 일괄 출력/ }).first().click()
await page.waitForTimeout(2200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').replace(/\s/g, '').startsWith('4단'))
  if (b) b.click()
})
await page.waitForTimeout(1500)
const print = await page.evaluate(() => {
  const paper = document.querySelector('.doc-preview-paper')
  if (!paper) return 'none'
  const t = [...paper.querySelectorAll('table')].find((x) => (x.innerText || '').includes('통지일시(제재일시)'))
  if (!t) return 'no-table'
  const th = [...t.querySelectorAll('thead th')].map((c) => `${c.innerText}:${getComputedStyle(c).textAlign}`)
  const td = [...t.querySelectorAll('tbody td')].slice(0, 8).map((c) => getComputedStyle(c).textAlign)
  return { head: th, cells: td }
})
console.log('인쇄 표:', JSON.stringify(print))
const pb = await page.evaluate(() => {
  const paper = document.querySelector('.doc-preview-paper')
  const t = paper && [...paper.querySelectorAll('table')].find((x) => (x.innerText || '').includes('통지일시(제재일시)'))
  if (!t) return null
  const r = t.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
})
if (pb) {
  await page.evaluate(() => {
    const paper = document.querySelector('.doc-preview-paper')
    const t = paper && [...paper.querySelectorAll('table')].find((x) => (x.innerText || '').includes('통지일시(제재일시)'))
    t?.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(600)
  const pb2 = await page.evaluate(() => {
    const paper = document.querySelector('.doc-preview-paper')
    const t = paper && [...paper.querySelectorAll('table')].find((x) => (x.innerText || '').includes('통지일시(제재일시)'))
    const r = t?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
  })
  if (pb2) await page.screenshot({ path: '/workspace/downloads/careon-1209-restraint-print.png', clip: { x: Math.max(0, pb2.x - 20), y: Math.max(0, pb2.y - 40), width: Math.min(pb2.w + 40, 1200), height: pb2.h + 70 } })
}
console.log('ERRS:', errs.slice(0, 5))
await browser.close()
