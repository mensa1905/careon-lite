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
const go = async (no) => {
  const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  await sbox.fill(no)
  await page.waitForTimeout(400)
  await page.locator(`nav button[title^="${no} "]`).first().click({ force: true })
  await page.waitForTimeout(900)
}
await go('7-3')
await page.locator('main').getByRole('button', { name: /^수정$/ }).first().click()
await page.waitForTimeout(600)
let t = await page.locator('main').innerText()
ok(t.includes('일반실(다인실)') && t.includes('1인실') && t.includes('2인실'), '7-3 인실 구분 버튼 3종')
const firstRoom = page.locator('main table tbody tr').first()
const roomName = (await firstRoom.locator('input').first().inputValue()) || '1행'
await firstRoom.getByRole('button', { name: /2인실/ }).first().click()
await page.waitForTimeout(300)
await page.locator('main').getByRole('button', { name: /^저장$/ }).first().click()
await page.waitForTimeout(700)
t = await page.locator('main').innerText()
ok(t.includes('2인실'), '7-3 인실 구분 저장', roomName)
await page.screenshot({ path: '/workspace/downloads/calcqa/73-types.png', fullPage: false })
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 3)))
await browser.close()
