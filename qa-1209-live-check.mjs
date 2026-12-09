import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 라이브(본진·간략판) 상단 우측 직원명·직책 검증 + 스크린샷
 *  · 이상훈(대표(원장))과 김미숙(요양보호사) 두 상태에서 헤더가 넘치지 않고
 *    선택 칸 글자가 잘리지 않는지 잰다.
 */
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SITES = [
  { name: 'careon', base: 'https://mensa1905.github.io/careon/' },
  { name: 'careon-lite', base: 'https://mensa1905.github.io/careon-lite/' },
]
const STATES = ['이상훈', '김미숙']
const WIDTHS = (process.env.WIDTHS ?? '1920,1440').split(',').map(Number)

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const rows = []
for (const site of SITES) {
  for (const w of WIDTHS) {
    for (const who of STATES) {
      const page = await browser.newPage({ viewport: { width: w, height: 950 }, deviceScaleFactor: 2 })
      await page.goto(site.base, { waitUntil: 'networkidle' })
      await page.waitForTimeout(1000)
      const list = page.getByText('직원 목록에서 선택 (시제품용)')
      if (await list.count()) {
        await list.first().click({ timeout: 5000 }).catch(() => {})
        await page.waitForTimeout(500)
        await page.locator('button', { hasText: new RegExp(who) }).first().click({ timeout: 5000 }).catch(() => {})
        await page.waitForTimeout(1200)
      }
      const sel = page.locator('header select[aria-label="접속 직원·직책 전환"]')
      if (await sel.count()) await sel.selectOption({ label: new RegExp(who) }).catch(() => {})
      await page.waitForTimeout(700)
      const m = await page.evaluate(() => {
        const hdr = document.querySelector('header')
        const sel = hdr?.querySelector('select[aria-label="접속 직원·직책 전환"]')
        const lab = hdr?.querySelector('label:has(select)')
        const logout = hdr?.querySelector('button[aria-label="로그아웃"]')
        const b = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.width)] }
        let fit = null
        if (sel) {
          const cs = getComputedStyle(sel)
          const sp = document.createElement('span')
          sp.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.font};letter-spacing:${cs.letterSpacing}`
          document.body.appendChild(sp)
          sp.textContent = sel.options[sel.selectedIndex].text
          const tpx = Math.round(sp.getBoundingClientRect().width)
          sp.remove()
          fit = { text: sel.options[sel.selectedIndex].text, textPx: tpx, selectW: Math.round(sel.getBoundingClientRect().width), room: Math.round(sel.getBoundingClientRect().width) - tpx, font: cs.fontSize }
        }
        const hr = hdr.getBoundingClientRect()
        return { overflow: hdr.scrollWidth - hdr.clientWidth, header: b(hdr), headerTop: Math.round(hr.top), headerH: Math.round(hr.height), label: b(lab), logout: b(logout), fit, badge: !!document.body.textContent.includes('자동 저장') }
      })
      rows.push({ site: site.name, w, who, ...m })
      const cy = m.headerTop ?? 0
      await page.screenshot({ path: `/workspace/downloads/live-${site.name}-${w}-${who}.png`, clip: { x: 0, y: cy, width: w, height: (m.headerH ?? 46) } })
      await page.close()
    }
  }
}
for (const r of rows) console.log(JSON.stringify(r))
await browser.close()
