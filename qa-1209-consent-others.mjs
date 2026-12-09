import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 다른 동의서(개인정보·CCTV·직원 인권 안내) 선택도 저장되는지 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8899/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const errs = []
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 160)))
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1600)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click().catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1500)
}
await page.locator('aside:visible nav button[title^="1."]').first().click().catch(() => {})
await page.waitForTimeout(400)
await page.locator('aside:visible nav button[title^="1-1 "]').first().click().catch(() => {})
await page.waitForTimeout(1200)
await page.locator('button', { hasText: '각종 서약서' }).first().click().catch(() => {})
await page.waitForTimeout(1200)

const open = async (name) => {
  const c = page.getByRole('button', { name: new RegExp(name) }).first()
  await c.scrollIntoViewIfNeeded().catch(() => {})
  await c.click().catch(() => {})
  await page.waitForTimeout(700)
}
const g1 = page.locator('[role="radiogroup"][aria-label*="개인정보 수집·이용"]').first()
const g2 = page.locator('[role="radiogroup"][aria-label*="개인정보 제3자 제공"]').first()
console.log('개인정보 묶음:', await g1.count(), await g2.count())
console.log('묶음 이름들:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[role="radiogroup"]')].map((g) => g.getAttribute('aria-label')))))
if (await g1.count()) {
  await g1.getByRole('radio', { name: /동의함/ }).first().click()
  await page.waitForTimeout(300)
  await g2.getByRole('radio', { name: /제3자 제공에 동의하지/ }).first().click()
  await page.waitForTimeout(400)
}
await open('CCTV 촬영')
const g3 = page.locator('[role="radiogroup"][aria-label*="CCTV 촬영"]').first()
if (await g3.count()) {
  await g3.getByRole('radio', { name: /네트워크 카메라/ }).first().click()
  await page.waitForTimeout(400)
}
await open('직원 인권보호 안내')
const g4 = page.locator('[role="radiogroup"][aria-label*="안내 방법"]').first()
console.log('인권 안내 묶음:', await g4.count())
if (await g4.count()) {
  await g4.getByRole('radio', { name: /대면 설명/ }).first().click()
  await page.waitForTimeout(400)
}
const st = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('areumdaun-care-v33') || '{}')
  const r = (s.residents || []).find((x) => (x.docs || []).some((d) => d.choices?.length))
  return (r?.docs || []).filter((d) => d.choices?.length).map((d) => `${d.key}: ${d.choices.join(' / ')}`)
})
console.log('저장된 선택들:', JSON.stringify(st))
console.log('ERRS:', errs.slice(0, 4))
await browser.close()
