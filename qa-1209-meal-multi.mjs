/* 2026-12-09 식사 종류 복수 선택 검증 — 2-1 주간 기록지
 *  · 일반식 + 보충식 동시 선택(둘 다 초록/aria-pressed) → 하나만 다시 눌러 개별 해제 → 모두 해제
 *  · 저장 값(문자열)이 「1 일반식, 4 보충식」처럼 options 순서로 이어지는지
 *  · 주간 인쇄물: 앞 번호를 떼고 「일반식, 보충식」으로 나오는지
 *  · 2-1 [식사 도움] 탭: 「일반식 · 보충식」으로 깔끔히 나오는지
 *  · 데스크톱(1440)·모바일(390) 가로 넘침 0
 *   BASE=... SHOT=... VW=... TAG=...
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
const W = Number(process.env.VW ?? 1440)
const TAG = process.env.TAG ?? 'main'

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({
  viewport: { width: W, height: W < 600 ? 844 : 1000 },
  deviceScaleFactor: 2,
  isMobile: W < 600,
  hasTouch: W < 600,
})
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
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
  /* 좁은 화면은 좌측 메뉴가 서랍 — 먼저 연다 */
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
  await page.waitForTimeout(1700)
}
await nav('2-1')

const editBtn = page.locator('button', { hasText: /^수정$|^작성$/ }).first()
if (await editBtn.count()) {
  await editBtn.click({ force: true }).catch(() => {})
  await page.waitForTimeout(700)
}

const DAY = '2026-12-07' /* 주간 첫 칸(월) — 머리줄에서 확인해 아래에서 다시 계산한다 */

const heads = await page.evaluate(() =>
  [...document.querySelectorAll('.care-matrix thead th')].map((th) => (th.textContent || '').trim()),
)
console.log(TAG, 'HEADS', JSON.stringify(heads.slice(0, 10)))

const info = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
    (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('식사 종류'),
  )
  if (!tr) return null
  const g = tr.querySelector('[data-multi]')
  const tbl = document.querySelector('.care-matrix')
  return {
    label: (tr.querySelector('.c-svc')?.textContent || '').trim(),
    role: g?.getAttribute('role'),
    multi: g?.getAttribute('data-multi'),
    cols: g?.getAttribute('data-cols'),
    groups: tr.querySelectorAll('[data-multi]').length,
    opts: [...(g?.querySelectorAll('button') ?? [])].map((b) => ({
      v: b.getAttribute('data-pickv'),
      t: (b.textContent || '').trim(),
      pressed: b.getAttribute('aria-pressed'),
      w: Math.round(b.getBoundingClientRect().width),
      h: Math.round(b.getBoundingClientRect().height),
    })),
    rowH: Math.round(tr.getBoundingClientRect().height),
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    tableFits: tbl ? tbl.scrollWidth <= tbl.clientWidth + 1 : null,
  }
})
console.log(TAG, 'ROW', JSON.stringify(info))

const clickOpt = async (label, dayIdx = 0) =>
  page.evaluate(
    ({ l, i }) => {
      const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
        (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('식사 종류'),
      )
      const g = tr?.querySelectorAll('[data-multi]')[i]
      const b = [...(g?.querySelectorAll('button') ?? [])].find((x) => (x.textContent || '').trim() === l)
      if (!b) return 'no-btn'
      b.click()
      return 'ok'
    },
    { l: label, i: dayIdx },
  )

/* 화면 상태 + 그 날짜의 저장본에 있는 모든 식사종류 값(수급자별) */
const snap = async (dayIdx = 0) =>
  page.evaluate((i) => {
    const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
      (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('식사 종류'),
    )
    const g = tr?.querySelectorAll('[data-multi]')[i]
    const btns = [...(g?.querySelectorAll('button') ?? [])]
    const picked = btns.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => (b.textContent || '').trim())
    const color = (b) => getComputedStyle(b).backgroundColor
    const heads = [...document.querySelectorAll('.care-matrix thead th')].map((th) => (th.textContent || '').trim())
    const m = heads[i + 2]?.match(/(\d+)\.(\d+)/)
    const d = m ? `2026-${String(Number(m[1])).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}` : ''
    let values = null
    try {
      const s = JSON.parse(localStorage.getItem('areumdaun-care-v33') || '{}')
      values = [...new Set(Object.entries(s.care || {})
        .filter(([k]) => k.endsWith('|' + d))
        .map(([, v]) => v?.texts?.mealKind ?? ''))]
      values = values.filter(Boolean)
    } catch (e) {
      values = String(e).slice(0, 60)
    }
    return {
      d,
      picked,
      pressed: btns.map((b) => `${(b.textContent || '').trim()}:${b.getAttribute('aria-pressed')}`),
      bg: { on: color(btns[0]), off: color(btns[1]) },
      values,
    }
  }, dayIdx)

/* 1) 화면을 「일반식 + 보충식」으로 맞춘다 */
let st = await snap(0)
console.log(TAG, 'INIT', JSON.stringify(st))
if (!st.picked.includes('일반식')) {
  await clickOpt('일반식')
  await page.waitForTimeout(350)
}
if (!st.picked.includes('보충식')) {
  await clickOpt('보충식')
  await page.waitForTimeout(450)
}
st = await snap(0)
console.log(TAG, 'MULTI', JSON.stringify(st))
const multiOk = st.picked.join('|') === '일반식|보충식'
console.log(TAG, 'CHECK multi-picked', multiOk ? 'PASS' : 'FAIL')

/* 2) 저장본에 쉼표로 이어진 한 값인지 — 반영을 기다린 뒤 확인 */
await page.waitForTimeout(900)
st = await snap(0)
const rawOk = Array.isArray(st.values) && st.values.includes('1 일반식, 4 보충식')
console.log(TAG, 'CHECK stored-string', rawOk ? 'PASS' : 'FAIL', JSON.stringify(st.values))

/* 3) 하나만 다시 눌러 개별 해제 */
await clickOpt('보충식')
await page.waitForTimeout(600)
st = await snap(0)
console.log(TAG, 'UNSELECT-ONE', JSON.stringify(st.picked), st.picked.join('|') === '일반식' ? 'PASS' : 'FAIL')
await page.waitForTimeout(700)
st = await snap(0)
console.log(TAG, 'CHECK stored-single', JSON.stringify(st.values), Array.isArray(st.values) && st.values.includes('1 일반식') ? 'PASS' : 'FAIL')

/* 4) 둘 다 해제 → 빈 값 */
await clickOpt('일반식')
await page.waitForTimeout(700)
st = await snap(0)
console.log(TAG, 'UNSELECT-ALL', JSON.stringify(st.picked), st.picked.length === 0 ? 'PASS' : 'FAIL')

/* 5) 다시 일반식 + 보충식(캡처·인쇄·요약 확인용 최종 상태) */
await clickOpt('일반식')
await page.waitForTimeout(250)
await clickOpt('보충식')
await page.waitForTimeout(700)
st = await snap(0)
console.log(TAG, 'FINAL-STATE', JSON.stringify(st))

/* 저장 */
const saveBtn = page.locator('button', { hasText: /^저장$/ }).first()
if (await saveBtn.count()) await saveBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(1100)

/* 6) 주간 인쇄물 — 번호 없이 「일반식, 보충식」 */
const clicked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].filter((b) => (b.textContent || '').trim() === '주간 기록지')
  const out = btns.find((b) => !b.closest('.bg-ink-100.p-1'))
  if (!out) return false
  out.click()
  return true
})
await page.waitForTimeout(1600)
console.log(
  TAG,
  'PRINT',
  JSON.stringify(
    await page.evaluate(() => {
      const pages = [...document.querySelectorAll('.print-page')]
      if (!pages.length) return 'no-print-page'
      const cells = [...document.querySelectorAll('.print-page tr')]
        .find((r) => (r.textContent || '').trim().startsWith('식사 종류'))
      const vals = cells ? [...cells.querySelectorAll('td')].map((td) => (td.textContent || '').trim()) : []
      return { pages: pages.length, vals }
    }),
  ),
)
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(400)
const closeBtn = page.locator('button', { hasText: /^닫기$/ }).first()
if (await closeBtn.count()) await closeBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(700)

/* 7) 2-1 [식사 도움] 요약 탭 — 「일반식 · 보충식」 */
await page.locator('button', { hasText: /^식사 도움/ }).first().click().catch(() => {})
await page.waitForTimeout(1300)
console.log(
  TAG,
  'MEALTAB',
  JSON.stringify(
    await page.evaluate(() => {
      const cells = [...document.querySelectorAll('.grid-table tbody td')].filter((td) =>
        /일반식/.test(td.textContent || ''),
      )
      const hit = cells.find((td) => /·/.test(td.textContent || ''))
      const pick = hit ?? cells[0]
      return {
        multiCells: cells.filter((td) => /·/.test(td.textContent || '')).length,
        text: pick ? (pick.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) : null,
        title: pick?.querySelector('.num')?.getAttribute('title') ?? null,
        doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    }),
  ),
)
await page.waitForTimeout(400)
const tabBox = await page.evaluate(() => {
  const t = document.querySelector('.grid-table')
  t?.scrollIntoView({ block: 'center' })
  const b = t?.getBoundingClientRect()
  return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null
})
if (tabBox) {
  await page.screenshot({
    path: `${SHOT}/mealtab-${TAG}.png`,
    clip: { x: 0, y: Math.max(0, tabBox.y - 120), width: W, height: Math.min(380, 1000) },
  }).catch((e) => console.log(TAG, 'shot fail', String(e).slice(0, 80)))
}

/* 8) 주간 기록지로 돌아와 식사 종류 줄 캡처 */
await page.locator('button', { hasText: /^주간 기록지/ }).first().click().catch(() => {})
await page.waitForTimeout(1200)
const cellBox = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
    (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('식사 종류'),
  )
  tr?.scrollIntoView({ block: 'center' })
  const b = tr?.getBoundingClientRect()
  return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null
})
await page.waitForTimeout(600)
if (cellBox) {
  await page.screenshot({
    path: `${SHOT}/meal-row-${TAG}.png`,
    clip: { x: 0, y: Math.max(0, cellBox.y - 160), width: W, height: Math.min(360, 1000) },
  }).catch((e) => console.log(TAG, 'shot fail', String(e).slice(0, 80)))
}
console.log(
  TAG,
  'OVERFLOW-FINAL',
  JSON.stringify(
    await page.evaluate(() => {
      const t = document.querySelector('.care-matrix')
      return {
        doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        table: t ? t.scrollWidth - t.clientWidth : null,
      }
    }),
  ),
)
console.log(TAG, 'PAGEERRORS', JSON.stringify(errors))
await browser.close()
