import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-11 — 7-2·7-3·1-1·6-x 주변 화면과 새 수가표가 다른 화면을 깨뜨리지 않았는지 훑는다.
 *  1440·390 두 폭에서 콘솔 오류·가로 넘침을 센다. */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8931/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const MENUS = ['7-1', '7-1-1', '7-2', '7-3', '6-1', '6-2', '6-3', '6-4', '6-7', '1-1', '1-1-1', '1-1-2', '1-1-3']
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const out = { base: BASE, runs: [] }

for (const [vw, vh] of [
  [1440, 1000],
  [390, 844],
]) {
  const page = await browser.newPage({ viewport: { width: vw, height: vh } })
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 120)))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1300)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click()
    await page.waitForTimeout(400)
    await page.locator('button', { hasText: /김병조/ }).first().click()
    await page.waitForTimeout(1300)
  }
  const res = []
  for (const no of MENUS) {
    errs.length = 0
    if (vw < 1024) {
      const m = page.locator('button[title="메뉴 열기"]:visible').first()
      if (await m.count()) await m.click({ force: true }).catch(() => {})
      await page.waitForTimeout(350)
    }
    const sel = 'aside:visible nav button[title^="' + no + ' "]'
    if (!(await page.locator(sel).count())) {
      const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
      if (await g.count()) await g.click({ force: true }).catch(() => {})
      await page.waitForTimeout(400)
    }
    await page.locator(sel).first().click({ force: true }).catch(() => {})
    await page.waitForTimeout(800)
    const o = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - window.innerWidth,
      h1: document.querySelector('main h1')?.innerText?.trim() ?? '',
    }))
    res.push({ no, over: o.over, h1: o.h1.slice(0, 24), errs: errs.slice(0, 2) })
  }
  out.runs.push({ vw, res })
  await page.close()
}

const bad = out.runs.flatMap((r) => r.res.filter((x) => x.over > 1 || x.errs.length))
console.log(JSON.stringify({ bad, runs: out.runs.map((r) => ({ vw: r.vw, n: r.res.length })) }, null, 2))
if (process.env.VERBOSE) console.log(JSON.stringify(out.runs, null, 2))
await browser.close()
