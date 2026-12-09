/* 2026-12-09 섭취량 '기타' 검증 — 2-1 네 칸·선택/해제·특이사항 입력·인쇄 표시·가로 넘침
 *   BASE=... SHOT=...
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

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: W, height: 1000 }, deviceScaleFactor: 2 })
await page.goto(BASE + '?cache=' + Date.now(), { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2200)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click().catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1600)
}
const nav = async (no) => {
  const item = 'aside:visible nav button[title^="' + no + ' "]'
  if (!(await page.locator(item).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ force: true }).catch(() => {})
    await page.waitForTimeout(400)
  }
  await page.locator(item).first().click({ force: true }).catch(() => {})
  await page.waitForTimeout(1600)
}
await nav('2-1')

const rowSel = () =>
  [...document.querySelectorAll('.care-matrix tr')].find((r) => (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('섭취량'))

const info = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
    (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('섭취량'),
  )
  if (!tr) return null
  const g = tr.querySelector('[role="radiogroup"]')
  return {
    cols: g?.getAttribute('data-cols'),
    opts: [...(g?.querySelectorAll('button') ?? [])].map((b) => ({
      v: b.getAttribute('data-pickv'),
      t: (b.textContent || '').trim(),
      w: Math.round(b.getBoundingClientRect().width),
      h: Math.round(b.getBoundingClientRect().height),
      title: b.getAttribute('title'),
    })),
    rowH: Math.round(tr.getBoundingClientRect().height),
    tableScroll: (() => {
      const t = document.querySelector('.care-matrix')
      return { sw: t.scrollWidth, cw: t.clientWidth }
    })(),
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
})
console.log('INTAKE', JSON.stringify(info))

/* 수정 모드로 */
const editBtn = page.locator('button', { hasText: /^수정$/ }).first()
if (await editBtn.count()) await editBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(700)

const clickOpt = async (label, dayIdx = 0) => {
  const ok = await page.evaluate(
    ({ l, i }) => {
      const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
        (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('섭취량'),
      )
      if (!tr) return 'no-row'
      const groups = [...tr.querySelectorAll('[role="radiogroup"]')]
      const g = groups[i]
      if (!g) return 'no-group'
      const b = [...g.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === l)
      if (!b) return 'no-btn'
      b.click()
      return 'ok'
    },
    { l: label, i: dayIdx },
  )
  await page.waitForTimeout(400)
  return ok
}

const stateOf = async (dayIdx = 0) =>
  page.evaluate((i) => {
    const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
      (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('섭취량'),
    )
    const g = tr?.querySelectorAll('[role="radiogroup"]')[i]
    const picked = [...(g?.querySelectorAll('[role="radio"][aria-checked="true"]') ?? [])].map((b) =>
      (b.textContent || '').trim(),
    )
    return picked
  }, dayIdx)

console.log('CLICK 기타', await clickOpt('기타', 0))
console.log('STATE after 기타', JSON.stringify(await stateOf(0)))
const flash = await page.evaluate(() => {
  const hits = [...document.querySelectorAll('div,span,p')].filter((e) =>
    (e.textContent || '').includes('「기타」 — 거부·금식'),
  )
  const el = hits.sort((a, b) => (a.textContent || '').length - (b.textContent || '').length)[0]
  return el ? (el.textContent || '').trim().slice(0, 90) : null
})
console.log('FLASH', JSON.stringify(flash))

/* 섭취량 줄 캡처 */
const box = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
    (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('섭취량'),
  )
  tr.scrollIntoView({ block: 'center' })
  const b = tr.getBoundingClientRect()
  return { x: b.x, y: b.y, w: b.width, h: b.height }
})
await page.waitForTimeout(300)
await page.screenshot({
  path: `${SHOT}/intake-row-${W}.png`,
  clip: { x: 0, y: Math.max(0, box.y - 70), width: W, height: Math.min(210, 1000) },
}).catch((e) => console.log('shot fail', String(e).slice(0, 100)))

/* 특이사항에 사유 적기 — 신체활동 지원 영역 첫 textarea */
const noteBox = page.locator('textarea[placeholder="특이사항"]').first()
await noteBox.fill('금식(검사 전) — 물만 제공').catch(async () => {
  await page.locator('.care-matrix tr').filter({ hasText: '특이사항' }).last().locator('textarea').first().fill('금식(검사 전) — 물만 제공')
})
await page.waitForTimeout(500)
console.log('NOTE', JSON.stringify(await noteBox.inputValue()))

/* 인쇄 미리보기에서 섭취량 값 확인 */
const saveBtn = page.locator('button', { hasText: /^저장$/ }).first()
if (await saveBtn.count()) await saveBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(900)

/* 출력 — 머리줄의 「주간 기록지」(탭이 아닌 출력 단추) */
const clicked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].filter((b) => (b.textContent || '').trim() === '주간 기록지')
  const out = btns.find((b) => !b.closest('.bg-ink-100.p-1'))
  if (!out) return false
  out.click()
  return true
})
console.log('PRINT-BTN', clicked)
await page.waitForTimeout(1400)
console.log('PRINT-PAGES', await page.evaluate(() => document.querySelectorAll('.print-page').length))

const printed = await page.evaluate(() => {
  const pages = [...document.querySelectorAll('.print-page')]
  if (!pages.length) return 'no-print-page'
  const txt = pages.map((p) => p.textContent || '').join(' ')
  const i = txt.indexOf('섭취량')
  const j = txt.indexOf('특이사항')
  return {
    intakeRow: i < 0 ? 'no-intake' : txt.slice(i, i + 120).replace(/\s+/g, ' '),
    noteRow: j < 0 ? 'no-note' : txt.slice(j, j + 160).replace(/\s+/g, ' '),
    noteSaved: txt.includes('금식(검사 전)'),
  }
})
console.log('PRINT', JSON.stringify(printed))

console.log('STATE2 (기타 다시)', await clickOpt('기타', 0))
console.log('STATE after unselect', JSON.stringify(await stateOf(0)))
console.log('CLICK 1/2미만', await clickOpt('1/2미만', 0))
console.log('STATE after 1/2미만', JSON.stringify(await stateOf(0)))
await browser.close()
