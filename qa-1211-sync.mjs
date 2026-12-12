/* 2026-12-11 케어온 본진·간략판 동기화 검증
 *  · 로그인 → 주요 개편 화면 이동 → h1·행 수·가로 넘침·콘솔 오류
 *  · BASE=... VW=... SHOT=... TAG=...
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
const BASE = process.env.BASE ?? 'http://127.0.0.1:8091/careon/'
const W = Number(process.env.VW ?? 1440)
const SHOT = process.env.SHOT ?? '/workspace/work/shots-1211'
const TAG = process.env.TAG ?? 'main'
const MENUS = (process.env.MENUS ?? '2-1,2-2,2-4,2-6,2-8,3-1,3-2,3-3,3-4,5-1,5-2,7-1,7-2,7-3,7-4,7-5').split(',')

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({
  viewport: { width: W, height: W < 600 ? 844 : 1000 },
  deviceScaleFactor: 2,
  isMobile: W < 600,
  hasTouch: W < 600,
})
const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e).slice(0, 200)))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 200))
})
await page.addInitScript(() => {
  window.print = () => {}
})
await page.goto(BASE + '?cache=' + Date.now(), { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)

/* 로그인 — 시제품 직원 선택 또는 아이디/비밀번호 */
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click().catch(() => {})
  await page.waitForTimeout(600)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1800)
} else {
  const idf = page.locator('input').first()
  if (await idf.count()) {
    await idf.fill('김병조').catch(() => {})
    const pw = page.locator('input[type=password]').first()
    if (await pw.count()) await pw.fill('0000').catch(() => {})
    await page.locator('button', { hasText: /로그인|들어가기/ }).first().click().catch(() => {})
    await page.waitForTimeout(1800)
  }
}
const okBtn = page.locator('button', { hasText: /^\s*확인\s*$/ })
if (await okBtn.count()) {
  await okBtn.first().click().catch(() => {})
  await page.waitForTimeout(600)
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
  const n = await page.locator(item).count()
  if (!n) return { found: false }
  await page.locator(item).first().click({ force: true }).catch(() => {})
  await page.waitForTimeout(1500)
  return { found: true }
}

const rows = []
for (const no of MENUS) {
  const before = errors.length
  const r = await nav(no)
  if (!r.found) {
    rows.push({ no, found: false })
    console.log(TAG, no, 'NOTFOUND')
    continue
  }
  const info = await page.evaluate(() => {
    const main = document.querySelector('main')
    const doc = document.documentElement
    return {
      h1: main?.querySelector('h1')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      rows: main?.querySelectorAll('tbody tr').length ?? 0,
      over: doc.scrollWidth - doc.clientWidth,
      mainOver: main ? main.scrollWidth - main.clientWidth : 0,
    }
  })
  rows.push({ no, found: true, ...info, errs: errors.length - before })
  console.log(TAG, no, JSON.stringify(info), 'newErrors=' + (errors.length - before))
  await page.screenshot({
    path: `${SHOT}/${TAG}-${no}-${W}.png`,
    fullPage: false,
  })
}

console.log(TAG, 'TOTAL-ERRORS', errors.length, JSON.stringify(errors.slice(0, 6)))
console.log(TAG, 'SUMMARY', JSON.stringify(rows))
await browser.close()
