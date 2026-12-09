/* 2026-12-09 3-1 외상 처치 방법 복수 선택 검증 — 간호급여제공기록 주간 일지
 *  · 「소독」+「연고 도포」 동시 선택(둘 다 초록·aria-pressed=true) → 하나만 다시 눌러 개별 해제 → 다시 선택
 *  · 저장 값이 「소독, 연고 도포」 한 문자열인지(localStorage nurseWeek)
 *  · 주간 인쇄물에 두 가지가 그대로 나오는지
 *  · 데스크톱(1440)·모바일(390) 가로 넘침 0
 *  · 라벨 옆 「(복수 선택)」 안내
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

/* 시제품용 직원 선택 */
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
await nav('3-1')

/* 수정 모드 */
const editBtn = page.locator('button', { hasText: /^수정$|^작성$/ }).first()
if (await editBtn.count()) {
  await editBtn.click({ force: true }).catch(() => {})
  await page.waitForTimeout(800)
}

const ROW = '.nurse-matrix'
const rowFind = () =>
  [...document.querySelectorAll(ROW + ' tr')].find((r) =>
    (r.querySelector('.n-svc')?.textContent || '').trim().startsWith('외상 처치 방법'),
  )

/* 1) 줄 구조 — 라벨 안내·복수 그룹 속성·버튼 크기 */
console.log(
  TAG,
  'ROW',
  JSON.stringify(
    await page.evaluate(() => {
      const tr = [...document.querySelectorAll('.nurse-matrix tr')].find((r) =>
        (r.querySelector('.n-svc')?.textContent || '').trim().startsWith('외상 처치 방법'),
      )
      if (!tr) return null
      const g = tr.querySelector('[data-multi]')
      const tbl = document.querySelector('.nurse-matrix')
      return {
        label: (tr.querySelector('.n-svc')?.textContent || '').replace(/\s+/g, ' ').trim(),
        labelLines: Math.round(
          (tr.querySelector('.n-svc')?.getBoundingClientRect().height ?? 0),
        ),
        role: g?.getAttribute('role'),
        multi: g?.getAttribute('data-multi'),
        multiGroups: tr.querySelectorAll('[data-multi]').length,
        dayGroups: tr.querySelectorAll('[data-pickgrp]').length,
        opts: [...(g?.querySelectorAll('button') ?? [])].map((b) => ({
          v: b.getAttribute('data-pickv'),
          t: (b.textContent || '').trim(),
          tip: b.getAttribute('title'),
          pressed: b.getAttribute('aria-pressed'),
          w: Math.round(b.getBoundingClientRect().width),
          h: Math.round(b.getBoundingClientRect().height),
        })),
        rowH: Math.round(tr.getBoundingClientRect().height),
        doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        table: tbl ? tbl.scrollWidth - tbl.clientWidth : null,
      }
    }),
  ),
)

/* 2) 상태 스냅 — 고른 버튼·색·저장 값 */
const snap = async (dayIdx = 0) =>
  page.evaluate((i) => {
    const tr = [...document.querySelectorAll('.nurse-matrix tr')].find((r) =>
      (r.querySelector('.n-svc')?.textContent || '').trim().startsWith('외상 처치 방법'),
    )
    const g = tr?.querySelectorAll('[data-pickgrp]')[i]
    const btns = [...(g?.querySelectorAll('button') ?? [])]
    const picked = btns.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => (b.textContent || '').trim())
    const on = btns.find((b) => b.getAttribute('aria-pressed') === 'true')
    const off = btns.find((b) => b.getAttribute('aria-pressed') !== 'true')
    const ths = [...document.querySelectorAll('.nurse-matrix thead .n-day')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim())
    const m = ths[i]?.match(/(\d+)\.(\d+)/)
    const d = m ? `2026-${String(Number(m[1])).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}` : ''
    let values = null
    try {
      const s = JSON.parse(localStorage.getItem('areumdaun-care-v33') || '{}')
      values = [...new Set(
        Object.values(s.nurseWeek || {})
          .flatMap((w) => Object.values(w?.cells || {}).map((c) => c?.woundCare ?? ''))
          .filter(Boolean),
      )]
      const thisWeek = Object.entries(s.nurseWeek || {}).find(([k]) => k.endsWith('|2026-12-07'))?.[1]
      values.push({ today: thisWeek?.cells?.[d]?.woundCare ?? '' })
    } catch (e) {
      values = String(e).slice(0, 60)
    }
    return {
      d,
      picked,
      pressed: btns.map((b) => `${(b.textContent || '').trim()}:${b.getAttribute('aria-pressed')}`),
      bgOn: on ? getComputedStyle(on).backgroundColor : null,
      bgOff: off ? getComputedStyle(off).backgroundColor : null,
      values,
    }
  }, dayIdx)

const clickOpt = async (value, dayIdx = 0) =>
  page.evaluate(
    ({ v, i }) => {
      const tr = [...document.querySelectorAll('.nurse-matrix tr')].find((r) =>
        (r.querySelector('.n-svc')?.textContent || '').trim().startsWith('외상 처치 방법'),
      )
      const g = tr?.querySelectorAll('[data-pickgrp]')[i]
      const b = [...(g?.querySelectorAll('button') ?? [])].find((x) => x.getAttribute('data-pickv') === v)
      if (!b) return 'no-btn'
      b.click()
      return 'ok'
    },
    { v: value, i: dayIdx },
  )

let st = await snap(0)
console.log(TAG, 'INIT', JSON.stringify(st))

/* 3) 소독 + 연고 도포 동시 선택 */
if (!st.picked.includes('소독')) {
  await clickOpt('소독')
  await page.waitForTimeout(350)
}
await clickOpt('연고 도포')
await page.waitForTimeout(500)
st = await snap(0)
console.log(TAG, 'MULTI', JSON.stringify(st))
console.log(TAG, 'CHECK multi-picked', st.picked.join('|') === '소독|연고' ? 'PASS' : 'FAIL')

/* 4) 저장 값 — 한 문자열 */
await page.waitForTimeout(900)
st = await snap(0)
const stored = JSON.stringify(st.values)
console.log(TAG, 'CHECK stored-string', /소독, 연고 도포/.test(stored) ? 'PASS' : 'FAIL', stored)

/* 5) 개별 해제 — 연고만 끄기 */
await clickOpt('연고 도포')
await page.waitForTimeout(600)
st = await snap(0)
console.log(TAG, 'UNSELECT-ONE', JSON.stringify(st.picked), st.picked.join('|') === '소독' ? 'PASS' : 'FAIL')

/* 6) 다시 연고 도포 — 캡처·인쇄용 최종 상태(소독 + 연고 도포) */
await clickOpt('연고 도포')
await page.waitForTimeout(700)
st = await snap(0)
console.log(TAG, 'FINAL', JSON.stringify(st))

const saveBtn = page.locator('button', { hasText: /^저장$/ }).first()
if (await saveBtn.count()) await saveBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(1200)

/* 7) 화면 캡처 — 외상 처치 방법 줄(두 버튼 초록) */
const box = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.nurse-matrix tr')].find((r) =>
    (r.querySelector('.n-svc')?.textContent || '').trim().startsWith('외상 처치 방법'),
  )
  tr?.scrollIntoView({ block: 'center' })
  const b = tr?.getBoundingClientRect()
  return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null
})
await page.waitForTimeout(700)
if (box) {
  const clip = {
    x: Math.max(0, box.x - 6),
    y: Math.max(0, box.y - 78),
    width: Math.min(W - Math.max(0, box.x - 6), box.w + 12),
    height: box.h + 88,
  }
  await page.screenshot({ path: `${SHOT}/wound-row-${TAG}-${W}.png`, clip }).catch((e) => console.log(TAG, 'shot fail', String(e).slice(0, 80)))
  if (OUT) await page.screenshot({ path: OUT, clip }).catch((e) => console.log(TAG, 'out shot fail', String(e).slice(0, 80)))
}

/* 8) 주간 인쇄물 — 「소독, 연고 도포」 */
const clickedPrint = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].filter((b) => (b.textContent || '').trim().includes('주간 기록지'))
  const out = btns.find((b) => !b.closest('.bg-ink-100.p-1'))
  if (!out) return false
  out.click()
  return true
})
await page.waitForTimeout(1700)
console.log(
  TAG,
  'PRINT',
  JSON.stringify(
    await page.evaluate(() => {
      const pages = [...document.querySelectorAll('.print-page')]
      if (!pages.length) return 'no-print-page'
      const tr = [...document.querySelectorAll('.print-page tr')].find((r) =>
        (r.textContent || '').trim().startsWith('외상 처치 방법'),
      )
      const vals = tr ? [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()) : []
      return { pages: pages.length, vals, ok: vals.some((v) => /소독/.test(v) && /연고/.test(v)) }
    }),
  ),
)
/* 인쇄 미리보기에서 그 줄 캡처 */
const pbox = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.print-page tr')].find((r) =>
    (r.textContent || '').trim().startsWith('외상 처치 방법'),
  )
  tr?.scrollIntoView({ block: 'center' })
  const b = tr?.getBoundingClientRect()
  return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null
})
if (pbox && clickedPrint) {
  await page.waitForTimeout(400)
  await page
    .screenshot({
      path: `${SHOT}/wound-print-${TAG}-${W}.png`,
      clip: { x: Math.max(0, pbox.x - 4), y: Math.max(0, pbox.y - 40), width: Math.min(W - pbox.x + 4, pbox.w + 8), height: pbox.h + 60 },
    })
    .catch((e) => console.log(TAG, 'print shot fail', String(e).slice(0, 80)))
}
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(500)
const closeBtn = page.locator('button', { hasText: /^닫기$/ }).first()
if (await closeBtn.count()) await closeBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(800)

console.log(
  TAG,
  'OVERFLOW-FINAL',
  JSON.stringify(
    await page.evaluate(() => {
      const t = document.querySelector('.nurse-matrix')
      return {
        doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        table: t ? t.scrollWidth - t.clientWidth : null,
      }
    }),
  ),
)
console.log(TAG, 'PAGEERRORS', JSON.stringify(errors))
await browser.close()
