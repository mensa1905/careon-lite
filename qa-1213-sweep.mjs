import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = ['/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu','/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1100 } })
const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0,200))); page.on('console', m => { if (m.type()==='error') errors.push(m.text().slice(0,200)) })
await page.goto('https://mensa1905.github.io/careon/?cb=' + Date.now(), { waitUntil: 'networkidle' }); await page.waitForTimeout(1200)
const l = page.getByText('직원 목록에서 선택 (시제품용)')
if (await l.count()) { await l.first().click().catch(()=>{}); await page.waitForTimeout(400); await page.locator('button', { hasText: /김병조/ }).first().click().catch(()=>{}); await page.waitForTimeout(1600) }
await page.getByText('평가 서류', { exact: true }).first().click({ force: true }); await page.waitForTimeout(1400)
let bad = 0, okN = 0
for (let no = 1; no <= 40; no++) {
  const row = page.locator('button[aria-expanded]').filter({ has: page.locator(`span.num:text-is("${no}")`) }).first()
  const alt = page.locator('button[aria-expanded]').nth(no - 1)
  const target = (await row.count()) ? row : alt
  await target.click({ force: true }).catch(()=>{})
  await page.waitForTimeout(180)
  const panel = page.locator(`[data-panel-item="${no}"]`)
  const cut = await panel.locator('[data-cutline]').count()
  const info = await panel.locator('[data-infographic] img').count()
  const txt = cut ? await panel.locator('[data-cutline]').innerText() : ''
  const m = txt.replace(/\s+/g,' ').match(/만점 컷라인 (\d+(?:\.\d)?)점/)
  if (!cut || !info || !m) { bad++; console.log('MISS', no, { cut, info, head: txt.slice(0,30) }) }
  else okN++
  await target.click({ force: true }).catch(()=>{})   // 접기
  await page.waitForTimeout(90)
}
console.log(`SWEEP ${okN}/40 OK · MISS ${bad} · ERRORS ${errors.length}`, JSON.stringify(errors.slice(0,3)))
await browser.close()
