/* 2026-12-12 — 개편 후 주요 화면 스윕: 콘솔 오류 0 · 가로 넘침 0
 * 사용: VW=1440 node qa-1212-sweep.mjs
 */
import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
const BASE = process.env.BASE ?? 'http://127.0.0.1:8199/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const VW = Number(process.env.VW ?? 1440)
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: VW, height: 1000 } })
let errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)))
page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 160)))

await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const l = page.getByText('직원 목록에서 선택 (시제품용)')
if (await l.count()) {
  await l.first().click()
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click()
  await page.waitForTimeout(1000)
}
const overflow = () => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth))
const openScreen = async (no, re) => {
  const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  if (await sbox.count()) {
    await sbox.fill(no)
    await page.waitForTimeout(450)
  }
  await page.locator('nav:visible button').filter({ hasText: re }).first().click({ force: true }).catch(() => {})
  await page.waitForTimeout(900)
}

const screens = [
  ['2-1', /요양급여제공 기록/],
  ['2-2', /식이형태/],
  ['2-3', /구강관리/],
  ['2-4', /배설관찰기록/],
  ['2-5', /목욕기록/],
  ['2-6', /체위변경기록/],
  ['2-8', /하루 마감/],
  ['3-1', /간호급여제공기록/],
  ['3-2', /투약기록/],
  ['3-3', /의료서비스제공기록/],
  ['3-4', /욕창발생고위험군/],
  ['3-5', /유치도뇨관/],
  ['3-6', /욕창발생 관리/],
  ['12-8', /욕창예방 관리/],
]
let fail = 0
for (const [no, re] of screens) {
  errs = []
  await openScreen(no, re)
  const of = await overflow()
  const len = await page.evaluate(() => (document.querySelector('main')?.innerText || '').length)
  const bad = errs.length > 0 || of > 0 || len < 40
  if (bad) fail++
  console.log(`${bad ? 'FAIL' : 'PASS'} ${no} — 오류 ${errs.length} · 넘침 ${of}px · 본문 ${len}자${errs.length ? ' · ' + errs[0] : ''}`)
}
console.log(`\n${screens.length - fail}/${screens.length} 화면 정상`)
await browser.close()
process.exit(fail ? 1 : 0)
