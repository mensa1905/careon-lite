/* 2026-12-12 — 세 가지 수정 검증
 *  ① 2-1 「자동」 표기·녹색 음영 제거
 *  ② 2-1 목욕 「✓제공」 해제 가드(2-5 기록 있으면 팝업·유지 / 없으면 해제)
 *  ③ 2-2 식사종류·섭취량·물 날짜 칸 정렬
 * 사용: BASE=http://127.0.0.1:8301/careon/ VW=1440 SHOT=/workspace/downloads/1212-3fix node qa-1212-3fix.mjs
 */
import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
]
  .filter(Boolean)
  .join(':')

const BASE = process.env.BASE ?? 'http://127.0.0.1:8301/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const VW = Number(process.env.VW ?? 1440)
const SHOT = process.env.SHOT ?? '/workspace/downloads/1212-3fix'
const TAG = process.env.TAG ?? 'main'
let pass = 0
let fail = 0
const ok = (n, c, x = '') => {
  c ? pass++ : fail++
  console.log(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`)
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: VW, height: VW < 600 ? 844 : 1000 }, isMobile: VW < 600, hasTouch: VW < 600 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))

await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(1200)
}

const openDrawer = async () => {
  if (VW >= 1024) return
  const m = page.locator('button[title="메뉴 열기"]:visible').first()
  if (await m.count()) await m.click({ timeout: 2000, force: true }).catch(() => {})
  await page.waitForTimeout(300)
}
const closeDrawer = async () => {
  if (VW >= 1024) return
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(300)
}
const openScreen = async (no, textRe) => {
  await openDrawer()
  const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  if (await sbox.count()) {
    await sbox.fill(no)
    await page.waitForTimeout(500)
  }
  const hit = page.locator('nav:visible button').filter({ hasText: textRe }).first()
  await hit.click({ timeout: 3000, force: true }).catch(() => {})
  await closeDrawer()
  await page.waitForTimeout(1200)
}
const mainText = () => page.evaluate(() => document.querySelector('main')?.innerText ?? '')
const closeAnyModal = async () => {
  const x = page.locator('[data-app-dialog] button:has-text("취소")').first()
  if (await x.count()) await x.click({ force: true }).catch(() => {})
  const c = page.locator('[data-app-dialog] button:has-text("확인")').first()
  if (await c.count()) await c.click({ force: true }).catch(() => {})
  await page.waitForTimeout(300)
}

/* ───────── ① 2-1 자동 표기·음영 ───────── */
await openScreen('2-1', /요양급여제공/)
await page.waitForTimeout(800)
ok('2-1 화면 열림', (await mainText()).includes('특이사항') || (await mainText()).includes('요양급여'))
await page.screenshot({ path: `${SHOT}/${TAG}-21-top.png`, fullPage: false })

const autoBadges = await page.evaluate(() => {
  const main = document.querySelector('main')
  if (!main) return -1
  return [...main.querySelectorAll('span,b,div,em,strong')].filter(
    (e) => e.children.length === 0 && e.textContent.trim() === '자동',
  ).length
})
ok('2-1 「자동」 배지 0개', autoBadges === 0, `count=${autoBadges}`)

const brandBadges = await page.evaluate(() => {
  const main = document.querySelector('main')
  if (!main) return -1
  const hits = []
  main.querySelectorAll('[class*="bg-brand-600"],[class*="bg-brand-50"],[class*="bg-brand-100"]').forEach((e) => {
    if (e.children.length) return
    const t = (e.textContent || '').trim()
    // 혈압·체온 연계값만 든 잎 요소이거나 「자동」 글자면 문제
    if (t === '자동' || /^(\d{2,3}\/\d{2,3})( · \d{2}\.\d℃)?$/.test(t)) hits.push(t.slice(0, 40))
  })
  return hits
})
ok('2-1 혈압·체온 연계값에 녹색 바탕 없음', brandBadges.length === 0, JSON.stringify(brandBadges))

/* 혈압 칸 위 연계값 — 바탕 투명 확인 */
const linkedStyle = await page.evaluate(() => {
  const main = document.querySelector('main')
  if (!main) return null
  const el = [...main.querySelectorAll('span')].find((s) => /^\d{2,3}\/\d{2,3}( · \d{2}\.\d℃)?$/.test(s.textContent.trim()))
  if (!el) return null
  const cs = getComputedStyle(el)
  return { text: el.textContent.trim(), bg: cs.backgroundColor, color: cs.color }
})
ok('2-1 혈압/체온 값이 일반 글씨로 표시', !!linkedStyle && /rgba\(0, 0, 0, 0\)|transparent/.test(linkedStyle.bg), JSON.stringify(linkedStyle))

/* 하단 특이사항 안내 — 녹색 바탕 아님 */
const hintBox = await page.evaluate(() => {
  const main = document.querySelector('main')
  const el = [...main.querySelectorAll('div')].find((d) => d.children.length === 0 && d.textContent.trim().length > 4 && d.closest('td') && /투약|간호|특이/.test(d.textContent) && getComputedStyle(d).backgroundColor !== 'rgba(0, 0, 0, 0)')
  return el ? { text: el.textContent.slice(0, 40), bg: getComputedStyle(el).backgroundColor } : null
})
ok('2-1 특이사항 연계 안내에 색 바탕 없음', hintBox === null, JSON.stringify(hintBox))

/* ───────── ② 목욕 제공 해제 가드 ───────── */
const bathInfo = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('main tbody tr')]
  const row = rows.find((r) => /^목\s*욕/.test((r.querySelector('td.c-svc')?.innerText || '').replace(/\s+/g, ' ').trim()))
  if (!row) return null
  const days = [...document.querySelectorAll('main thead tr th')].map((th) => th.innerText.replace(/\s+/g, ' ').trim()).filter((t) => /\d\.\d/.test(t))
  const tds = [...row.querySelectorAll('td.c-day')]
  const cells = tds.map((td, i) => {
    const b = td.querySelector('button')
    return { i, label: days[i] ?? '', pressed: b?.getAttribute('aria-checked') ?? b?.getAttribute('aria-pressed'), txt: b?.innerText ?? '' }
  })
  return { days, cells }
})
ok('2-1 목욕 줄 찾음', !!bathInfo, bathInfo ? JSON.stringify(bathInfo.cells) : '')
await page.screenshot({ path: `${SHOT}/${TAG}-21-bathrow.png`, fullPage: false, clip: undefined })

/* 기록이 있는 날(✓ + 상태관찰) 의 [✓제공]을 눌러 해제 시도 */
const blockIdx = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('main tbody tr')]
  const row = rows.find((r) => /^목\s*욕/.test((r.querySelector('td.c-svc')?.innerText || '').replace(/\s+/g, ' ').trim()))
  if (!row) return -1
  const tds = [...row.querySelectorAll('td.c-day')]
  for (let i = 0; i < tds.length; i++) {
    const b = tds[i].querySelector('button')
    const detail = /상태관찰/.test(tds[i].innerText)
    if (b && b.innerText.includes('✓') && detail) return i
  }
  return -1
})
ok('기록이 있는 목욕 날 찾음', blockIdx >= 0, `idx=${blockIdx}`)

if (blockIdx >= 0) {
  const cellBtn = page.locator('main tbody tr', { has: page.locator('td.c-svc').filter({ hasText: /^목\s*욕/ }) }).locator('td.c-day button').nth(blockIdx)
  await cellBtn.click({ force: true }).catch(() => {})
  await page.waitForTimeout(600)
  const modal = page.locator('[data-app-dialog]')
  const mtxt = (await modal.count()) ? (await modal.first().innerText()).replace(/\s+/g, ' ') : ''
  ok('기록 있는 날 해제 → 팝업', /목욕기록이 있습니다\. 2-5 목욕기록을 먼저 삭제해주세요\./.test(mtxt), mtxt.slice(0, 120))
  await page.screenshot({ path: `${SHOT}/${TAG}-21-bathblock.png`, fullPage: false })
  /* 팝업을 닫고 체크가 유지되는지 */
  const okBtn = modal.locator('button', { hasText: /^확인$/ }).first()
  if (await okBtn.count()) await okBtn.click({ force: true }).catch(() => {})
  else await closeAnyModal()
  await page.waitForTimeout(500)
  const still = await page.evaluate((idx) => {
    const rows = [...document.querySelectorAll('main tbody tr')]
    const row = rows.find((r) => /^목\s*욕/.test((r.querySelector('td.c-svc')?.innerText || '').replace(/\s+/g, ' ').trim()))
    const tds = [...row.querySelectorAll('td.c-day')]
    const b = tds[idx]?.querySelector('button')
    return b?.getAttribute('aria-checked') === 'true' || !!b?.className.includes('brand')
  }, blockIdx)
  ok('팝업 확인 후에도 ✓제공 유지', still === true, String(still))
}

/* 기록이 없는 날 — ✓를 찍었다가 다시 눌러 해제 */
const emptyIdx = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('main tbody tr')]
  const row = rows.find((r) => /^목\s*욕/.test((r.querySelector('td.c-svc')?.innerText || '').replace(/\s+/g, ' ').trim()))
  if (!row) return -1
  const tds = [...row.querySelectorAll('td.c-day')]
  for (let i = 0; i < tds.length; i++) {
    const b = tds[i].querySelector('button')
    if (b && b.getAttribute('aria-checked') !== 'true' && !/상태관찰/.test(tds[i].innerText)) return i
  }
  return -1
})
ok('기록 없는 목욕 날 찾음', emptyIdx >= 0, `idx=${emptyIdx}`)
if (emptyIdx >= 0) {
  const rowLoc = page.locator('main tbody tr', { has: page.locator('td.c-svc').filter({ hasText: /^목\s*욕/ }) })
  const b = rowLoc.locator('td.c-day button').nth(emptyIdx)
  await b.click({ force: true }).catch(() => {})
  await page.waitForTimeout(500)
  await closeAnyModal()
  const onNow = await page.evaluate((idx) => {
    const rows = [...document.querySelectorAll('main tbody tr')]
    const row = rows.find((r) => /^목\s*욕/.test((r.querySelector('td.c-svc')?.innerText || '').replace(/\s+/g, ' ').trim()))
    const tds = [...row.querySelectorAll('td.c-day')]
    return tds[idx]?.querySelector('button')?.getAttribute('aria-checked') === 'true'
  }, emptyIdx)
  await b.click({ force: true }).catch(() => {})
  await page.waitForTimeout(500)
  const modalAfter = await page.locator('[data-app-dialog]').count()
  const offNow = await page.evaluate((idx) => {
    const rows = [...document.querySelectorAll('main tbody tr')]
    const row = rows.find((r) => /^목\s*욕/.test((r.querySelector('td.c-svc')?.innerText || '').replace(/\s+/g, ' ').trim()))
    const tds = [...row.querySelectorAll('td.c-day')]
    return tds[idx]?.querySelector('button')?.getAttribute('aria-checked') === 'true'
  }, emptyIdx)
  ok('기록 없는 날은 ✓찍기 → 해제 정상', onNow === true && offNow === false && modalAfter === 0, `on=${onNow} off=${offNow} modal=${modalAfter}`)
  await closeAnyModal()
}

/* ───────── ③ 2-2 정렬 ───────── */
await openScreen('2-2', /식이형태/)
await page.waitForTimeout(900)
await page.screenshot({ path: `${SHOT}/${TAG}-22-top.png`, fullPage: false })

const align = await page.evaluate(() => {
  const main = document.querySelector('main')
  const table = [...main.querySelectorAll('table')].find((t) => /식사종류|식이형태/.test(t.innerText) && t.querySelectorAll('thead th').length >= 8)
  if (!table) return { err: 'table not found' }
  const head = [...table.querySelectorAll('thead tr:first-child th')].filter((th) => th.colSpan >= 5)
  const kindRow = [...table.querySelectorAll('tbody tr')].find((r) => (r.querySelector('th')?.innerText || '').includes('일반식'))
  const mealRow = [...table.querySelectorAll('tbody tr')].find((r) => (r.querySelector('th')?.innerText || '').trim() === '아침')
  if (!head.length || !kindRow || !mealRow) return { err: 'rows missing', head: head.length }
  const kindCells = [...kindRow.children].filter((c) => c.tagName === 'TD')
  const mealCells = [...mealRow.children].filter((c) => c.tagName === 'TD')
  const out = []
  for (let i = 0; i < head.length; i++) {
    const h = head[i].getBoundingClientRect()
    const k = kindCells[i]?.getBoundingClientRect()
    const m = mealCells[i * 5]?.getBoundingClientRect()
    const mEnd = mealCells[i * 5 + 4]?.getBoundingClientRect()
    out.push({
      day: head[i].innerText.replace(/\s+/g, ' ').trim(),
      headL: Math.round(h.left),
      kindL: k ? Math.round(k.left) : null,
      mealL: m ? Math.round(m.left) : null,
      mealR: mEnd ? Math.round(mEnd.right) : null,
      headW: Math.round(h.width),
      kindW: k ? Math.round(k.width) : null,
      mealW: m && mEnd ? Math.round(mEnd.right - m.left) : null,
      dKind: k ? Math.round(Math.abs(k.left - h.left)) : null,
      dMeal: m ? Math.round(Math.abs(m.left - h.left)) : null,
    })
  }
  return { out, pageOver: document.documentElement.scrollWidth - document.documentElement.clientWidth }
})
if (align.out) {
  const bad = align.out.filter((r) => (r.dKind ?? 99) > 1 || (r.dMeal ?? 99) > 1)
  ok('2-2 요일 칸 정렬(식사종류·섭취량이 같은 요일선)', bad.length === 0, JSON.stringify(align.out))
  ok('2-2 날짜 칸 폭 일치(식사종류 = 섭취량 5칸)', align.out.every((r) => Math.abs((r.kindW ?? 0) - (r.mealW ?? 0)) <= 1), JSON.stringify(align.out.map((r) => [r.day, r.kindW, r.mealW])))
  ok('2-2 화면 가로 넘침 없음', align.pageOver === 0, `over=${align.pageOver}`)
} else {
  ok('2-2 표 찾음', false, JSON.stringify(align))
}
/* 표 안쪽 가로 스크롤 상자 — 390px 에서 옆으로 밀어 마지막 요일까지 보이는지 */
const scrollInfo = await page.evaluate(() => {
  const box = [...document.querySelectorAll('main .freeze-tbl')].find((d) => d.scrollWidth > d.clientWidth + 4)
  return box ? { scrollW: box.scrollWidth, clientW: box.clientWidth } : null
})
ok('2-2 가로 스크롤 상자 존재(넓은 표)', !!scrollInfo, JSON.stringify(scrollInfo))
await page.screenshot({ path: `${SHOT}/${TAG}-22-bottom.png`, fullPage: false })

console.log(TAG, `RESULT pass=${pass} fail=${fail}`)
console.log(TAG, 'CONSOLE-ERRORS', errors.length, JSON.stringify(errors.slice(0, 5)))
await browser.close()
