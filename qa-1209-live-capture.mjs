import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 라이브 화면 캡처(사용자 전달용). 앱 안쪽 스크롤 상자를 직접 움직인다. */
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
await page.goto('https://mensa1905.github.io/careon/', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2400)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click().catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1800)
}
const nav = async (no) => {
  const item = 'aside:visible nav button[title^="' + no + ' "]'
  if (!(await page.locator(item).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ force: true }).catch(() => {})
    await page.waitForTimeout(500)
  }
  await page.locator(item).first().click({ force: true }).catch(() => {})
  await page.waitForTimeout(1600)
}
const alignTable = async (sel, offset = 150) =>
  page.evaluate(
    ({ s, off }) => {
      const tbl = document.querySelector(s)
      if (!tbl) return 'no table'
      const sc = tbl.closest('.freeze-tbl')
      if (sc) sc.scrollTop = 0
      let p = tbl.parentElement
      let moved = 0
      while (p && p !== document.documentElement) {
        if (p.scrollHeight > p.clientHeight + 8) {
          const top = tbl.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop
          p.scrollTop = Math.max(0, top - off)
          moved += 1
          break
        }
        p = p.parentElement
      }
      return moved
    },
    { s: sel, off: offset },
  )

await nav('2-1')
console.log('2-1 align', await alignTable('.care-matrix'))
await page.waitForTimeout(800)
await page.screenshot({ path: '/workspace/downloads/careon-1209-care-daily.png' })
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.care-matrix tbody tr')].find((r) => (r.textContent || '').includes('화장실이용하기'))
  tr?.scrollIntoView({ block: 'center' })
})
await page.waitForTimeout(600)
await page.screenshot({ path: '/workspace/work/areumdaun-care/shots-1209/live-care-mid.png' })

await nav('3-1')
console.log('3-1 align', await alignTable('.nurse-matrix'))
await page.waitForTimeout(800)
await page.screenshot({ path: '/workspace/downloads/careon-1209-nurse-daily.png' })
await page.evaluate(() => document.querySelector('textarea')?.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(600)
await page.screenshot({ path: '/workspace/work/areumdaun-care/shots-1209/live-nurse-special.png' })
await browser.close()
console.log('done')
