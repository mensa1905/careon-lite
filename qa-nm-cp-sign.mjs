import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

/* 2026-12-08 — 3-2 투약기록 · 2-6 체위변경기록의 '시간대별 개별 서명' 검증
 *   ① 3-2: 시간대(아침·점심·저녁·취침·필요시)마다 서명 칸이 따로 있고, 하루 일괄 서명 행이 없다
 *   ② 3-2: 아침만 서명하면 아침 칸에만 실서명, 점심·저녁·취침·필요시는 빈 칸
 *   ③ 3-2: 서명 취소가 그 시간대만 지운다 (+ 새로고침 유지)
 *   ④ 3-2: 인쇄 미리보기 제공자 칸에 그 시간대 서명 이미지
 *   ⑤ 2-6: 01~24시 서명 칸마다 실서명 — 한 시간 서명이 다른 시간 칸을 건드리지 않는다
 *   ⑥ 2-6: 인쇄·모바일에서도 시간별 실서명 이미지
 *   실행: ROOT=<정적 산출물> node qa-nm-cp-sign.mjs
 */
const ROOT = process.env.ROOT ?? '/workspace/work/areumdaun-care/tmp/nm-dist'
const LIBDIR = '/workspace/work/areumdaun-care/tmp/deblibs/x/usr/lib/x86_64-linux-gnu'
process.env.LD_LIBRARY_PATH = [LIBDIR, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const PORT = Number(process.env.PORT ?? 8461)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.mjs': 'text/javascript', '.woff2': 'font/woff2' }
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url ?? '/').split('?')[0].replace(/^\/careon\/?/, '') || 'index.html'
    const b = await readFile(normalize(join(ROOT, rel)))
    res.writeHead(200, { 'content-type': MIME[extname(rel)] ?? 'application/octet-stream' })
    res.end(b)
  } catch {
    res.writeHead(404)
    res.end('nf')
  }
})
const LIVE = process.env.LIVE === '1'
if (LIVE) server.close()
else await new Promise((r) => server.listen(PORT, '127.0.0.1', r))
const BASE = LIVE ? (process.env.LIVE_BASE ?? 'https://mensa1905.github.io/careon/') : `http://127.0.0.1:${PORT}/careon/`

let pass = 0
let fail = 0
const ok = (n, c, x = '') => {
  if (c) pass++
  else fail++
  console.log(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`)
}
const SHOT = process.env.SHOT_PREFIX ?? '/workspace/downloads/careon-sign-per-slot'

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  args: ['--no-sandbox'],
})
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('dialog', async (d) => {
  await d.accept()
})

async function login(id) {
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  const loginId = page.getByLabel('아이디', { exact: true })
  if (await loginId.count()) {
    await loginId.fill(id)
    await page.getByPlaceholder('비밀번호').fill('0000')
    await page.getByRole('button', { name: /^로그인$/ }).first().click()
    await page.waitForTimeout(1800)
    const ack = page.getByRole('button', { name: /^확인$/ })
    if (await ack.count()) await ack.first().click()
  }
  await page.waitForTimeout(900)
}

async function openMenu(label, no) {
  const search = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  if (await search.count()) {
    await search.fill(no)
    await page.waitForTimeout(450)
    const hit = page.locator('nav:visible button').filter({ hasText: label }).first()
    if (await hit.count()) {
      await hit.click()
      await page.waitForTimeout(1400)
      return true
    }
  }
  const btn = page.locator('aside button').filter({ hasText: label }).first()
  if (await btn.count()) {
    await btn.click()
    await page.waitForTimeout(1400)
    return true
  }
  return false
}

async function reload() {
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(1600)
}

/** 조회 모드는 표가 비활성 fieldset 안 — 한 번 눌러 수정 모드로 연다 */
async function wake() {
  const box = await page.locator('table').first().boundingBox()
  if (box) await page.mouse.click(box.x + 30, box.y + 40)
  await page.waitForTimeout(700)
}

const signersOf = (key) => page.locator(`[data-rec-sign="${key}"]`).first().getAttribute('data-signers')

async function signAt(key) {
  const cell = page.locator(`[data-rec-sign="${key}"]`).first()
  await cell.scrollIntoViewIfNeeded()
  const now = cell.locator('[data-sign-now]').first()
  if (!(await now.count())) {
    await wake()
  }
  if (await now.count()) {
    await now.click()
    await page.waitForTimeout(800)
    const stamp = page.getByRole('button', { name: /내 등록 서명으로 서명/ }).first()
    if (await stamp.count()) {
      await stamp.click()
      await page.waitForTimeout(800)
    }
  }
}

async function cancelAt(key) {
  const cell = page.locator(`[data-rec-sign="${key}"]`).first()
  await cell.scrollIntoViewIfNeeded()
  let btn = cell.locator('[data-cancel-sign="sign"]').first()
  if (!(await btn.count()) || !(await btn.isEnabled().catch(() => false))) {
    await wake()
    btn = page.locator(`[data-rec-sign="${key}"] [data-cancel-sign="sign"]`).first()
  }
  if (await btn.count()) {
    await btn.click()
    await page.waitForTimeout(900)
  }
}

/* ─────────── 3-2 투약기록 ─────────── */
await login(process.env.QA_USER ?? 'staff01')
ok('①-0 로그인', (await page.locator('aside button').count()) > 0)
const medOpen = await openMenu('투약기록', '3-2')
ok('①-1 3-2 투약기록 열기', medOpen)
await page.screenshot({ path: `${SHOT}-01-nursemed.png` })

const medKeys = await page.$$eval('[data-rec-sign^="nurse-med|"]', (els) => els.map((e) => e.getAttribute('data-rec-sign') ?? ''))
const medGroupKeys = medKeys.filter((k) => /^nurse-med\|[^|]+\|\d{4}-\d{2}-\d{2}\|(am|pm|ev|bed|prn)\|staff$/.test(k))
const medBulkKeys = medKeys.filter((k) => /^nurse-med\|[^|]+\|\d{4}-\d{2}-\d{2}\|staff$/.test(k))
ok('①-2 시간대별 서명 칸(아침·점심·저녁·취침·필요시)', medGroupKeys.length > 0, `${medGroupKeys.length}칸`)
ok('①-3 하루 일괄 서명 행 없음', medBulkKeys.length === 0, medBulkKeys.slice(0, 3).join(', ') || 'none')

const medGroups = await page.$$eval('[data-rec-sign^="nurse-med|"]', (els) =>
  els.map((e) => e.getAttribute('data-rec-sign') ?? '').filter((k) => /^nurse-med\|[^|]+\|\d{4}-\d{2}-\d{2}\|(am|pm|ev|bed|prn)\|staff$/.test(k)),
)
const groupsPresent = [...new Set(medGroups.map((k) => k.split('|')[3]))].sort()
ok('①-4 처방이 있는 시간대마다 칸', groupsPresent.length >= 2, groupsPresent.join(','))

/* 아침만 서명 → 다른 시간대는 빈 칸 */
const sample = medGroupKeys.find((k) => k.endsWith('|am')) ?? medGroupKeys[0]
const sParts = sample.split('|')
const sDate = sParts[2]
const sGroup = sParts[3]
const sameDay = ['am', 'pm', 'ev', 'bed', 'prn'].map((g) => `nurse-med|${sample.split('|')[1]}|${sDate}|${g}`)
await signAt(sample)
ok('②-1 아침 칸 서명', (await signersOf(sample)) === '1', `${sGroup} → ${await signersOf(sample)}`)
const afterOthers = []
for (const k of sameDay.filter((x) => x !== sample)) {
  const c = await page.locator(`[data-rec-sign="${k}"]`).count()
  if (c) afterOthers.push(`${k.split('|')[3]}:${await signersOf(k)}`)
}
ok('②-2 다른 시간대는 그대로 빈 칸', afterOthers.every((x) => x.endsWith(':0')), afterOthers.join(' '))
const otherDay = medGroupKeys.find((k) => k.endsWith('|am') && k !== sample)
if (otherDay) ok('②-3 다른 날짜 아침도 빈 칸', (await signersOf(otherDay)) === '0', otherDay)
await page.screenshot({ path: `${SHOT}-02-nursemed-am-signed.png` })

await reload()
await openMenu('투약기록', '3-2')
ok('③-1 새로고침 후 아침 서명 유지', (await signersOf(sample)) === '1')
const afterReload = sameDay.filter((x) => x !== sample)
let stillEmpty = true
for (const k of afterReload) {
  if ((await page.locator(`[data-rec-sign="${k}"]`).count()) && (await signersOf(k)) !== '0') stillEmpty = false
}
ok('③-2 새로고침 후에도 다른 시간대 빈 칸', stillEmpty)

await cancelAt(sample)
ok('③-3 아침 서명만 취소', (await signersOf(sample)) === '0', `${sample}`)
await reload()
await openMenu('투약기록', '3-2')
ok('③-4 새로고침 후 취소 유지', (await signersOf(sample)) === '0')
await page.screenshot({ path: `${SHOT}-03-nursemed-canceled.png` })

/* 인쇄 미리보기 — 방금 서명한 시간대만 서명 이미지 */
await signAt(sample)
await page.getByRole('button', { name: /투약기록 출력/ }).first().click()
await page.waitForTimeout(1400)
await page.emulateMedia({ media: 'print' })
await page.waitForTimeout(600)
const medPrintImgs = await page.$$eval('.print-layer img[alt*="서명"]', (els) => els.length)
const medPrintText = await page.locator('.print-layer').first().innerText().catch(() => '')
ok('④-1 인쇄 미리보기에 시간대 서명 이미지', medPrintImgs >= 1, `서명 이미지 ${medPrintImgs}`)
ok('④-2 인쇄 미리보기에 하루 일괄 서명 행 없음', !/제공자 서명/.test(medPrintText))
await page.screenshot({ path: `${SHOT}-04-nursemed-print.png`, fullPage: false })
await page.emulateMedia({ media: 'screen' })
await cancelAt(sample)

/* 모바일 — 하루씩 보는 화면에서 시간대별 서명 칸 */
await reload()
await openMenu('투약기록', '3-2')
await page.setViewportSize({ width: 390, height: 900 })
await page.waitForTimeout(900)
const mMobileKeys = await page.$$eval('[data-rec-sign^="nurse-med|"]', (els) => els.map((e) => e.getAttribute('data-rec-sign') ?? ''))
ok('⑤-1 모바일 시간대별 서명 칸', mMobileKeys.some((k) => /^nurse-med\|[^|]+\|\d{4}-\d{2}-\d{2}\|(am|pm|ev|bed|prn)\|staff$/.test(k)), `${mMobileKeys.length}칸`)
ok('⑤-2 모바일 하루 일괄 서명 없음', !mMobileKeys.some((k) => /^nurse-med\|[^|]+\|\d{4}-\d{2}-\d{2}\|staff$/.test(k)))
await page.screenshot({ path: `${SHOT}-05-nursemed-mobile.png` })
await page.setViewportSize({ width: 1440, height: 1100 })

/* ─────────── 2-6 체위변경기록 ─────────── */
await reload()
const posOpen = await openMenu('체위변경기록', '2-6')
ok('⑥-1 2-6 체위변경기록 열기', posOpen)
await page.screenshot({ path: `${SHOT}-06-careposition.png` })
const posKeys = await page.$$eval('[data-rec-sign^="care-position|"]', (els) => els.map((e) => e.getAttribute('data-rec-sign') ?? ''))
const hourKeys = posKeys.filter((k) => /^care-position\|[^|]+\|\d{4}-\d{2}-\d{2}\|\d{2}\|staff$/.test(k))
const dayKeys = posKeys.filter((k) => /^care-position\|[^|]+\|\d{4}-\d{2}-\d{2}\|staff$/.test(k))
ok('⑥-2 01~24시 서명 칸', hourKeys.length >= 24, `${hourKeys.length}칸`)
ok('⑥-3 하루 일괄 서명 행 없음', dayKeys.length === 0, dayKeys.slice(0, 2).join(', ') || 'none')

const posSample = hourKeys.find((k) => k.endsWith('|04|staff')) ?? hourKeys[0]
const posParts = posSample.split('|')
const posDay = posParts[2]
const posHour = posParts[3]
const posNeighbor = `care-position|${posParts[1]}|${posDay}|${String(Number(posHour) + 1).padStart(2, '0')}|staff`
await signAt(posSample)
ok('⑦-1 04시 칸 서명', (await signersOf(posSample)) === '1', posSample)
if (await page.locator(`[data-rec-sign="${posNeighbor}"]`).count()) {
  ok('⑦-2 옆 시간(05시)은 빈 칸', (await signersOf(posNeighbor)) === '0', posNeighbor)
}
const otherPosDay = hourKeys.find((k) => k.endsWith(`|${posHour}|staff`) && k.split('|')[2] !== posDay)
if (otherPosDay) ok('⑦-3 다른 날짜 같은 시간도 빈 칸', (await signersOf(otherPosDay)) === '0', otherPosDay)
await page.screenshot({ path: `${SHOT}-07-careposition-signed.png` })

await reload()
await openMenu('체위변경기록', '2-6')
ok('⑦-4 새로고침 후 서명 유지', (await signersOf(posSample)) === '1')
await cancelAt(posSample)
ok('⑦-5 04시 서명만 취소', (await signersOf(posSample)) === '0')
await reload()
await openMenu('체위변경기록', '2-6')
ok('⑦-6 새로고침 후 취소 유지', (await signersOf(posSample)) === '0')

/* 인쇄 — 시간별 서명 이미지 */
await signAt(posSample)
await page.getByRole('button', { name: /기록지 2장 출력/ }).first().click()
await page.waitForTimeout(1400)
await page.emulateMedia({ media: 'print' })
await page.waitForTimeout(600)
const posPrintImgs = await page.$$eval('.print-layer img[alt*="서명"]', (els) => els.length)
ok('⑧-1 인쇄 미리보기에 시간별 서명 이미지', posPrintImgs >= 1, `서명 이미지 ${posPrintImgs}`)
await page.screenshot({ path: `${SHOT}-08-careposition-print.png` })
await page.emulateMedia({ media: 'screen' })
await cancelAt(posSample)

/* 모바일 — 시간 카드마다 서명 */
await reload()
await openMenu('체위변경기록', '2-6')
await page.setViewportSize({ width: 390, height: 900 })
await page.waitForTimeout(900)
const posMobileKeys = await page.$$eval('[data-rec-sign^="care-position|"]', (els) => els.map((e) => e.getAttribute('data-rec-sign') ?? ''))
ok('⑧-2 모바일 시간별 서명 칸', posMobileKeys.filter((k) => /\|\d{2}\|staff$/.test(k)).length >= 24, `${posMobileKeys.length}칸`)
ok('⑧-3 모바일 하루 일괄 서명 없음', !posMobileKeys.some((k) => /^care-position\|[^|]+\|\d{4}-\d{2}-\d{2}\|staff$/.test(k)))
await page.screenshot({ path: `${SHOT}-09-careposition-mobile.png` })

ok('⑨ 콘솔·페이지 오류 0', errors.length === 0, errors.slice(0, 3).join(' | '))

console.log(`\n결과: PASS ${pass} · FAIL ${fail}`)
await browser.close()
server.close()
process.exit(fail ? 1 : 0)
