import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
const BASE = process.env.BASE ?? 'http://127.0.0.1:8161/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = process.env.SHOT ?? '/workspace/work/areumdaun-care/tmp/shots'
const P = process.env.PREFIX ?? 'after'
const NO = (process.env.NOS ?? '2-1,3-1,3-2,2-4,2-5,2-6,2-7,2-2,2-3,2-8,4-1,1-1').split(',')
const VW = Number(process.env.VW ?? 1440)
const TAG = process.env.TAG ?? ''
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: VW, height: Number(process.env.VH ?? 950) } })
const page = await ctx.newPage()
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(900)
}
const openMenu = async () => {
  if (VW >= 1024) return
  const m = page.locator('button[title="메뉴 열기"]:visible').first()
  if (await m.count()) await m.click({ timeout: 2000, force: true }).catch(() => {})
  await page.waitForTimeout(320)
}
const itemSel = (no) => 'aside:visible nav button[title^="' + no + ' "]'
const nav = async (no) => {
  await openMenu()
  /* 그룹은 접혀 있을 때만 펼친다 — 이미 펼쳐진 그룹 머리를 누르면 도로 접힌다 */
  if (!(await page.locator(itemSel(no)).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ timeout: 1500, force: true }).catch(() => {})
    await page.waitForTimeout(350)
  }
  await page.locator(itemSel(no)).first().click({ timeout: 2500, force: true }).catch(() => {})
  await page.waitForTimeout(900)
}
for (const no of NO) {
  await nav(no)
  /* 기록 표까지 스크롤 — 화면 위쪽 안내·요약을 지나 표 머리행이 보이게 */
  const head = await page.locator('main h1').first().innerText().catch(() => '')
  console.log('   화면:', no, '→', head.replace(/\s+/g, ' ').slice(0, 30))
  const tbl = page.locator('main table').first()
  if (await tbl.count()) {
    await tbl.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(300)
    /* 머리행이 화면 위쪽에 오도록 한 번 더 밀어 준다 */
    await page.mouse.move(700, 400)
    await page.mouse.wheel(0, -400)
    await page.waitForTimeout(300)
  }
  const box = await tbl.boundingBox().catch(() => null)
  if (box) {
    const x = Math.max(0, Math.floor(box.x))
    const y = Math.max(0, Math.floor(box.y))
    const w = Math.min(Math.floor(box.width), VW - x)
    const h = Math.min(Math.floor(box.height), Number(process.env.CLIPH ?? 1150))
    await page.screenshot({ path: `${SHOT}/${P}-${TAG}${no}.png`, clip: { x, y, width: w, height: h } }).catch(async () => {
      await page.screenshot({ path: `${SHOT}/${P}-${TAG}${no}.png` })
    })
  } else {
    await page.screenshot({ path: `${SHOT}/${P}-${TAG}${no}.png` })
  }
  console.log('shot', no)
}
await browser.close()
