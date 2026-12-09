/* 2026-12-09 최종 캡처 — 라이브 2-1 에서 「일반식 + 보충식」을 함께 고른 상태
 *  · 오늘(수 12.09) 칸에 두 버튼이 함께 초록인 화면을 표·머리줄과 함께 담는다.
 *  · 저장: downloads/careon-1209-meal-multi.png (본진), downloads/careon-lite-1209-meal-multi.png (간략판)
 *   BASE=... OUT=... TAG=...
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
const BASE = process.env.BASE
const OUT = process.env.OUT
const TAG = process.env.TAG
const W = 1440

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: W, height: 1100 }, deviceScaleFactor: 2 })
await page.goto(BASE + '?cache=' + Date.now(), { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2400)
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
  await page.waitForTimeout(1900)
}
await nav('2-1')

const editBtn = page.locator('button', { hasText: /^수정$|^작성$/ }).first()
if (await editBtn.count()) {
  await editBtn.click({ force: true }).catch(() => {})
  await page.waitForTimeout(700)
}

const TODAY_IDX = 2 /* 수 12.09 — 화면에서 오늘로 표시된 칸 */

const picked = async () =>
  page.evaluate((i) => {
    const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
      (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('식사 종류'),
    )
    const g = tr?.querySelectorAll('[data-multi]')[i]
    return [...(g?.querySelectorAll('button[aria-pressed="true"]') ?? [])].map((b) => (b.textContent || '').trim())
  }, TODAY_IDX)

const clickOpt = async (label) => {
  const r = await page.evaluate(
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
    { l: label, i: TODAY_IDX },
  )
  await page.waitForTimeout(450)
  return r
}

console.log(TAG, 'BEFORE', JSON.stringify(await picked()))
let now = await picked()
if (!now.includes('일반식')) {
  await clickOpt('일반식')
  await page.waitForTimeout(350)
  now = await picked()
}
if (!now.includes('보충식')) {
  await clickOpt('보충식')
  await page.waitForTimeout(500)
  now = await picked()
}
console.log(TAG, 'AFTER', JSON.stringify(await picked()))

const saveBtn = page.locator('button', { hasText: /^저장$/ }).first()
if (await saveBtn.count()) await saveBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(1200)

/* 머리줄 + 식사 종류 + 섭취량 줄이 한 화면에 — 표 위쪽이 잘리지 않게 스크롤을 맞춘다 */
const box = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.care-matrix tr')].find((r) =>
    (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('식사 종류'),
  )
  if (!tr) return null
  tr.scrollIntoView({ block: 'center' })
  const b = tr.getBoundingClientRect()
  return { y: b.y, h: b.height }
})
await page.waitForTimeout(600)
const y = Math.max(0, Math.round(box.y) - 190)
await page.screenshot({ path: OUT, clip: { x: 0, y, width: W, height: 330 } })
console.log(TAG, 'SAVED', OUT, JSON.stringify({ y, h: Math.round(box.h) }))
console.log(TAG, 'STATE', JSON.stringify(await picked()))
await browser.close()
