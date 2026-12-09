/* 2026-12-09 2-4 교환 자동체크 + 3-1 소변·대변 자동 연동 라이브 검증
 *  · 2-4: 소변(○)을 찍으면 같은 시간대 교환(✓)이 자동으로 켜지는지, 대변도 같은지
 *  · 교환만 따로 끌 수 있는지(소변/대변 값은 그대로), 소변을 끌 때 교환은 남는지
 *  · 3-1: 같은 수급자·같은 날짜 소변/대변 칸에 2-4 횟수와 「2-4 자동」 배지가 뜨는지,
 *         칸을 누르면 2-4 배설관찰기록으로 가는지, 주간 인쇄물에도 같은 횟수가 찍히는지
 *  · 데스크톱(1440)·모바일(390) 가로 넘침 0
 *   BASE=... SHOT=... OUT=... VW=... TAG=...
 */
import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
]
  .filter(Boolean)
  .join(':')

const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const BASE = process.env.BASE ?? 'https://mensa1905.github.io/careon/'
const SHOT = process.env.SHOT ?? '/workspace/work/areumdaun-care/shots-1209'
const OUT = process.env.OUT ?? ''
const W = Number(process.env.VW ?? 1440)
const TAG = process.env.TAG ?? 'main'
const FULL = process.env.FULL !== '0' // 기능 검증까지 할지(모바일은 넘침만 보는 경우가 있다)

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({
  viewport: { width: W, height: W < 600 ? 844 : 1000 },
  deviceScaleFactor: 2,
  isMobile: W < 600,
  hasTouch: W < 600,
})
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
await page.addInitScript(() => {
  window.print = () => {}
})
await page.goto(BASE + '?cache=' + Date.now(), { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2300)

const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click().catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1600)
}

const nav = async (no) => {
  const menuBtn = page.locator('button[title="메뉴 열기"]:visible').first()
  if (W < 640 && (await menuBtn.count())) {
    await menuBtn.click({ force: true }).catch(() => {})
    await page.waitForTimeout(450)
  }
  const item = 'aside:visible nav button[title^="' + no + ' "]'
  if (!(await page.locator(item).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ force: true }).catch(() => {})
    await page.waitForTimeout(400)
    if (W < 640 && (await menuBtn.count())) {
      await menuBtn.click({ force: true }).catch(() => {})
      await page.waitForTimeout(450)
    }
  }
  await page.locator(item).first().click({ force: true }).catch(() => {})
  await page.waitForTimeout(1800)
}

const dash = () =>
  page.evaluate(() => ({
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }))

/* ─────────────── 2-4 배설관찰기록 ─────────────── */
await nav('2-4')
console.log(TAG, 'OVERFLOW-2-4', JSON.stringify(await dash()))

/* 조회 모드 양식은 disabled fieldset — [수정](미작성 시 [작성])을 눌러야 찍힌다 */
const clickText = (t) =>
  page.evaluate((txt) => {
    const bs = [...document.querySelectorAll('button')].filter((b) => (b.textContent || '').trim() === txt)
    const vis = bs.find((b) => b.getBoundingClientRect().width > 0 && !b.disabled)
    if (!vis) return 'none'
    vis.click()
    return 'ok'
  }, t)
console.log(TAG, 'EDIT-CLICK', await clickText('수정'), await clickText('작성'))
await page.waitForTimeout(1000)
console.log(TAG, 'EDIT-MODE-rofieldsets', await page.locator('fieldset[data-ro="1"]').count())

/* 요일 칸(0=월 … 6=일) 구조 확인 + 기록이 하나도 없는 첫 칸을 시험 대상으로 잡는다 */
const info = await page.evaluate(() => {
  const tbl = document.querySelector('.freeze-tbl table')
  if (!tbl) return null
  const rows = [...tbl.querySelectorAll('tbody tr')]
  const head = [...tbl.querySelectorAll('thead th')].filter((th) => th.colSpan === 4)
  return {
    rows: rows.length,
    heads: head.map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()),
    tableW: tbl.scrollWidth,
    boxW: tbl.parentElement ? tbl.parentElement.clientWidth : null,
  }
})
console.log(TAG, 'GRID', JSON.stringify(info))

const cell = (hourIdx, dayIdx, k) =>
  page.evaluate(
    ({ h, d, kk }) => {
      const tr = document.querySelectorAll('.freeze-tbl table tbody tr')[h]
      const td = tr?.children[1 + d * 4 + kk]
      const btns = [...(td?.querySelectorAll('button') ?? [])]
      return {
        n: btns.length,
        on: btns.map((b) => b.getAttribute('aria-checked') === 'true'),
        labels: btns.map((b) => b.getAttribute('aria-label')),
      }
    },
    { h: hourIdx, d: dayIdx, kk: k },
  )
const clickCell = (hourIdx, dayIdx, k, btnIdx = 0) =>
  page.evaluate(
    ({ h, d, kk, i }) => {
      const tr = document.querySelectorAll('.freeze-tbl table tbody tr')[h]
      const td = tr?.children[1 + d * 4 + kk]
      const b = [...(td?.querySelectorAll('button') ?? [])][i]
      if (!b) return 'no-btn'
      b.click()
      return 'ok'
    },
    { h: hourIdx, d: dayIdx, kk: k, i: btnIdx },
  )

/* 시험할 날짜 칸 — 24시간 모두 빈 첫 칸 */
const dayIdx = await page.evaluate(() => {
  const tbl = document.querySelector('.freeze-tbl table')
  const rows = [...tbl.querySelectorAll('tbody tr')].slice(0, 24)
  for (let d = 0; d < 7; d++) {
    let touched = false
    for (const tr of rows) {
      for (let k = 1; k <= 3; k++) {
        const td = tr.children[1 + d * 4 + k]
        const b = td?.querySelector('button[aria-checked="true"]')
        if (b) touched = true
      }
    }
    if (!touched) return d
  }
  return -1
})
console.log(TAG, 'DAY', dayIdx, 'of', JSON.stringify(info?.heads ?? []))
if (dayIdx < 0) {
  console.log(TAG, 'CHECK target-day', 'FAIL — 빈 요일 칸이 없습니다')
  await browser.close()
  process.exit(0)
}

const dayLabel = (info?.heads?.[dayIdx] ?? '').split(' ')[0]
const md = (info?.heads?.[dayIdx] ?? '').match(/(\d+)\.(\d+)/)
const dateISO = md ? `2026-${String(Number(md[1])).padStart(2, '0')}-${String(Number(md[2])).padStart(2, '0')}` : ''
console.log(TAG, 'TARGET', dayLabel, dateISO)

/* 1) 소변을 찍으면 교환이 자동으로 켜진다 */
await clickCell(0, dayIdx, 1, 0)
await page.waitForTimeout(700)
let urine = await cell(0, dayIdx, 1)
let change = await cell(0, dayIdx, 3)
console.log(TAG, 'STEP1-소변찍기', JSON.stringify({ urine, change }))
console.log(TAG, 'CHECK auto-change-on-urine', urine.on[0] && change.on[0] ? 'PASS' : 'FAIL')

/* 2) 대변도 같다 */
await clickCell(2, dayIdx, 2, 0)
await page.waitForTimeout(700)
let stool = await cell(2, dayIdx, 2)
change = await cell(2, dayIdx, 3)
console.log(TAG, 'STEP2-대변찍기', JSON.stringify({ stool, change }))
console.log(TAG, 'CHECK auto-change-on-stool', stool.on[0] && change.on[0] ? 'PASS' : 'FAIL')

/* 3) 저장 값 확인 — '분|소변|대변|교환' */
const stored = await page.evaluate((d) => {
  const s = JSON.parse(localStorage.getItem('areumdaun-care-v33') || '{}')
  const keys = Object.keys(s.careExcretion || {}).filter((k) => k.endsWith('|' + d))
  return keys.map((k) => ({ k, row01: s.careExcretion[k]?.['01'] ?? '', row03: s.careExcretion[k]?.['03'] ?? '' }))
}, dateISO)
console.log(TAG, 'STORED', JSON.stringify(stored))
const row01 = stored[0]?.row01 ?? ''
const row03 = stored[0]?.row03 ?? ''
console.log(
  TAG,
  'CHECK stored-parts',
  row01.split('|')[1] === '○' && row01.split('|')[3] === '✓' && row03.split('|')[2] === '○' && row03.split('|')[3] === '✓'
    ? 'PASS'
    : 'FAIL',
)

/* 4) 교환만 따로 끄기 — 소변·대변 값은 그대로 */
await clickCell(2, dayIdx, 3, 0)
await page.waitForTimeout(600)
let after = await page.evaluate(
  ({ d, h }) => {
    const tr = document.querySelectorAll('.freeze-tbl table tbody tr')[h]
    const td = tr?.children[1 + d * 4 + 3]
    const b = td?.querySelector('button')
    return { on: b?.getAttribute('aria-checked') === 'true', txt: (b?.textContent || '').trim() }
  },
  { d: dayIdx, h: 2 },
)
let stoolStill = await cell(2, dayIdx, 2)
console.log(TAG, 'STEP4-교환만끄기', JSON.stringify({ change: after, stool: stoolStill.on }))
console.log(TAG, 'CHECK change-off-keeps-stool', !after.on && stoolStill.on[0] ? 'PASS' : 'FAIL')

/* 다시 교환 켜기(화면용) */
await clickCell(2, dayIdx, 3, 0)
await page.waitForTimeout(500)

/* 5) 소변을 끌 때 교환은 지우지 않는다 */
await clickCell(4, dayIdx, 1, 0)
await page.waitForTimeout(600)
await clickCell(4, dayIdx, 1, 0)
await page.waitForTimeout(600)
let u4 = await cell(4, dayIdx, 1)
let c4 = await cell(4, dayIdx, 3)
console.log(TAG, 'STEP5-소변끄기', JSON.stringify({ urine: u4.on, change: c4.on }))
console.log(TAG, 'CHECK urine-off-keeps-change', !u4.on[0] && c4.on[0] ? 'PASS' : 'FAIL')

/* 화면용 마무리 — 여러 시간대를 자연스럽게 채운다 */
await clickCell(4, dayIdx, 1, 0) // 소변 다시
await page.waitForTimeout(400)
await clickCell(4, dayIdx, 1, 1) // 소변 △ 로
await page.waitForTimeout(400)
await clickCell(7, dayIdx, 2, 1) // 대변 △
await page.waitForTimeout(700)

const saveBtn = page.locator('button', { hasText: /^저장$/ }).first()
if (await saveBtn.count()) await saveBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(1200)

/* 2-4 최종 상태 + 합계 줄 */
console.log(
  TAG,
  'FINAL-2-4',
  JSON.stringify(
    await page.evaluate(
      ({ d }) => {
        const tbl = document.querySelector('.freeze-tbl table')
        const rows = [...tbl.querySelectorAll('tbody tr')]
        const out = []
        for (let h = 0; h < 10; h++) {
          const tr = rows[h]
          const txt = [0, 1, 2, 3].map((k) => {
            const td = tr.children[1 + d * 4 + k]
            const inp = td.querySelector('input')
            if (inp) return inp.value
            const b = td.querySelector('button[aria-checked="true"]')
            return b ? (b.textContent || '').trim() : ''
          })
          out.push((tr.children[0].textContent || '').trim() + ' ' + txt.join('|'))
        }
        const sum = rows[24] ? [...rows[24].children].map((c) => (c.textContent || '').trim()).join(' / ') : ''
        return { hours: out, sum }
      },
      { d: dayIdx },
    ),
  ),
)

const shot24 = async (pathName) => {
  const box = await page.evaluate(({ d }) => {
    const tbl = document.querySelector('.freeze-tbl table')
    tbl.scrollIntoView({ block: 'start' })
    const rows = [...tbl.querySelectorAll('tbody tr')]
    const head = tbl.querySelector('thead')
    const r0 = head.getBoundingClientRect()
    const r1 = rows[Math.min(8, rows.length - 1)].getBoundingClientRect()
    const td = rows[0].children[1 + d * 4]
    return { x: r0.x, y: r0.y, w: Math.max(r1.right, r0.right) - r0.x, h: r1.bottom - r0.y, colX: td.getBoundingClientRect().x }
  }, { d: dayIdx })
  await page.waitForTimeout(600)
  const clip = {
    x: Math.max(0, box.x - 4),
    y: Math.max(0, box.y - 92),
    width: Math.min(W - Math.max(0, box.x - 4), box.w + 8),
    height: Math.min(1000 - Math.max(0, box.y - 92), box.h + 100),
  }
  await page.screenshot({ path: `${SHOT}/excretion-auto-${TAG}-${W}.png`, clip }).catch((e) => console.log(TAG, 'shot fail', String(e).slice(0, 120)))
  if (pathName) await page.screenshot({ path: pathName, clip }).catch((e) => console.log(TAG, 'out shot fail', String(e).slice(0, 120)))
}
await shot24(OUT || `${SHOT}/excretion-auto-${TAG}-${W}.png`)

if (!FULL) {
  console.log(TAG, 'PAGEERRORS', JSON.stringify(errors))
  await browser.close()
  process.exit(0)
}

/* ─────────────── 3-1 간호급여제공기록 ─────────────── */
await nav('3-1')
console.log(TAG, 'OVERFLOW-3-1', JSON.stringify(await dash()))

const nurseInfo = async () =>
  page.evaluate(({ d }) => {
    const tbl = document.querySelector('.nurse-matrix')
    if (!tbl) return null
    const ths = [...tbl.querySelectorAll('thead .n-day')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim())
    const trOf = (label) =>
      [...tbl.querySelectorAll('tbody tr')].find((r) =>
        (r.querySelector('.n-svc')?.textContent || '').replace(/\s+/g, '').startsWith(label),
      )
    const read = (label) => {
      const tr = trOf(label)
      if (!tr) return null
      const td = tr.querySelectorAll('.n-day')[d]
      const b = td?.querySelector('button')
      return {
        text: (td?.textContent || '').replace(/\s+/g, ' ').trim(),
        aria: b?.getAttribute('aria-label') ?? null,
        title: b?.getAttribute('title') ?? null,
        tag: b ? b.className.includes('cursor') : false,
        rowH: Math.round(tr.getBoundingClientRect().height),
        cellH: Math.round((td?.getBoundingClientRect().height ?? 0)),
      }
    }
    return { ths, urine: read('소변'), stool: read('대변'), doc: document.documentElement.scrollWidth - document.documentElement.clientWidth }
  }, { d: dayIdx })
console.log(TAG, 'NURSE-HEAD', JSON.stringify((await nurseInfo())?.ths))

/* 2-4에서 센 횟수(정답) */
const tally = await page.evaluate(({ d }) => {
  const s = JSON.parse(localStorage.getItem('areumdaun-care-v33') || '{}')
  const key = Object.keys(s.careExcretion || {}).find((k) => k.endsWith('|' + d))
  const row = s.careExcretion?.[key] ?? {}
  let u = 0
  let st = 0
  let c = 0
  Object.values(row).forEach((v) => {
    const p = String(v ?? '').split('|')
    if ((p[1] ?? '').trim()) u += 1
    if ((p[2] ?? '').trim()) st += 1
    if ((p[3] ?? '').trim()) c += 1
  })
  return { key, u, st, c }
}, { d: dateISO })
console.log(TAG, 'TALLY-2-4', JSON.stringify(tally))

let ni = await nurseInfo()
console.log(TAG, 'NURSE-CELLS', JSON.stringify({ urine: ni?.urine, stool: ni?.stool }))
console.log(
  TAG,
  'CHECK nurse-auto-count',
  ni?.urine?.text?.includes(`${tally.u}회`) && ni?.urine?.text?.includes('2-4 자동') && ni?.stool?.text?.includes(`${tally.st}회`) && ni?.stool?.text?.includes('2-4 자동')
    ? 'PASS'
    : 'FAIL',
)

/* 칸을 누르면 2-4로 이동 */
const went = await page.evaluate(({ d }) => {
  const tbl = document.querySelector('.nurse-matrix')
  const tr = [...tbl.querySelectorAll('tbody tr')].find((r) =>
    (r.querySelector('.n-svc')?.textContent || '').replace(/\s+/g, '').startsWith('소변'),
  )
  const b = tr?.querySelectorAll('.n-day')[d]?.querySelector('button')
  if (!b) return 'no-btn'
  b.click()
  return 'ok'
}, { d: dayIdx })
await page.waitForTimeout(1600)
const on24 = await page.evaluate(() => ({
  h1: (document.querySelector('h1')?.textContent || '').trim(),
  crumbs: (document.querySelector('h1')?.parentElement?.parentElement?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
  table: !!document.querySelector('.freeze-tbl table'),
}))
console.log(TAG, 'GOTO-2-4', went, JSON.stringify(on24))
console.log(TAG, 'CHECK click-goes-2-4', on24.h1 === '배설관찰기록' && on24.table ? 'PASS' : 'FAIL')

/* 3-1로 돌아와 인쇄물 확인 */
await nav('3-1')
await page.waitForTimeout(600)
const printClicked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].filter((b) => (b.textContent || '').trim().includes('주간 기록지'))
  const out = btns.find((b) => !b.closest('.bg-ink-100.p-1'))
  if (!out) return false
  out.click()
  return true
})
await page.waitForTimeout(1800)
console.log(
  TAG,
  'PRINT',
  JSON.stringify(
    await page.evaluate(({ d }) => {
      const pages = [...document.querySelectorAll('.print-page')]
      if (!pages.length) return 'no-print-page'
      const pick = (label) =>
        [...document.querySelectorAll('.print-page tr')].find((r) => (r.textContent || '').replace(/\s+/g, '').startsWith(label))
      const vals = (tr) => (tr ? [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()) : [])
      return { pages: pages.length, urine: vals(pick('소변')), stool: vals(pick('대변')), d }
    }, { d: dayIdx }),
  ),
)
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(400)
const closeBtn = page.locator('button', { hasText: /^닫기$/ }).first()
if (await closeBtn.count()) await closeBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(900)

/* 3-1 화면 캡처 — 소변·대변 줄이 보이게 */
const nbox = await page.evaluate(({ d }) => {
  const tbl = document.querySelector('.nurse-matrix')
  const tr = [...tbl.querySelectorAll('tbody tr')].find((r) =>
    (r.querySelector('.n-svc')?.textContent || '').replace(/\s+/g, '').startsWith('대변'),
  )
  const trU = [...tbl.querySelectorAll('tbody tr')].find((r) =>
    (r.querySelector('.n-svc')?.textContent || '').replace(/\s+/g, '').startsWith('소변'),
  )
  const head = tbl.querySelector('thead')
  const target = trU ?? tr
  target?.scrollIntoView({ block: 'center' })
  const r0 = head.getBoundingClientRect()
  const r1 = tr?.getBoundingClientRect()
  const r2 = trU?.getBoundingClientRect()
  return r1 && r2
    ? { x: Math.min(r1.x, r2.x), y: Math.min(r0.y, r1.y, r2.y), w: Math.max(r1.right, r2.right) - Math.min(r1.x, r2.x), h: Math.max(r1.bottom, r2.bottom) - Math.min(r0.y, r1.y, r2.y) }
    : null
}, { d: dayIdx })
await page.waitForTimeout(800)
if (nbox) {
  const clip = {
    x: Math.max(0, nbox.x - 6),
    y: Math.max(0, nbox.y - 96),
    width: Math.min(W - Math.max(0, nbox.x - 6), nbox.w + 12),
    height: Math.min(1000 - Math.max(0, nbox.y - 96), nbox.h + 104),
  }
  await page.screenshot({ path: `${SHOT}/nurse-auto-${TAG}-${W}.png`, clip }).catch((e) => console.log(TAG, 'nshot fail', String(e).slice(0, 120)))
  if (process.env.OUT2) await page.screenshot({ path: process.env.OUT2, clip }).catch((e) => console.log(TAG, 'out2 fail', String(e).slice(0, 120)))
} else {
  console.log(TAG, 'NSHOT', 'no-box')
}

console.log(TAG, 'OVERFLOW-FINAL', JSON.stringify(await dash()))
console.log(TAG, 'PAGEERRORS', JSON.stringify(errors))
await browser.close()
