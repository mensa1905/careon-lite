import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-08 — 라이브(본진·간략판) 가독성 개편 검증 + 스크린샷
 * 사용: NOS=2-1,3-1,3-2 PREFIX=careon-lite ./qa-1208-live-verify.mjs  (BASE 는 process.env.BASE)
 */
const BASE = process.env.BASE ?? 'https://mensa1905.github.io/careon/'
const PREFIX = process.env.PREFIX ?? 'careon'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const NOS = (process.env.NOS ?? '2-1,3-1,3-2').split(',')
const VW = Number(process.env.VW ?? 1440)
const VH = Number(process.env.VH ?? 950)
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: VW, height: VH } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 100)))
page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 100)))
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(1200)
}
const openMenu = async () => {
  if (VW >= 1024) return
  const m = page.locator('button[title="메뉴 열기"]:visible').first()
  if (await m.count()) await m.click({ timeout: 2500, force: true }).catch(() => {})
  await page.waitForTimeout(400)
}
const nav = async (no) => {
  await openMenu()
  const item = 'aside:visible nav button[title^="' + no + ' "]'
  if (!(await page.locator(item).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ timeout: 2500, force: true }).catch(() => {})
    await page.waitForTimeout(450)
  }
  await page.locator(item).first().click({ timeout: 3000, force: true }).catch(() => {})
  await page.waitForTimeout(1000)
}

const rows = []
for (const no of NOS) {
  await nav(no)
  const m = await page.evaluate(() => {
    const bg = (sel) => {
      const el = document.querySelector(sel)
      return el ? getComputedStyle(el).backgroundColor : '-'
    }
    const line = (sel) => {
      const el = document.querySelector(sel)
      return el ? getComputedStyle(el).borderTopColor : '-'
    }
    /* 2-1·3-1 항목명 칸과 값 글씨 크기 */
    const label = document.querySelector('main table tbody td.c-svc, main table tbody td.n-svc')
    const cell = document.querySelector('main table tbody td input')
    return {
      h1: document.querySelector('main h1')?.innerText?.trim() ?? '',
      theadBg: bg('main table thead th'),
      sideBg: bg('main table tbody th') !== 'rgba(0, 0, 0, 0)' ? bg('main table tbody th') : bg('main table tbody td.c-svc, main table tbody td.n-svc'),
      line: line('main table tbody td'),
      labelFs: label ? getComputedStyle(label).fontSize : '-',
      cellFs: cell ? getComputedStyle(cell).fontSize : '-',
      doc: document.documentElement.scrollWidth - window.innerWidth,
    }
  })
  rows.push({ no, ...m })
  console.log(`${no} ${m.h1} · 머리행 ${m.theadBg} · 기준열 ${m.sideBg} · 선 ${m.line} · 항목 ${m.labelFs} · 값 ${m.cellFs} · 넘침 ${m.doc}`)
  const file = `${SHOT}/${PREFIX}-1208-${no}.png`
  /* 표가 화면 아래에 있으면 표 영역만 잘라 담는다 — 머리행 음영이 잘 보이도록 */
  const box = await page.locator('main table').first().boundingBox().catch(() => null)
  if (box && VH > 1500) {
    const x = Math.max(0, Math.floor(box.x))
    const y = Math.max(0, Math.floor(box.y) - 54)
    const w = Math.min(Math.floor(box.width), VW - x)
    const h = Math.min(Math.floor(box.height) + 54, VH - y)
    await page.screenshot({ path: file, clip: { x, y, width: w, height: Math.min(h, 1250) } })
  } else {
    await page.screenshot({ path: file })
  }
  console.log('   shot', file)
}
console.log('콘솔 오류:', errs.length ? errs.slice(0, 3) : 0)
await browser.close()
