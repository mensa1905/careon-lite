import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 날짜 칸 폭별 달력 단추 표시 확인 */
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
await page.goto('http://127.0.0.1:8899/', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1600)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click()
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click()
  await page.waitForTimeout(1400)
}
await page.locator('aside:visible nav button[title^="1."]').first().click().catch(() => {})
await page.waitForTimeout(400)
await page.locator('aside:visible nav button[title^="1-1 "]').first().click()
await page.waitForTimeout(1200)
await page.getByRole('button', { name: /기본정보 수정/ }).first().click()
await page.waitForTimeout(1400)
await page.locator('fieldset[data-ro="1"]', { hasText: '인정등급' }).first().getByText('생년월일').first().click()
await page.waitForTimeout(900)
const info = await page.evaluate(() =>
  [...document.querySelectorAll('[role="group"]')].slice(0, 4).map((g) => {
    const btn = g.querySelector('button')
    return { w: Math.round(g.getBoundingClientRect().width), btn: btn ? getComputedStyle(btn).display : 'none' }
  }),
)
console.log('기본정보 날짜 칸:', JSON.stringify(info))
const g = page.locator('[role="group"]').nth(0)
const b = await g.boundingBox()
if (b) await page.screenshot({ path: '/workspace/downloads/careon-1209-date-field2.png', clip: { x: b.x - 8, y: b.y - 8, width: b.width + 16, height: b.height + 16 } })

/* 좁은 표 칸(3-5) — 단추가 숨고 값이 다 보이는지 */
const navTo = async (no) => {
  await page.locator('aside:visible nav button[title^="3."]').first().click().catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('aside:visible nav button[title^="' + no + ' "]').first().click().catch(() => {})
  await page.waitForTimeout(1200)
}
await navTo('3-5')
const narrow = await page.evaluate(() =>
  [...document.querySelectorAll('[role="group"]')].filter((g) => g.getBoundingClientRect().width < 100).map((g) => {
    const btn = g.querySelector('button')
    return { w: Math.round(g.getBoundingClientRect().width), btn: btn ? getComputedStyle(btn).display : 'none', v: [...g.querySelectorAll('input[type="text"]')].map((i) => i.value) }
  }),
)
console.log('좁은 칸:', JSON.stringify(narrow.slice(0, 3)))
await browser.close()
