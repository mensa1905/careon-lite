import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
/* 라이브 우측 끝 확대 — 이름·직책·화살표·로그아웃이 붙지 않고 다 보이는지 눈으로 확인용 */
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
for (const [site, base] of [['careon', 'https://mensa1905.github.io/careon/'], ['careon-lite', 'https://mensa1905.github.io/careon-lite/']]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, deviceScaleFactor: 3 })
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) { await list.first().click(); await page.waitForTimeout(400); await page.locator('button', { hasText: /이상훈/ }).first().click(); await page.waitForTimeout(1200) }
  const lab = page.locator('header label:has(select)')
  await lab.screenshot({ path: `/workspace/downloads/zoom-${site}-who.png` })
  const bx = await page.locator('header button[aria-label="로그아웃"]').boundingBox()
  await page.screenshot({ path: `/workspace/downloads/zoom-${site}-right.png`, clip: { x: Math.max(0, bx.x - 260), y: 0, width: 300, height: 46 } })
  await page.close()
}
await browser.close()
