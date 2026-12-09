import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8094/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = process.env.SHOT ?? '/workspace/work/areumdaun-care/shots-1209'
const OUT = process.env.OUT ?? 'verify'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

const enter = async (page) => {
  const picker = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await picker.count()) {
    await picker.first().click().catch(() => {})
    await page.waitForTimeout(500)
    await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
    await page.waitForTimeout(1600)
  }
  const ok = page.locator('button', { hasText: /^\s*확인\s*$/ })
  if (await ok.count()) {
    await ok.first().click().catch(() => {})
    await page.waitForTimeout(500)
  }
  const g = page.locator('aside:visible nav button[title^="2."]').first()
  if (await g.count()) await g.click({ force: true }).catch(() => {})
  await page.waitForTimeout(900)
  const sub = page.locator('aside:visible nav button[title^="2-1"]').first()
  if (await sub.count()) await sub.click({ force: true }).catch(() => {})
  await page.waitForTimeout(1500)
}

const rows = (page, label) =>
  page.evaluate((lb) => {
    const tr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith(lb))
    if (!tr) return null
    return [...tr.querySelectorAll('td.c-day')].map((td) => {
      const i = td.querySelector('input')
      if (!i) return { v: (td.textContent || '').trim() }
      return { v: i.value, def: i.className.includes('text-ink-400') && !i.className.includes('text-ink-800') }
    })
  }, label)

const clickStep = async (page, label, idx, dir) => {
  const b = page.locator(`button[aria-label="${label} ${dir === '+' ? '늘리기' : '줄이기'}"]`).nth(idx)
  await b.scrollIntoViewIfNeeded()
  await b.click()
  await page.waitForTimeout(320)
}

const log = (t, x) => console.log(t, JSON.stringify(x))

/* ── 1440 ── */
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1150 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.addInitScript(() => {
  window.print = () => {}
})
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2000)
await enter(page)

log('건강관리 7칸', await rows(page, '건강관리'))
log('간호관리 7칸', await rows(page, '간호관리'))

/* 인쇄물 — 조회 모드에서 먼저 확인: 손대지 않은 목~일은 빈칸이어야 한다 */
const printBtn = page.locator('button:not(.tab)', { hasText: /주간 기록지/ }).first()
if (await printBtn.count()) {
  await printBtn.click({ force: true }).catch(() => {})
  await page.waitForTimeout(1200)
}
const pr = await page.evaluate(() => {
  const layer = document.querySelector('.print-layer')
  if (!layer) return { layer: false }
  const out = { layer: true, tables: layer.querySelectorAll('table').length, rows: {} }
  ;['건강관리', '간호관리'].forEach((lb) => {
    const tr = [...layer.querySelectorAll('tr')].find((r) => (r.children[0]?.textContent || '').trim().startsWith(lb))
    out.rows[lb] = tr ? [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()) : null
  })
  return out
})
log('인쇄물(손대기 전)', pr)


/* 목요일 = 3번째 칸 (월·화·수 다음) — 기본값 10에서 시작 */
await clickStep(page, '건강관리', 3, '-')
log('건강 목 − 1회', (await rows(page, '건강관리'))[3])
await clickStep(page, '건강관리', 3, '+')
await clickStep(page, '건강관리', 3, '+')
log('건강 목 + 2회', (await rows(page, '건강관리'))[3])
for (let i = 0; i < 11; i++) await clickStep(page, '건강관리', 3, '-')
log('건강 목 − 11회(0)', (await rows(page, '건강관리'))[3])
await clickStep(page, '건강관리', 3, '-')
await clickStep(page, '건강관리', 3, '-')
log('건강 목 − 2회 더(0 유지)', (await rows(page, '건강관리'))[3])

await clickStep(page, '간호관리', 3, '+')
log('간호 목 + 1회', (await rows(page, '간호관리'))[3])
await clickStep(page, '간호관리', 3, '-')
await clickStep(page, '간호관리', 3, '-')
log('간호 목 − 2회', (await rows(page, '간호관리'))[3])

const ov = await page.evaluate(() => ({
  docW: document.documentElement.scrollWidth,
  winW: window.innerWidth,
  bad: [...document.querySelectorAll('body *')]
    .filter((e) => {
      const r = e.getBoundingClientRect()
      return r.right > window.innerWidth + 1 && getComputedStyle(e).position !== 'fixed'
    })
    .slice(0, 5)
    .map((e) => `${e.tagName}.${String(e.className).slice(0, 40)}`),
}))
log('넘침(1440)', ov)

const box = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('건강관리'))
  if (!tr) return null
  tr.scrollIntoView({ block: 'center' })
  const b = tr.getBoundingClientRect()
  const x = Math.max(0, Math.round(b.x) - 60)
  const w = Math.min(1440, window.innerWidth) - x
  return { x, y: Math.max(0, Math.round(b.y) - 110), w, h: 240 }
})
await page.waitForTimeout(500)
log('row box', box)
if (box) await page.screenshot({ path: `${SHOT}/${OUT}-1440-row.png`, clip: { x: box.x, y: box.y, width: box.w, height: box.h } })
await ctx.close()

/* ── 390 ── */
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
const mp = await m.newPage()
await mp.addInitScript(() => {
  window.print = () => {}
})
await mp.goto(BASE, { waitUntil: 'domcontentloaded' })
await mp.waitForTimeout(2200)
await mp.getByText('직원 목록에서 선택 (시제품용)').first().click().catch(() => {})
await mp.waitForTimeout(500)
await mp.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
await mp.waitForTimeout(1800)
const mok = mp.locator('button', { hasText: /^\s*확인\s*$/ })
if (await mok.count()) {
  await mok.first().click().catch(() => {})
  await mp.waitForTimeout(600)
}
const burgerBtn = mp.locator('button[title="메뉴 열기"]:visible, button[aria-label="메뉴 열기"]:visible').first()
if (await burgerBtn.count()) await burgerBtn.click().catch(() => {})
await mp.waitForTimeout(700)
const mg = mp.locator('nav button[title^="2."]:visible').first()
if (await mg.count()) await mg.click().catch(() => {})
await mp.waitForTimeout(900)
const msub = mp.locator('nav button[title^="2-1"]:visible').first()
if (await msub.count()) await msub.click().catch(() => {})
await mp.waitForTimeout(1600)
log('모바일 건강관리', await rows(mp, '건강관리'))
const mov = await mp.evaluate(() => ({
  docW: document.documentElement.scrollWidth,
  winW: window.innerWidth,
  bad: [...document.querySelectorAll('body *')]
    .filter((e) => {
      const r = e.getBoundingClientRect()
      return r.width > 0 && r.left < window.innerWidth && r.right > window.innerWidth + 2 && getComputedStyle(e).position !== 'fixed'
    })
    .slice(0, 8)
    .map((e) => `${e.tagName}.${String(e.className).slice(0, 40)}`),
}))
log('넘침(390)', mov)
const mbox = await mp.evaluate(() => {
  const tr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('건강관리'))
  if (!tr) return null
  tr.scrollIntoView({ block: 'center' })
  const b = tr.getBoundingClientRect()
  return { x: 0, y: Math.max(0, Math.round(b.y) - 120), w: 390, h: 250 }
})
await mp.waitForTimeout(400)
if (mbox) await mp.screenshot({ path: `${SHOT}/${OUT}-390-row.png`, clip: { x: mbox.x, y: mbox.y, width: mbox.w, height: mbox.h } })
await m.close()
await browser.close()
console.log('done')
