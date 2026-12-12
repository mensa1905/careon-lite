import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-11 — 7-2 요양급여 수가설정 · 7-3 생활실 · 1-1 호실 → 상급침실료 · 6번 비급여 자동 산정
 *  · 7-2에서 1인실 1일 차액을 5,000 → 6,000으로 고쳐 저장하면
 *    1인실 어르신의 6번 비급여가 30,000원(=1,000원×30일) 오르는지 확인하고 5,000으로 되돌린다.
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8931/careon/'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const errs = []
const out = { base: BASE }

const open = async (vw, vh) => {
  const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2 })
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)))
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 160)))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1400)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click({ timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(400)
    await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(1400)
  }
  return page
}
const nav = async (page, vw, no) => {
  if (vw < 1024) {
    const m = page.locator('button[title="메뉴 열기"]:visible').first()
    if (await m.count()) await m.click({ timeout: 2500, force: true }).catch(() => {})
    await page.waitForTimeout(400)
  }
  const item = 'aside:visible nav button[title^="' + no + ' "]'
  if (!(await page.locator(item).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ timeout: 2500, force: true }).catch(() => {})
    await page.waitForTimeout(450)
  }
  await page.locator(item).first().click({ timeout: 3000, force: true }).catch(() => {})
  await page.waitForTimeout(1100)
}
const mainText = (page) => page.evaluate(() => document.querySelector('main')?.innerText ?? '')
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
/** 6-2 표의 한 줄(수급자 이름으로 찾기) — 칸별 금액을 숫자로 돌려준다 */
const billRow = (page, name) =>
  page.evaluate((nm) => {
    const tr = [...document.querySelectorAll('main tbody tr')].find((r) => (r.innerText || '').includes(nm))
    if (!tr) return null
    return [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').replace(/\n/g, ' ').trim())
  }, name)

/* ── ① 데스크톱 1440 — 7-2 설정 화면 · 수가 변경 → 6번 반영 ── */
{
  const page = await open(1440, 1000)

  await nav(page, 1440, '6-2')
  const before = await billRow(page, '김영수')
  out.before = before

  await nav(page, 1440, '7-2')
  const t = await mainText(page)
  out.ratesPage = {
    title: (t.split('\n').find((x) => x.includes('수가')) ?? '').slice(0, 40),
    hasGrades: ['1등급', '2등급', '3등급', '4등급', '5등급'].every((g) => t.includes(g)),
    hasMeal: t.includes('식대') && t.includes('13,500'),
    hasRoomTypes: t.includes('1인실') && t.includes('5,000') && t.includes('2인실') && t.includes('4,000'),
    hasExtras: t.includes('이·미용비'),
    overflow: await overflow(page),
  }
  await page.screenshot({ path: `${SHOT}/careon-1211-rates-1440.png`, fullPage: false })

  await page.getByRole('button', { name: '수정', exact: true }).first().click({ timeout: 4000 })
  await page.waitForTimeout(600)
  const roomCell = page.locator('main input[aria-label="1인실 1일 차액"]').first()
  out.editMode = { hasRoomInput: (await roomCell.count()) > 0 }
  if (await roomCell.count()) {
    await roomCell.fill('6000')
    await page.waitForTimeout(300)
  }
  await page.screenshot({ path: `${SHOT}/careon-1211-rates-edit-1440.png`, fullPage: false })
  await page.getByRole('button', { name: '저장', exact: true }).first().click({ timeout: 4000 })
  await page.waitForTimeout(900)
  out.afterSave = (await mainText(page)).includes('6,000')

  await nav(page, 1440, '6-2')
  const after = await billRow(page, '김영수')
  out.after = after
  const numOf = (row, i) => Number(String(row?.[i] ?? '').replace(/[^\d]/g, '')) || 0
  out.delta = { extra: numOf(after, 5) - numOf(before, 5), total: numOf(after, 6) - numOf(before, 6) }
  const bill = await mainText(page)
  out.billing = {
    hasTableHeaading: bill.includes('수급자별 청구·수납'),
    hasRoomLine: /201호\s*1인실/.test(bill),
  }
  await page.screenshot({ path: `${SHOT}/careon-1211-billing-1440.png`, fullPage: false })

  /* 되돌리기 — 1인실 5,000 */
  await nav(page, 1440, '7-2')
  await page.getByRole('button', { name: '수정', exact: true }).first().click({ timeout: 4000 })
  await page.waitForTimeout(600)
  const back = page.locator('main input[aria-label="1인실 1일 차액"]').first()
  if (await back.count()) await back.fill('5000')
  await page.getByRole('button', { name: '저장', exact: true }).first().click({ timeout: 4000 })
  await page.waitForTimeout(800)
  out.restored = (await mainText(page)).includes('5,000')
  await page.close()
}

/* ── ② 데스크톱 1440 — 1-1 기본정보(호실 → 상급침실료) · 7-3 ── */
{
  const page = await open(1440, 1000)
  await nav(page, 1440, '1-1')
  await page.waitForTimeout(700)
  const t = await mainText(page)
  out.basic = {
    hasRoom: t.includes('201호'),
    feeBlock: t.split('\n').filter((l) => l.includes('상급침실료')).slice(0, 3),
    overflow: await overflow(page),
  }
  await page.screenshot({ path: `${SHOT}/careon-1211-basic-1440.png`, fullPage: false })

  await nav(page, 1440, '7-3')
  const r = await mainText(page)
  out.rooms = {
    rows: r.split('\n').filter((l) => /호\s*(1인실|2인실|다인실)/.test(l)).slice(0, 4),
    hasFee: r.includes('5,000'),
    overflow: await overflow(page),
  }
  await page.screenshot({ path: `${SHOT}/careon-1211-rooms-1440.png`, fullPage: false })
  await page.close()
}

/* ── ③ 모바일 390 — 7-2 · 1-1 · 6-2 가로 넘침 ── */
{
  const page = await open(390, 844)
  const outM = {}
  for (const [k, no] of [
    ['rates', '7-2'],
    ['basic', '1-1'],
    ['billing', '6-2'],
  ]) {
    await nav(page, 390, no)
    outM[k] = await overflow(page)
    await page.screenshot({ path: `${SHOT}/careon-1211-${k}-390.png`, fullPage: false })
  }
  out.mobile = outM
  await page.close()
}

out.errs = errs.slice(0, 8)
console.log(JSON.stringify(out, null, 2))
await browser.close()
