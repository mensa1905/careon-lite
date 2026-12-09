import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 날짜 칸(연·월·일 자동 이동) 검증 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8899/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = process.env.SHOT ?? '/workspace/work/areumdaun-care/shots-1209'

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const errs = []
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 200)))
page.on('console', (m) => m.type() === 'error' && errs.push('CONSOLE ' + m.text().slice(0, 200)))
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(1500)
}
await page.locator('aside:visible nav button[title^="1."]').first().click().catch(() => {})
await page.waitForTimeout(400)
await page.locator('aside:visible nav button[title^="1-1 "]').first().click()
await page.waitForTimeout(1200)
await page.getByRole('button', { name: /기본정보 수정/ }).first().click()
await page.waitForTimeout(1500)

/* 조회 모드 fieldset 안의 '생년월일' 글자를 누르면 이 자리에서 수정 모드로 바뀐다 */
const gate = page.locator('fieldset[data-ro="1"]', { hasText: '인정등급' }).first()
console.log('gate:', await gate.count())
await gate.scrollIntoViewIfNeeded()
await page.waitForTimeout(300)
await gate.getByText('생년월일').first().click()
await page.waitForTimeout(1200)

const groups = async () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role="group"]')].map((g) => [...g.querySelectorAll('input[type="text"]')].map((i) => i.value)),
  )
let gs = await groups()
console.log('groups:', JSON.stringify(gs))
const idx = gs.findIndex((g) => g.join('-') === '1948-07-07')
console.log('생년월일 index:', idx)
const segGroup = page.locator('[role="group"]').nth(idx)
const ins = segGroup.locator('input[type="text"]')
const read = async () => (await groups())[idx]?.join('-')
const focusLabel = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))

await ins.nth(0).click()
await page.keyboard.type('19200810', { delay: 110 })
await page.waitForTimeout(300)
console.log('① 19200810 →', await read(), '| 커서:', await focusLabel())

await ins.nth(0).click()
await page.keyboard.press('Control+a')
await page.keyboard.type('1920', { delay: 90 })
await page.keyboard.type('8', { delay: 90 })
await page.keyboard.type('10', { delay: 90 })
await page.waitForTimeout(300)
console.log('② 1920+8+10 →', await read())

await ins.nth(0).click()
await page.evaluate((i) => {
  const g = document.querySelectorAll('[role="group"]')[i]
  const el = g.querySelector('input[type="text"]')
  el.focus()
  const dt = new DataTransfer()
  dt.setData('text', '1920-08-10')
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
}, idx)
await page.waitForTimeout(300)
console.log('③ 붙여넣기 1920-08-10 →', await read())

await ins.nth(2).click()
await page.keyboard.press('Backspace')
await page.keyboard.press('Backspace')
await page.keyboard.press('Backspace')
await page.waitForTimeout(200)
console.log('④ Backspace×3 커서:', await focusLabel(), '| 값:', await read())

await ins.nth(0).click()
await page.keyboard.type('19200810', { delay: 90 })
await page.waitForTimeout(250)
console.log('⑤ 최종:', await read())
const b = await segGroup.boundingBox()
if (b) await page.screenshot({ path: SHOT + '/13-birth-typed.png', clip: { x: Math.max(0, b.x - 130), y: Math.max(0, b.y - 40), width: 460, height: 120 } })
{
  const cands = page.locator('button', { hasText: '저장' })
  const n = await cands.count()
  for (let i = 0; i < n; i += 1) {
    const c = cands.nth(i)
    if (await c.isVisible()) {
      await c.scrollIntoViewIfNeeded()
      await c.click()
      break
    }
  }
}
await page.waitForTimeout(1200)
const store = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('areumdaun-care-v33') || '{}')
  return (s.residents || []).map((r) => `${r.name}:${r.birth}`).join(', ')
})
console.log('저장본 생년월일:', store)
const t = await page.locator('main').innerText()
console.log('⑥ 저장 뒤:', t.match(/생년월일[^\n]{0,30}/)?.[0], '|', t.match(/1920-08-10/)?.[0])
console.log('ERRS:', errs.slice(0, 6))
await browser.close()
