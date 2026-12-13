import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 }, locale: 'ko-KR' })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)) })
const ok = (c, n, x = '') => console.log(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`)
await page.goto('http://127.0.0.1:8141/careon/', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(900)
}
const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
await sbox.fill('1-1')
await page.waitForTimeout(400)
await page.locator('nav button[title^="1-1 "]').first().click({ force: true })
await page.waitForTimeout(1000)
const edit = page.getByRole('button', { name: /기본정보 수정/ }).first()
if (await edit.count()) await edit.click()
await page.waitForTimeout(900)
const edit2 = page.getByRole('button', { name: /^수정$/ }).first()
if (await edit2.count()) await edit2.click()
await page.waitForTimeout(700)
let t = await page.locator('main').innerText()
ok(t.includes('인실 구분으로 바로 지정'), '1-1 인실 구분 바로 지정 버튼')
const btn = page.locator('main button').filter({ hasText: /^1인실 · 1일 5,000원/ }).first()
ok((await btn.count()) > 0, '1인실 버튼에 7-2 단가 표시')
if (await btn.count()) {
  await btn.click()
  await page.waitForTimeout(500)
  const saved = await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith('areumdaun-care'))
    return 'ok'
  })
  void saved
  t = await page.locator('main').innerText()
  ok(t.includes('1인실'), '인실 구분 지정 반영')
}
await page.screenshot({ path: '/workspace/downloads/calcqa/11-room.png', fullPage: false })
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 3)))
await browser.close()
