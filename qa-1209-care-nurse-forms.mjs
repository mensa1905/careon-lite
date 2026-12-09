import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 케어온 2-1 요양급여제공기록 · 3-1 간호급여제공기록 개편 검증
 *  1) 미기록/없음 선택지 제거  2) 식사 종류·섭취량 두 줄 분리 + 2열  3) 가운데 정렬·열 폭
 *  4) 2-4 배설 자동 연동(2-1 화장실이용)  5) 주간 특이사항 박스 하나로 축소
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8091/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = process.env.SHOT ?? '/workspace/work/areumdaun-care/shots-1209'
const TAG = process.env.TAG ?? 'careon'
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
/* 표 계측 — 열 폭·넘침·버튼 글자 */
const care = await page.evaluate(() => {
  const tbl = document.querySelector('.care-matrix')
  if (!tbl) return { error: 'no care-matrix' }
  const rect = (el) => Math.round(el.getBoundingClientRect().width)
  const th = [...tbl.querySelectorAll('thead th')].map((t) => ({ cls: t.className.split(' ')[0], w: rect(t), txt: (t.textContent || '').trim().slice(0, 12) }))
  const wrap = tbl.closest('.freeze-tbl')
  const svc = [...tbl.querySelectorAll('tbody .c-svc')].slice(0, 4).map((t) => ({ w: rect(t), txt: (t.textContent || '').trim().slice(0, 24) }))
  const dayBtn = [...tbl.querySelectorAll('tbody .c-day button')].map((b) => b.textContent.trim())
  const groups = [...tbl.querySelectorAll('[role="group"]')]
  return {
    head: th,
    svc,
    tableW: rect(tbl),
    wrapW: wrap ? wrap.clientWidth : 0,
    overflowX: wrap ? wrap.scrollWidth - wrap.clientWidth : 0,
    lastDayRight: Math.max(...[...tbl.querySelectorAll('thead th')].map((t) => t.getBoundingClientRect().right)),
    labelTexts: [...tbl.querySelectorAll('tbody .c-svc')].map((t) => (t.textContent || '').trim().slice(0, 20)),
    buttons: { total: dayBtn.length, uniq: [...new Set(dayBtn)] },
    groups: { n: groups.length, widths: [...new Set(groups.map((g) => Math.round(g.getBoundingClientRect().width)))].slice(0, 10) },
    hasMi: dayBtn.filter((s) => s === '미기록' || s === '없음').length,
  }
})
console.log('[' + TAG + '] 2-1', JSON.stringify(care, null, 0))

/* 2-1 표 영역 캡처 */
const card = page.locator('.care-matrix').first()
await card.scrollIntoViewIfNeeded().catch(() => {})
{
  const box = await page.locator('.freeze-tbl').first().boundingBox()
  if (box) await page.screenshot({ path: `${SHOT}/${TAG}-care-table.png`, clip: { x: box.x, y: box.y, width: Math.min(box.width, 1440 - box.x), height: Math.min(box.height + 8, 700) } })
}
await page.screenshot({ path: `${SHOT}/${TAG}-care-full.png`, fullPage: false })

/* 화장실이용하기 칸 값 */
const toilet = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.care-matrix tbody tr')]
  const tr = rows.find((r) => (r.textContent || '').includes('화장실이용하기'))
  if (!tr) return 'no row'
  return [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()).slice(0, 9)
})
console.log('[' + TAG + '] 화장실이용하기 행:', JSON.stringify(toilet))

/* 3-1 */
await nav('3-1')
const nurse = await page.evaluate(() => {
  const tbl = document.querySelector('.nurse-matrix')
  if (!tbl) return { error: 'no nurse-matrix' }
  const rect = (el) => Math.round(el.getBoundingClientRect().width)
  const wrap = tbl.closest('.freeze-tbl')
  const dayBtn = [...tbl.querySelectorAll('tbody .n-day button')].map((b) => b.textContent.trim())
  const specialCard = [...document.querySelectorAll('[class*="Card"], section, div')].find(
    (d) => (d.textContent || '').includes('주간 특이사항 및 조치사항') && d.querySelector('textarea'),
  )
  const specialBox = document.querySelector('textarea[placeholder*="주간 혈압"], textarea[placeholder*="혈압"]')
  return {
    tableW: rect(tbl),
    wrapW: wrap ? wrap.clientWidth : 0,
    overflowX: wrap ? wrap.scrollWidth - wrap.clientWidth : 0,
    hasMi: dayBtn.filter((s) => s === '미기록').length,
    buttons: { total: dayBtn.length, uniq: [...new Set(dayBtn)] },
    specialHasSignRight: (specialCard?.textContent || '').includes('수급자 상태 요약'),
    specialTextareaH: specialBox ? Math.round(specialBox.getBoundingClientRect().height) : null,
    groups: [...new Set([...tbl.querySelectorAll('[role="group"]')].map((g) => Math.round(g.getBoundingClientRect().width)))]?.slice(0, 8),
  }
})
console.log('[' + TAG + '] 3-1', JSON.stringify(nurse, null, 0))
await page.locator('.nurse-matrix').first().scrollIntoViewIfNeeded().catch(() => {})
await page.evaluate(() => window.scrollBy(0, -90))
await page.waitForTimeout(200)
{
  const box = await page.locator('.freeze-tbl').first().boundingBox()
  if (box) await page.screenshot({ path: `${SHOT}/${TAG}-nurse-table.png`, clip: { x: box.x, y: box.y, width: Math.min(box.width, 1440 - box.x), height: Math.min(box.height + 8, 760) } })
}
await page.evaluate(() => window.scrollBy(0, 600))
await page.waitForTimeout(300)
await page.screenshot({ path: `${SHOT}/${TAG}-nurse-bottom.png` })

/* 2-4 배설 화면 — 2-1 자동값이 무엇을 세는지 대조 */
await nav('2-4')
const ex = await page.evaluate(() => {
  const t = document.querySelector('table')
  const totals = [...document.querySelectorAll('td')].map((td) => (td.textContent || '').trim()).filter((s) => s.startsWith('소변') && s.includes('교환')).slice(0, 3)
  return { totals }
})
console.log('[' + TAG + '] 2-4 합계:', JSON.stringify(ex))

if (errs.length) console.log('[' + TAG + '] ERRORS', JSON.stringify(errs))
await browser.close()
