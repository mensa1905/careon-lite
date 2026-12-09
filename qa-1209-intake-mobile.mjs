import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = ['/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu','/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const BASE = process.env.BASE
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2200)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) { await picker.first().click().catch(()=>{}); await page.waitForTimeout(500); await page.locator('button', { hasText: /김병조/ }).first().click().catch(()=>{}); await page.waitForTimeout(1600) }
/* 모바일 드로어 열기 */
const burger = page.locator('button').filter({ has: page.locator('svg') }).first()
const opened = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label')||'').includes('메뉴'))
  if (b) { b.click(); return 'aria' }
  return 'none'
})
console.log('drawer', opened)
await page.waitForTimeout(700)
const navRes = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find(x => (x.getAttribute('title')||'').startsWith('2-1 '))
  if (b) { b.click(); return 'clicked' }
  const g = [...document.querySelectorAll('button')].find(x => (x.getAttribute('title')||'').startsWith('2.'))
  if (g) { g.click(); return 'group' }
  return 'none'
})
console.log('nav', navRes)
await page.waitForTimeout(600)
const nav2 = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find(x => (x.getAttribute('title')||'').startsWith('2-1 '))
  if (b) { b.click(); return 'clicked' }
  return 'none'
})
console.log('nav2', nav2)
await page.waitForTimeout(1800)
const info = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('tr')].find(r => (r.querySelector('.c-svc')?.textContent||'').trim().startsWith('섭취량'))
  const g = tr?.querySelector('[role="radiogroup"]')
  return {
    found: !!tr,
    opts: [...(g?.querySelectorAll('button')??[])].map(b=>({t:(b.textContent||'').trim(), w:Math.round(b.getBoundingClientRect().width)})),
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    table: (()=>{const t=document.querySelector('.care-matrix'); return t?{sw:t.scrollWidth, cw:t.clientWidth}:null})(),
  }
})
console.log('MOBILE', JSON.stringify(info))
if (info.found) {
  const b = await page.evaluate(() => {
    const tr = [...document.querySelectorAll('tr')].find(r => (r.querySelector('.c-svc')?.textContent||'').trim().startsWith('섭취량'))
    tr.scrollIntoView({ block: 'center' })
    const r = tr.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
  await page.waitForTimeout(300)
  await page.screenshot({ path: '/workspace/work/areumdaun-care/shots-1209/intake-row-390.png', clip: { x:0, y: Math.max(0,b.y-60), width: 390, height: Math.min(200, 844) } })
}
await browser.close()
