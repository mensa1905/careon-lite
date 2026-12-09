import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 상단 우측(직원명·직책) 잘림 진단 v2
 * 사용: BASE=... PREFIX=... WIDTHS=768,820,900,1024,1280,1440,1600 ./qa-1209-header-diag.mjs
 */
const BASE = process.env.BASE ?? 'https://mensa1905.github.io/careon/'
const PREFIX = process.env.PREFIX ?? 'careon'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const WHO = process.env.WHO ?? '이상훈'
const WIDTHS = (process.env.WIDTHS ?? '1440,1280,1024,768,390').split(',').map(Number)
const DPR = Number(process.env.DPR ?? 1)

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const rows = []
for (const w of WIDTHS) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: DPR })
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click({ timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(400)
    await page.locator('button', { hasText: new RegExp(WHO) }).first().click({ timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(900)
  }
  const m = await page.evaluate(() => {
    const hdr = document.querySelector('header')
    const sel = hdr?.querySelector('select[aria-label="접속 직원·직책 전환"]')
    const b = (el) => (el ? Math.round(el.getBoundingClientRect().width) : 0)
    const r = (el) => {
      if (!el) return null
      const x = el.getBoundingClientRect()
      return [Math.round(x.left), Math.round(x.right), Math.round(x.width)]
    }
    const right = hdr?.querySelector('.ml-auto')
    let need = 0
    if (right) for (const c of right.children) need += Math.round(c.getBoundingClientRect().width)
    return {
      docScrollW: document.documentElement.scrollWidth,
      innerW: innerWidth,
      header: r(hdr),
      right: r(right),
      rightChildrenSum: need,
      rightScrollW: right ? right.scrollWidth : 0,
      select: sel ? { box: r(sel), maxW: getComputedStyle(sel).maxWidth, font: getComputedStyle(sel).fontSize, text: sel.options[sel.selectedIndex]?.text } : null,
      labelBox: r(hdr?.querySelector('label:has(select)')),
      visibleKids: right ? [...right.children].filter((c) => c.getBoundingClientRect().width > 0).map((c) => `${(c.textContent ?? '').trim().slice(0, 14) || c.getAttribute('aria-label') || c.tagName}(${b(c)})`) : [],
    }
  })
  rows.push({ w, ...m })
  await page.screenshot({ path: `${SHOT}/qa1209-diag-${PREFIX}-${w}.png`, clip: { x: 0, y: 0, width: w, height: 52 } })
  await page.close()
}
for (const r of rows) console.log(JSON.stringify(r))
await browser.close()
