import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-11 — 상단 헤더 로그아웃 버튼이 글자 [로그아웃]으로 보이고, 1440·390에서 잘리지 않는지 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8931/careon/'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const out = { base: BASE }
for (const [vw, vh] of [[1440, 900], [390, 844], [360, 780]]) {
  const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2 })
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1400)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click(); await page.waitForTimeout(400)
    await page.locator('button', { hasText: /김병조/ }).first().click(); await page.waitForTimeout(1300)
  }
  const r = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('header button')].find((b) => (b.getAttribute('aria-label') || '') === '로그아웃')
    const hd = document.querySelector('header')
    const bb = btn?.getBoundingClientRect()
    return {
      found: !!btn,
      text: btn?.innerText?.trim() ?? '',
      visible: bb ? bb.width > 0 && bb.right <= window.innerWidth + 0.5 && bb.left >= 0 : false,
      right: bb ? Math.round(bb.right) : -1,
      innerWidth: window.innerWidth,
      headerScroll: hd ? hd.scrollWidth - hd.clientWidth : -1,
      docOver: document.documentElement.scrollWidth - window.innerWidth,
    }
  })
  r.errs = errs.slice(0, 3)
  out[vw] = r
  await page.screenshot({ path: `${SHOT}/careon-1211-logout-${vw}.png`, clip: { x: 0, y: 0, width: vw, height: 120 } })
  await page.close()
}
console.log(JSON.stringify(out, null, 2))
await browser.close()
